const BEANS_QUEUE_ROWS = 5_100;
const BEANS_MAX_CLAIMS = 20;
const BEANS_STALE_RUN_MS = 8 * 60 * 1000;
const BEANS_TICK_BUDGET_MS = 4 * 60 * 1000;
const BEANS_UNCERTAIN_MESSAGE = 'Previous attempt needs owner verification.';

function beansColumnNumber(value) {
  if (!/^[A-Z]{1,3}$/.test(value ?? '')) return 0;
  return [...value].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
}

function beansConfig() {
  const properties = PropertiesService.getScriptProperties().getProperties();
  const ledgerId = properties.BUDGET_LEDGER_SPREADSHEET_ID;
  const inboxId = properties.BUDGET_INBOX_SPREADSHEET_ID;
  const secret = properties.BUDGET_COMMAND_SECRET;
  const recordColumn = beansColumnNumber(properties.BUDGET_RECORD_ID_COLUMN);
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(ledgerId ?? '') || !/^[A-Za-z0-9_-]{10,200}$/.test(inboxId ?? '') ||
    ledgerId === inboxId || !secret || !beansIsText(secret, 512) || secret.length < 32 ||
    (properties.BUDGET_RECORD_ID_COLUMN && recordColumn < 28) || typeof Sheets === 'undefined') {
    beansFailure('failed', 'Inbox worker configuration is incomplete.');
  }
  return { ledgerId, inboxId, secret, recordColumn, properties };
}

/** Entry point for an owner-installed time trigger. */
function beansProcessCommandInbox() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1_000)) return;
  try {
    const config = beansConfig();
    const inboxBook = SpreadsheetApp.openById(config.inboxId);
    const ledger = SpreadsheetApp.openById(config.ledgerId);
    const inbox = beansSheet(inboxBook, 'Commands', BEANS_INBOX_HEADERS);
    const history = beansSheet(ledger, 'Change History', BEANS_HISTORY_HEADERS);
    const count = inbox.getLastRow() - 1;
    if (count === 0) return;
    if (inbox.getMaxRows() < BEANS_QUEUE_ROWS + 1) beansFailure('failed', 'Command inbox is not provisioned.');
    if (count > BEANS_QUEUE_ROWS) console.error('Beans inbox needs terminal rows archived.');
    const queue = inbox.getRange(2, 1, Math.min(count, BEANS_QUEUE_ROWS), BEANS_INBOX_HEADERS.length).getValues();
    beansProcessQueue(config, ledger, history, inboxBook, inbox, queue);
  } catch {
    // Underlying provider and hook errors may contain private data or credentials.
    console.error('Beans inbox worker could not finish. Verify its setup and try again.');
  } finally {
    lock.releaseLock();
  }
}

function beansProcessQueue(config, ledger, history, inboxBook, inbox, queue) {
  const deadline = Date.now() + BEANS_TICK_BUDGET_MS;
  const unresolved = new Set(queue.filter((row) => row[3] === 'failed' && row[5] === BEANS_UNCERTAIN_MESSAGE)
    .map((row) => row[0]));
  let claims = 0;

  // Recover older attempts before considering duplicates from a lost append acknowledgement.
  for (const status of ['running', 'queued']) {
    for (const [index, row] of queue.entries()) {
      if (row[3] !== status) continue;
      if (Date.now() >= deadline || claims >= BEANS_MAX_CLAIMS) return;
      const outcome = beansProcessRow(config, ledger, history, inboxBook, inbox, index + 2, row, unresolved.has(row[0]));
      if (outcome === 'processed') claims++;
      if (outcome === 'uncertain') unresolved.add(row[0]);
    }
  }
}

