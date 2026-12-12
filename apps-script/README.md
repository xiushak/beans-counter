# Private command inbox worker

The owner signs in to Beans Counter with Google. The app reads the budget workbook through its existing read-only Sheets grant. In Settings, the owner can separately grant per-file Google Drive access so the app can create and append signed requests to a private command inbox. An Apps Script trigger installed by the owner verifies each request and applies permitted changes to the budgeting workbook. [Google Sheets authorization scopes](https://developers.google.com/workspace/sheets/api/scopes)

Test with a private copy of the workbook, a separate inbox, and a staging secret. Use a local app or the Production environment of an isolated staging project. Vercel Preview deployments use fixtures and block workbook and inbox access.

## Prepare the two spreadsheets

In Beans Counter, open **Settings**, choose **Connect command access**, and approve the additional Google permission with the workbook owner's account. Choose **Create command inbox** and copy the generated spreadsheet ID. The app creates a private spreadsheet with the `Commands` tab, literal headers, and 5,101 rows. Keep the file in the owner's private Drive. The app stops appending at 5,000 data rows. The worker can process up to 100 extra rows from overlapping app submissions at the cap.

The Apps Script setup function creates missing ledger tabs with the headers below. Every command requires `Change History`.

| Spreadsheet and tab | Range | Headers |
| --- | --- | --- |
| Inbox, `Commands` | A1:H1 | `Operation ID`, `Envelope`, `Signature`, `Status`, `Updated At`, `Message`, `Result`, `Attempts` |
| Ledger, `Change History` | A1:J1 | `Operation ID`, `Operation SHA-256`, `Type`, `Applied At`, `Actor`, `State`, `Result`, `Target`, `Before`, `After` |
| Ledger, `Dashboard Config` | A1:B1 | `Revision`, `Charts` |
| Ledger, `Review Decisions` | A1:G1 | `Operation ID`, `Transaction ID`, `Decision`, `Note`, `Decided At`, `Actor`, `Reviewed Snapshot` |

Leave `Dashboard Config!A2:B2` blank for the first save. Provision at least 5,002 physical rows on `Review Decisions` for the app's bounded journal read. This tab records dispositions. The formula-generated `Transaction Review` queue still determines which items need review, and transaction corrections have their own command.

Keep both spreadsheets and the Apps Script project private. The inbox includes signed financial editing requests. `Change History` includes previous and updated field values. Keep those fields out of telemetry and shared exports.

## Prepare editable months

Use one reserved worksheet column at **AB or later** across all participating monthly `YYYY-MM` tabs. Check that the chosen column exists, has no formulas or existing data to preserve, and is outside the transaction report’s spill region. Enter `Beans Record ID` exactly in row 5. For each existing data row, assign a lowercase UUID v4 as a literal in that column and verify uniqueness. Generate the values once with a trusted local UUID generator or an owner-controlled migration. Paste the completed IDs as values, avoiding headers, separators and blank rows. Keep the legacy transaction IDs and references used by splits and reimbursements.

Stage the change one month at a time. Confirm imports for new rows assign their own immutable IDs in the reserved column. A monthly row without a valid ID stays read-only in the app. A row reorder must include the ID column. Process originals and duplicates only after verifying the copied workbook’s formula output and restore path.

## Configure Apps Script

1. Create a private Apps Script project under the workbook owner's Google account. Add the `.gs` files from `src/` and enable the **Google Sheets API advanced service** using the matching manifest in `src/appsscript.json`. When using an existing importer project, merge the Sheets service and required scope into its manifest and preserve its timezone and existing scopes. An Apps Script project linked to a standard Google Cloud project also needs the Sheets API enabled there. [Advanced Sheets setup](https://developers.google.com/apps-script/advanced/sheets)
2. Under **Project Settings → Script properties**, set `BUDGET_LEDGER_SPREADSHEET_ID`, `BUDGET_INBOX_SPREADSHEET_ID`, and `BUDGET_COMMAND_SECRET`. For transaction corrections, set `BUDGET_RECORD_ID_COLUMN` to the prepared column. Use distinct workbook and inbox IDs. Generate the secret from at least 32 random bytes and store the same value in the app deployment and the script properties.
3. Run `beansSetupWorkbookTabs` in the Apps Script editor as the owner and approve the authorization prompts. It checks the inbox, creates missing ledger tabs, and adds any needed grid rows. It checks existing headers before making changes and reports a schema error if an existing tab needs attention. It is safe to rerun.
4. Set the app deployment's `GOOGLE_SHEETS_SPREADSHEET_ID`, `BUDGET_INBOX_SPREADSHEET_ID`, and `BUDGET_COMMAND_SECRET` to the matching values. For transaction corrections, also match `BUDGET_RECORD_ID_COLUMN`. In staging, add one capability at a time to the app deployment's comma-separated `BUDGET_COMMAND_ENABLED_TYPES`, then redeploy. Begin with `dashboard.save`, `review.decide`, and `transaction.correct` as their tabs and test records become ready.
5. Submit a staging command and run `beansProcessCommandInbox` in the Apps Script editor as the owner. Check the target and the receipt in `Change History`. Test expired and repeated submissions, stale expected values, and account isolation.
6. After verifying the worker with the intended production workbook, inbox, secret, and trigger owner, install a time-driven trigger for `beansProcessCommandInbox` in Apps Script and enable the verified capabilities in the production app. Sheet appends from the app use the Sheets API, so processing depends on the time-driven trigger. [Installable trigger behavior](https://developers.google.com/apps-script/guides/triggers/installable#restrictions)

## Connect the existing importer and review functions

These commands require explicit owner-provided adapters in the worker project. The standalone manifest only authorizes Sheets. Add the appropriate scopes for a reviewed adapter in the owner-controlled deployment.

| Command | Script Property set to `true` | Function to implement in the same project |
| --- | --- | --- |
| `sync.script` | `BUDGET_ENABLE_SCRIPT_SYNC` | `beansNativeScriptSync` |
| `sync.ai` | `BUDGET_ENABLE_AI_SYNC` | `beansNativeAiSync` |
| `sync.both` | Both script and AI flags | Both functions, in script-then-AI order |
| `review.run` | `BUDGET_ENABLE_REVIEW_RUN` | `beansNativeReviewRun` |

Each adapter accepts `{ operationId, stage }` and returns `{ added, skipped, reviewCount }` as bounded nonnegative integer counts. Use the operation ID and stage for importer-level deduplication. Keep calls bounded so the worker can finish within Apps Script runtime limits. Keep mailbox data and secrets out of summaries, logs, and the inbox. AI and review functions return `added: 0` and produce proposals or review records without changing linked ledger transactions. Only pass approved unresolved fields to a configured AI provider.

Route existing scheduled imports through the same worker-controlled write path or pause those triggers while this worker is active. A `ScriptLock` only serializes cooperative executions in this Apps Script project. It cannot serialize another project or edits in the Sheets UI. Coordinate sorts, direct edits and maintenance by pausing timers and app submissions and waiting for active executions to finish first. The Sheets batch operation writes a local mutation and its receipt together. It provides no compare-and-swap against simultaneous human edits. [Script locks](https://developers.google.com/apps-script/reference/lock/lock-service) · [Sheets batch update guarantees](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)

## Recover and maintain

- A completed ledger receipt lets the worker safely acknowledge a repeated command even if the previous inbox status update failed. Reusing an operation ID with different business content is a conflict. Never edit or sort history rows during active processing.
- Hooks reserve their operation ID before they run. Run Both records script completion and then records that AI is about to start. If a hook is interrupted, verify the completed checkpoint and `activeStage` in `Change History` before submitting a replacement. An AI-only command may be appropriate after the script’s writes and any prior AI proposals have been verified.
- If a running operation lacks a receipt after the wait window, the worker marks it for owner verification. Inspect the ledger and previous history before submitting a replacement operation with a new ID. Pause processing if a workspace schema or permissions change leaves the outcome unclear.
- Archive only terminal inbox rows during a paused maintenance window. Preserve ledger history receipts so retries still resolve to their original outcome. When rotating a signing secret, drain or intentionally retire old queued commands first, then switch the owner and app configuration together.

Run the local protocol and worker regression tests from the repo root with `node --test apps-script/tests/*.test.mjs`. They use synthetic data and fake Apps Script services.
