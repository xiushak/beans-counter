const BEANS_CORRECTION_HEADERS = ['Spending Category', 'Subcategory', 'Tags', 'Memo'];
const BEANS_CORRECTION_FIELDS = ['category', 'subcategory', 'tags', 'memo'];
const BEANS_DASHBOARD_HEADERS = ['Revision', 'Charts'];
const BEANS_REVIEW_DECISION_HEADERS = [
  'Operation ID', 'Transaction ID', 'Decision', 'Note', 'Decided At', 'Actor', 'Reviewed Snapshot',
];
const BEANS_REVIEW_QUEUE_HEADERS = [
  'Date', 'Merchant', 'Amount (USD)', 'Alert status', 'Review reason', 'Transaction ID',
];

function beansSheet(book, name, headers) {
  const sheet = book.getSheetByName(name);
  if (!sheet) beansFailure('failed', 'Required workbook tab is missing.');
  if (headers) beansVerifyHeaders(sheet.getRange(1, 1, 1, headers.length), headers);
  return sheet;
}

function beansVerifyHeaders(range, headers) {
  const [values] = range.getValues();
  const [formulas] = range.getFormulas();
  if (formulas.some(Boolean) || !headers.every((header, index) => values[index] === header)) {
    beansFailure('failed', 'Workbook schema does not match the setup instructions.');
  }
}

function beansStringRow(values) {
  return { values: values.map((value) => value === '' ? {} : { userEnteredValue: { stringValue: value } }) };
}

function beansUpdateCells(sheet, row, column, values) {
  return { updateCells: {
    start: { sheetId: sheet.getSheetId(), rowIndex: row - 1, columnIndex: column - 1 },
    rows: [beansStringRow(values)], fields: 'userEnteredValue',
  } };
}

function beansAppendRow(sheet, values) {
  return { appendCells: {
    sheetId: sheet.getSheetId(), rows: [beansStringRow(values)], fields: 'userEnteredValue',
  } };
}

function beansWriteBundle(book, requests) {
  Sheets.Spreadsheets.batchUpdate({ requests }, book.getId());
}

function beansHistoryRow(command, state, result, audit) {
  const { envelope, digest } = command;
  return [envelope.id, digest, envelope.type, new Date().toISOString(), envelope.actor, state,
    result ? JSON.stringify(result) : '', audit?.target ?? '', audit?.before ?? '', audit?.after ?? ''];
}

function beansFindReceipt(book, command) {
  const reply = Sheets.Spreadsheets.Values.get(book.getId(), "'Change History'!A2:G", {
    valueRenderOption: 'FORMULA',
  });
  const matches = (reply.values ?? []).map((values, index) => ({ values, row: index + 2 }))
    .filter(({ values }) => values[0] === command.envelope.id);
  if (!matches.length) return null;
  if (matches.length !== 1) beansFailure('conflict', 'Operation receipt is ambiguous.');
  const { row, values: receipt } = matches[0];
  if (receipt[1] !== command.digest ||
    receipt[2] !== command.envelope.type || receipt[4] !== command.envelope.actor) {
    beansFailure('conflict', 'This operation ID already belongs to a different request.');
  }
  if (!['started', 'completed', 'failed'].includes(receipt[5])) {
    beansFailure('conflict', 'Operation receipt needs owner review.');
  }
  try {
    return { row, state: receipt[5], result: receipt[6] ? JSON.parse(receipt[6]) : null };
  } catch {
    beansFailure('conflict', 'Operation receipt needs owner review.');
  }
}

function beansCommit(book, history, command, mutationRequests, result, audit) {
  const receipt = beansAppendRow(history, beansHistoryRow(command, 'completed', result, audit));
  beansWriteBundle(book, [...mutationRequests, receipt]);
  return result;
}

function beansCorrectionTarget(book, idColumn, payload) {
  const sheet = beansSheet(book, payload.sheet);
  if (sheet.getMaxColumns() < idColumn) {
    beansFailure('conflict', 'This month has not been enabled for edits.');
  }
  beansVerifyHeaders(sheet.getRange(5, idColumn), ['Beans Record ID']);
  beansVerifyHeaders(sheet.getRange(5, 2), ['Transaction date']);
  beansVerifyHeaders(sheet.getRange(5, 12, 1, 4), BEANS_CORRECTION_HEADERS);

  const lastRow = sheet.getLastRow();
  if (lastRow < 6) beansFailure('conflict', 'The transaction could not be found.');
  const matches = sheet.getRange(6, idColumn, lastRow - 5, 1).createTextFinder(payload.recordId)
    .matchEntireCell(true).matchCase(true).findAll();
  if (matches.length !== 1) beansFailure('conflict', 'The transaction could not be uniquely located.');
  return { sheet, row: matches[0].getRow() };
}

