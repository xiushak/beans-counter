import { createHash, createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const source = ['Protocol', 'Ledger', 'Hooks', 'Worker', 'Setup']
  .map((name) => readFileSync(new URL(`../src/${name}.gs`, import.meta.url), 'utf8')).join('\n');
const secret = 'synthetic-worker-secret-please-never-use';
const operationId = '11111111-1111-4111-8111-111111111111';
const nextOperationId = '22222222-2222-4222-8222-222222222222';
const recordId = '33333333-3333-4333-8333-333333333333';
const initialNow = Date.parse('2026-07-01T12:00:00.000Z');

function envelope(type, payload, { id = operationId, issued = initialNow, expires = issued + 60_000 } = {}) {
  const raw = JSON.stringify({ version: 1, id, actor: 'fixture-owner', type, issuedAt: new Date(issued).toISOString(),
    expiresAt: new Date(expires).toISOString(), payload });
  return [id, raw, createHmac('sha256', secret).update(raw).digest('hex'), 'queued', new Date(issued).toISOString(), '', '', 0];
}

function correction(memo = 'Updated ✓') {
  return { sheet: '2026-06', recordId, changes: { memo }, expected: { memo: 'Original' } };
}

function makeSheet(id, name, maxRows = 40, maxColumns = 28) {
  const rows = [];
  const formulas = new Map();
  const read = (row, column) => rows[row - 1]?.[column - 1] ?? '';
  const write = (row, column, value) => {
    rows[row - 1] ??= [];
    rows[row - 1][column - 1] = value;
    formulas.delete(`${row}:${column}`);
  };

  return {
    name, rows, formulas, read, write,
    getSheetId: () => id, getLastRow: () => rows.length,
    getMaxRows: () => maxRows, getMaxColumns: () => maxColumns,
    appendRows: (count) => { maxRows += count; },
    getRange(row, column, height = 1, width = 1) {
      const range = (get) => Array.from({ length: height }, (_, r) =>
        Array.from({ length: width }, (_, c) => get(row + r, column + c)));
      return {
        getValues: () => range(read),
        getFormulas: () => range((r, c) => formulas.get(`${r}:${c}`) ?? ''),
        createTextFinder: (idToFind) => ({
          matchEntireCell() { return this; }, matchCase() { return this; },
          findAll: () => Array.from({ length: height }, (_, r) => row + r)
            .filter((index) => read(index, column) === idToFind).map((index) => ({ getRow: () => index })),
        }),
      };
    },
  };
}

function numberFromColumn(label) {
  return [...label].reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
}

function localWorker() {
  const inbox = makeSheet(10, 'Commands', 5101);
  const history = makeSheet(20, 'Change History');
  const month = makeSheet(21, '2026-06');
  const dashboard = makeSheet(22, 'Dashboard Config');
  const review = makeSheet(23, 'Transaction Review');
  const decisions = makeSheet(24, 'Review Decisions');
  const ledgerSheets = [history, month, dashboard, review, decisions];
  const properties = {
    BUDGET_LEDGER_SPREADSHEET_ID: 'synthetic-ledger-book', BUDGET_INBOX_SPREADSHEET_ID: 'synthetic-inbox-book',
    BUDGET_COMMAND_SECRET: secret, BUDGET_RECORD_ID_COLUMN: 'AB',
  };
  const sheetsFor = (id) => id === properties.BUDGET_INBOX_SPREADSHEET_ID ? [inbox] : ledgerSheets;
  const pickA1 = (id, range) => {
    const [, name, firstCol, firstRow, lastCol, lastRow] = /^'(.+)'!([A-Z]+)(\d+):([A-Z]+)(\d*)$/.exec(range);
    const sheet = sheetsFor(id).find((item) => item.name === name);
    const startCol = numberFromColumn(firstCol);
    const startRow = Number(firstRow);
    return { sheet, startCol, startRow, width: numberFromColumn(lastCol) - startCol + 1,
      height: Math.max(0, (Number(lastRow) || sheet.getLastRow()) - startRow + 1) };
  };

  let now = initialNow;
  let loseNextLedgerResponse = false;
  const runtimes = [];
  const batches = [];
  const context = createContext({
    console: { error: (message) => runtimes.push(message), info() {} },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => properties }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { openById: (id) => ({
      getId: () => id, getSheets: () => sheetsFor(id),
      getSheetByName: (name) => sheetsFor(id).find((sheet) => sheet.name === name),
    }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' },
      computeHmacSha256Signature: (body, key) => [...createHmac('sha256', key).update(body).digest()],
      computeDigest: (algorithm, body) => [...createHash(algorithm).update(body).digest()],
    },
    Sheets: { Spreadsheets: {
      batchUpdate({ requests }, bookId) {
        batches.push(requests);
        for (const request of requests) {
          if (request.addSheet) {
            const { sheetId, title, gridProperties } = request.addSheet.properties;
            sheetsFor(bookId).push(makeSheet(sheetId, title, gridProperties.rowCount, gridProperties.columnCount));
            continue;
          }
          if (request.appendDimension) {
            const { sheetId, dimension, length } = request.appendDimension;
            assert.equal(dimension, 'ROWS');
            sheetsFor(bookId).find((sheet) => sheet.getSheetId() === sheetId).appendRows(length);
            continue;
          }
          const operation = request.updateCells ?? request.appendCells;
          const sheet = sheetsFor(bookId).find((item) => item.getSheetId() === (operation.start?.sheetId ?? operation.sheetId));
          const startRow = operation.start ? operation.start.rowIndex + 1 : sheet.getLastRow() + 1;
          const startCol = operation.start ? operation.start.columnIndex + 1 : 1;
          assert.equal(operation.fields, 'userEnteredValue');
          request.updateCells?.rows.forEach((row) => row.values.forEach((cell) => assert.equal(cell.userEnteredValue?.formulaValue, undefined)));
          operation.rows.forEach((row, r) => row.values.forEach((cell, c) => {
            sheet.write(startRow + r, startCol + c, cell.userEnteredValue?.stringValue ?? cell.userEnteredValue?.numberValue ?? '');
          }));
        }
        if (bookId === properties.BUDGET_LEDGER_SPREADSHEET_ID && loseNextLedgerResponse) {
          loseNextLedgerResponse = false;
          throw new Error('Synthetic provider acknowledgement lost');
        }
      },
      Values: { get(id, range, options) {
        const { sheet, startRow, startCol, height, width } = pickA1(id, range);
        const values = sheet.getRange(startRow, startCol, height, width).getValues();
        if (options.valueRenderOption !== 'FORMULA') return { values };
        const formulas = sheet.getRange(startRow, startCol, height, width).getFormulas();
        return { values: values.map((row, r) => row.map((value, c) => formulas[r][c] || value)) };
      } },
      get(id, { ranges: [range] }) {
        const { sheet, startRow, startCol, width } = pickA1(id, range);
        const [values] = sheet.getRange(startRow, startCol, 1, width).getValues();
        const [formulas] = sheet.getRange(startRow, startCol, 1, width).getFormulas();
        const cells = values.map((value, index) => {
          if (formulas[index]) return { userEnteredValue: { formulaValue: formulas[index] } };
          if (value === '') return {};
          return { userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value } };
        });
        return { sheets: [{ data: [{ rowData: [{ values: cells }] }] }] };
      },
    } },
  });
  runInContext(source, context);
  for (const [sheet, headers] of [[inbox, 'BEANS_INBOX_HEADERS'], [history, 'BEANS_HISTORY_HEADERS'],
    [dashboard, 'BEANS_DASHBOARD_HEADERS'], [decisions, 'BEANS_REVIEW_DECISION_HEADERS']]) {
    sheet.rows.push([...runInContext(headers, context)]);
  }
  runInContext('BEANS_REVIEW_QUEUE_HEADERS', context).forEach((label, index) => review.write(6, index + 1, label));
  runInContext('BEANS_CORRECTION_HEADERS', context).forEach((label, index) => month.write(5, index + 12, label));
  month.write(5, 2, 'Transaction date');
  month.write(5, 28, 'Beans Record ID');
  month.write(7, 2, 46201);
  month.write(7, 15, 'Original');
  month.write(7, 28, recordId);
  return {
    context, properties, inbox, history, month, dashboard, review, decisions, runtimes, ledgerSheets, batches,
    setup: () => runInContext('beansSetupWorkbookTabs()', context),
    tick: () => runInContext('beansProcessCommandInbox()', context),
    setNow: (value) => { now = value; }, loseLedgerResponse: () => { loseNextLedgerResponse = true; },
  };
}