function beansProcessRow(config, ledger, history, inboxBook, inbox, row, snapshot, unresolved) {
  const range = inbox.getRange(row, 1, 1, BEANS_INBOX_HEADERS.length);
  const [current] = range.getValues();
  const [formulas] = range.getFormulas();
  const [id, raw, signature, status, changedAt, , , count] = current;
  if (current.some((value, index) => value !== snapshot[index]) || formulas.some(Boolean)) return 'ignored';
  const attempts = Number.isSafeInteger(count) && count >= 0 ? count : 0;
  const update = (next, message, result, attempt = attempts) => {
    // Do not write status onto a different request if a user moved the inbox row.
    const [now] = inbox.getRange(row, 1, 1, 3).getValues();
    if (now[0] !== id || now[1] !== raw || now[2] !== signature) return false;
    const statusRequest = beansUpdateCells(inbox, row, 4, [next, new Date().toISOString(), message,
      result === null ? '' : JSON.stringify(result)]);
    statusRequest.updateCells.rows[0].values.push({ userEnteredValue: { numberValue: attempt } });
    beansWriteBundle(inboxBook, [statusRequest]);
    return true;
  };

  let command;
  try {
    command = beansReadCommand(id, raw, signature, config.secret);
    const receipt = beansFindReceipt(ledger, command);
    if (receipt?.state === 'completed') {
      update('completed', beansSuccessMessage(command.envelope.type), beansSafeResult(command.envelope.type, receipt.result, id));
      return 'processed';
    }
    if (receipt?.state === 'failed') {
      update('failed', 'The previous run failed. Review the importer before retrying.', null);
      return 'processed';
    }
    if (status === 'running' || receipt?.state === 'started' || unresolved) {
      if (status === 'running' && (!beansIsTimestamp(changedAt) || Date.now() - Date.parse(changedAt) >= BEANS_STALE_RUN_MS)) {
        update('failed', BEANS_UNCERTAIN_MESSAGE, null);
      } else if (status === 'queued' && (receipt?.state === 'started' || unresolved)) {
        update('failed', BEANS_UNCERTAIN_MESSAGE, null);
      }
      return 'uncertain';
    }
    if (command.expires <= Date.now()) beansFailure('failed', 'Command expired before processing.');
  } catch (error) {
    if (!(error instanceof BeansCommandFailure)) throw error;
    update(error.status, error.message, null);
    return 'processed';
  }

  if (!update('running', 'Processing request.', null, attempts + 1)) return 'ignored';
  let result;
  try {
    result = beansDispatch(config, ledger, history, command);
  } catch (error) {
    if (!(error instanceof BeansCommandFailure)) {
      // Leave the request running. The next tick checks its durable receipt before deciding anything.
      return 'uncertain';
    }
    update(error.status, error.message, null, attempts + 1);
    return 'processed';
  }

  update('completed', beansSuccessMessage(command.envelope.type), result, attempts + 1);
  return 'processed';
}

function beansDispatch(config, ledger, history, command) {
  let mutation;
  switch (command.envelope.type) {
    case 'transaction.correct':
      mutation = beansPrepareCorrection(ledger, config, command);
      break;
    case 'dashboard.save':
      mutation = beansPrepareDashboard(ledger, command);
      break;
    case 'review.decide':
      mutation = beansPrepareReviewDecision(ledger, command);
      break;
    default:
      return beansRunHook(config, ledger, history, command);
  }
  return beansCommit(ledger, history, command, mutation.requests, mutation.result, mutation.audit);
}

function beansSuccessMessage(type) {
  switch (type) {
    case 'transaction.correct': return 'Transaction correction recorded.';
    case 'dashboard.save': return 'Dashboard saved.';
    case 'review.decide': return 'Review disposition recorded. Ledger transaction unchanged.';
    default: return 'Run completed.';
  }
}

function beansSafeResult(type, result, id) {
  if (type === 'transaction.correct') return { corrected: true };
  if (type === 'dashboard.save') return { revision: id };
  if (type === 'review.decide') {
    if (!['approve', 'edit', 'dismiss', 'defer'].includes(result?.decision)) return null;
    return { decision: result.decision };
  }
  return beansHookResult(result, type);
}
