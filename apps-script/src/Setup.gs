/** Run once in the Apps Script editor after entering the workbook and inbox properties. */
function beansSetupWorkbookTabs() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1_000)) beansFailure('failed', 'Wait for the current inbox run to finish.');

  try {
    const config = beansConfig();
    const inboxBook = SpreadsheetApp.openById(config.inboxId);
    const inbox = beansSheet(inboxBook, 'Commands', BEANS_INBOX_HEADERS);
    if (inbox.getMaxRows() < BEANS_QUEUE_ROWS + 1) beansFailure('failed', 'Command inbox is not provisioned.');

    const ledger = SpreadsheetApp.openById(config.ledgerId);
    const required = [
      { name: 'Change History', headers: BEANS_HISTORY_HEADERS, rows: 2 },
      { name: 'Dashboard Config', headers: BEANS_DASHBOARD_HEADERS, rows: 2 },
      { name: 'Review Decisions', headers: BEANS_REVIEW_DECISION_HEADERS, rows: 5_002 },
    ];
    const usedIds = new Set(ledger.getSheets().map((sheet) => sheet.getSheetId()));
    const requests = [];
    let nextId = 1;

    for (const { name, headers, rows } of required) {
      const existing = ledger.getSheetByName(name);
      if (existing) {
        if (existing.getMaxColumns() < headers.length) {
          beansFailure('failed', 'An existing worker tab does not match the required schema.');
        }
        beansVerifyHeaders(existing.getRange(1, 1, 1, headers.length), headers);
        const missingRows = rows - existing.getMaxRows();
        if (missingRows > 0) {
          requests.push({ appendDimension: { sheetId: existing.getSheetId(), dimension: 'ROWS', length: missingRows } });
        }
        continue;
      }

      while (usedIds.has(nextId)) nextId++;
      const sheetId = nextId++;
      requests.push(
        { addSheet: { properties: { sheetId, title: name, gridProperties: { rowCount: rows, columnCount: headers.length } } } },
        { updateCells: {
          start: { sheetId, rowIndex: 0, columnIndex: 0 },
          rows: [beansStringRow(headers)],
          fields: 'userEnteredValue',
        } },
      );
    }

    if (requests.length) beansWriteBundle(ledger, requests);
    console.info('Beans Counter workspace tabs are ready.');
  } catch (error) {
    if (error instanceof BeansCommandFailure) throw error;
    beansFailure('failed', 'Workbook setup could not be confirmed. Verify its settings and run setup again.');
  } finally {
    lock.releaseLock();
  }
}