test('setup creates missing tabs with literal headers and can be run again without writes', () => {
  const worker = localWorker();
  worker.ledgerSheets.splice(0, worker.ledgerSheets.length, worker.month, worker.review, makeSheet(1, 'Existing tab'));
  worker.setup();

  const history = worker.ledgerSheets.find((sheet) => sheet.name === 'Change History');
  const dashboard = worker.ledgerSheets.find((sheet) => sheet.name === 'Dashboard Config');
  const decisions = worker.ledgerSheets.find((sheet) => sheet.name === 'Review Decisions');
  assert.equal(history.read(1, 2), 'Operation SHA-256');
  assert.equal(dashboard.read(1, 2), 'Charts');
  assert.equal(dashboard.read(2, 1), '');
  assert.equal(decisions.read(1, 7), 'Reviewed Snapshot');
  assert.equal(decisions.getMaxRows(), 5002);
  assert.equal(new Set(worker.ledgerSheets.map((sheet) => sheet.getSheetId())).size, worker.ledgerSheets.length);
  assert.equal(worker.batches.length, 1);

  dashboard.write(2, 1, 'Existing revision');
  worker.setup();
  assert.equal(dashboard.read(2, 1), 'Existing revision');
  assert.equal(worker.batches.length, 1);
});

test('setup extends only missing grid rows and refuses mismatched existing headers', () => {
  const worker = localWorker();
  worker.decisions.write(2, 3, 'defer');
  worker.setup();
  assert.equal(worker.decisions.getMaxRows(), 5002);
  assert.equal(worker.decisions.read(2, 3), 'defer');
  assert.equal(worker.batches.length, 1);

  worker.dashboard.write(1, 2, 'Unexpected column');
  assert.throws(() => worker.setup(), /schema/);
  assert.equal(worker.dashboard.read(1, 2), 'Unexpected column');
  assert.equal(worker.batches.length, 1);
});