function beansColumnLabel(column) {
  let label = '';
  while (column > 0) {
    column--;
    label = String.fromCharCode(65 + (column % 26)) + label;
    column = Math.floor(column / 26);
  }
  return label;
}

function beansReadGridRow(book, range) {
  const response = Sheets.Spreadsheets.get(book.getId(), {
    ranges: [range], fields: 'sheets(data(rowData(values(userEnteredValue,effectiveValue))))',
  });
  return response.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values ?? [];
}

function beansLiteralText(cell) {
  if (!cell?.userEnteredValue && !cell?.effectiveValue) return '';
  return cell?.userEnteredValue?.stringValue;
}

function beansPrepareCorrection(book, config, command) {
  if (!config.recordColumn) beansFailure('failed', 'Transaction edits are not configured.');
  const { payload } = command.envelope;
  const { sheet, row } = beansCorrectionTarget(book, config.recordColumn, payload);
  const values = beansReadGridRow(book, `'${payload.sheet}'!B${row}:${beansColumnLabel(config.recordColumn)}${row}`);
  const idIndex = config.recordColumn - 2;
  const date = values[0]?.userEnteredValue?.numberValue;
  if (beansLiteralText(values[idIndex]) !== payload.recordId || !Number.isFinite(date) || date <= 0) {
    beansFailure('conflict', 'The transaction has moved or is no longer editable.');
  }

  const requests = [];
  const before = {};
  const after = {};
  for (const [index, field] of BEANS_CORRECTION_FIELDS.entries()) {
    if (!beansOwn(payload.changes, field)) continue;
    const current = beansLiteralText(values[10 + index]);
    if (current === undefined || current !== payload.expected[field]) {
      beansFailure('conflict', 'The transaction changed since it was opened.');
    }
    const updated = payload.changes[field];
    before[field] = current;
    after[field] = updated;
    if (current !== updated) requests.push(beansUpdateCells(sheet, row, 12 + index, [updated]));
  }

  return {
    requests, result: { corrected: true },
    audit: { target: `${payload.sheet}/${payload.recordId}`, before: JSON.stringify(before), after: JSON.stringify(after) },
  };
}

function beansPrepareDashboard(book, command) {
  const sheet = beansSheet(book, 'Dashboard Config', BEANS_DASHBOARD_HEADERS);
  const [revisionCell, chartsCell] = beansReadGridRow(book, "'Dashboard Config'!A2:B2");
  const revision = beansLiteralText(revisionCell);
  const charts = beansLiteralText(chartsCell);
  const { payload, id } = command.envelope;
  if (charts === undefined || revision !== payload.expectedRevision ||
    (revision === '' && charts !== '')) {
    beansFailure('conflict', 'Dashboard settings changed since they were opened.');
  }
  const updated = JSON.stringify(payload.charts);
  return {
    requests: [beansUpdateCells(sheet, 2, 1, [id, updated])], result: { revision: id },
    audit: { target: 'Dashboard Config', before: revision, after: id },
  };
}

function beansReadReviewSnapshot(book, transactionId) {
  const queue = beansSheet(book, 'Transaction Review');
  beansVerifyHeaders(queue.getRange(6, 1, 1, 6), BEANS_REVIEW_QUEUE_HEADERS);
  const lastRow = queue.getMaxRows();
  if (lastRow > 10_000) beansFailure('failed', 'Review queue is larger than the configured read limit.');
  const reply = Sheets.Spreadsheets.Values.get(book.getId(), `'Transaction Review'!A7:F${lastRow}`, {
    valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  const matches = (reply.values ?? []).filter((row) => row[5] === transactionId);
  if (matches.length !== 1) beansFailure('conflict', 'The review item is gone or could not be uniquely located.');
  const [[dateSerial, merchant, amount, alertStatus = '', reason]] = matches;
  if (typeof amount !== 'number' || !Number.isSafeInteger(Math.round(amount * 100)) ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
    beansFailure('conflict', 'The review item amount is invalid.');
  }
  return { dateSerial, merchant, amountMinor: Math.round(amount * 100), alertStatus, reason };
}

function beansPrepareReviewDecision(book, command) {
  const { envelope } = command;
  const { payload } = envelope;
  const sheet = beansSheet(book, 'Review Decisions', BEANS_REVIEW_DECISION_HEADERS);
  const snapshot = beansReadReviewSnapshot(book, payload.transactionId);
  if (!Object.keys(snapshot).every((key) => snapshot[key] === payload.expected[key])) {
    beansFailure('conflict', 'The review item changed since it was opened.');
  }
  const decision = beansAppendRow(sheet, [envelope.id, payload.transactionId, payload.decision, payload.note,
    new Date().toISOString(), envelope.actor, JSON.stringify(snapshot)]);
  return {
    requests: [decision], result: { decision: payload.decision },
    audit: { target: payload.transactionId, before: '', after: payload.decision },
  };
}