test('correction follows the immutable ID, writes literal text, and rejects a bad signature', () => {
  const worker = localWorker();
  const raw = envelope('transaction.correct', correction('=literal ✓'));
  const altered = envelope('transaction.correct', correction('changed without signature'), { id: nextOperationId });
  altered[2] = raw[2];
  worker.inbox.rows.push(raw, altered);
  worker.tick();

  assert.equal(worker.month.read(7, 15), '=literal ✓');
  assert.equal(worker.month.read(6, 15), '');
  assert.equal(worker.history.rows.length, 2);
  assert.equal(worker.inbox.read(2, 4), 'completed');
  assert.equal(worker.inbox.read(3, 4), 'failed');
});

test('stale expected values and existing formulas both fail without a ledger effect', () => {
  const worker = localWorker();
  worker.month.write(7, 15, 'Fresh');
  worker.month.write(7, 14, 'Tag');
  worker.month.formulas.set('7:14', '=A1');
  worker.inbox.rows.push(envelope('transaction.correct', correction()),
    envelope('transaction.correct', { ...correction(), changes: { tags: 'new' }, expected: { tags: 'Tag' } }, { id: nextOperationId }));
  worker.tick();

  assert.equal(worker.inbox.read(2, 4), 'conflict');
  assert.equal(worker.inbox.read(3, 4), 'conflict');
  assert.equal(worker.month.read(7, 15), 'Fresh');
  assert.equal(worker.month.formulas.get('7:14'), '=A1');
  assert.equal(worker.history.rows.length, 1);
});

test('lost ledger acknowledgement reconciles once from history even after expiry', () => {
  const worker = localWorker();
  worker.inbox.rows.push(envelope('transaction.correct', correction()));
  worker.loseLedgerResponse();
  worker.tick();
  assert.equal(worker.inbox.read(2, 4), 'running');
  assert.equal(worker.history.rows.length, 2);

  worker.setNow(initialNow + 90_000);
  worker.inbox.rows.push(envelope('transaction.correct', correction(), { issued: initialNow + 90_000 }),
    envelope('transaction.correct', correction('different'), { issued: initialNow + 90_000 }));
  worker.tick();

  assert.equal(worker.inbox.read(2, 4), 'completed');
  assert.equal(worker.inbox.read(3, 4), 'completed');
  assert.equal(worker.inbox.read(4, 4), 'conflict');
  assert.equal(worker.history.rows.length, 2);
  assert.equal(worker.month.read(7, 15), 'Updated ✓');
});

test('Run Both preflights AI and records script completion before AI starts', () => {
  const worker = localWorker();
  let scriptCalls = 0;
  let aiCalls = 0;
  worker.properties.BUDGET_ENABLE_SCRIPT_SYNC = 'true';
  worker.context.beansNativeScriptSync = () => (++scriptCalls, { added: 1, skipped: 0, reviewCount: 1 });
  worker.inbox.rows.push(envelope('sync.both', {}));
  worker.tick();
  assert.equal(scriptCalls, 0);
  assert.equal(worker.inbox.read(2, 4), 'failed');

  worker.properties.BUDGET_ENABLE_AI_SYNC = 'true';
  worker.context.beansNativeAiSync = () => {
    aiCalls++;
    const checkpoint = JSON.parse(worker.history.read(2, 7));
    assert.equal(checkpoint.checkpoint, 'script.completed');
    assert.equal(checkpoint.activeStage, 'ai');
    throw new Error('Synthetic native hook stopped');
  };
  worker.inbox.rows.push(envelope('sync.both', {}, { id: nextOperationId }));
  worker.tick();
  assert.equal(worker.inbox.read(3, 4), 'failed');
  assert.equal(worker.history.read(2, 6), 'failed');
  assert.equal(JSON.parse(worker.history.read(2, 7)).checkpoint, 'script.completed');

  worker.inbox.rows.push(envelope('sync.both', {}, { id: nextOperationId }));
  worker.tick();
  assert.equal(worker.inbox.read(4, 4), 'failed');
  assert.equal(scriptCalls, 1);
  assert.equal(aiCalls, 1);
});

test('dashboard saves use an optimistic revision and review only records a disposition', () => {
  const worker = localWorker();
  const thirdOperationId = '44444444-4444-4444-8444-444444444444';
  const chart = { id: thirdOperationId, title: 'Selected card', metric: 'gross', period: 'week',
    start: '2026-11-01', end: '2026-11-30', card: '["Sample card","1234"]' };
  worker.review.rows[6] = [46201, 'Example store', 12.53, 'posted', 'Needs review', 'synthetic-tx'];
  worker.inbox.rows.push(envelope('dashboard.save', { expectedRevision: '', charts: [chart] }),
    envelope('dashboard.save', { expectedRevision: '', charts: [] }, { id: nextOperationId }),
    envelope('review.decide', { transactionId: 'synthetic-tx', decision: 'defer', note: 'Recheck on Friday',
      expected: { dateSerial: 46201, merchant: 'Example store', amountMinor: 1253, alertStatus: 'posted', reason: 'Needs review' } },
    { id: thirdOperationId }));
  worker.tick();

  assert.equal(worker.dashboard.read(2, 1), operationId);
  assert.deepEqual(JSON.parse(worker.dashboard.read(2, 2)), [chart]);
  assert.deepEqual(JSON.parse(worker.inbox.read(2, 7)), { revision: operationId });
  assert.equal(worker.inbox.read(3, 4), 'conflict');
  assert.equal(worker.inbox.read(4, 4), 'completed');
  assert.equal(worker.decisions.read(2, 3), 'defer');
  assert.equal(worker.review.read(7, 6), 'synthetic-tx');
  assert.equal(worker.month.read(7, 15), 'Original');
});
