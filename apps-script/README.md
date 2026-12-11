# Private command inbox worker

The signed portion of a command lives in a separate private Google Sheet. The Next.js service account can append to the inbox and read its status. The owner-installed Apps Script worker can edit the budgeting workbook. Test this arrangement with a **separate inbox, a private copy of the workbook, and a staging secret** before pointing it at the ledger. Run this staging test locally or in the Production environment of an isolated staging project. Vercel Preview deployments use fixtures and block workbook and inbox access.

## Prepare the two spreadsheets

Create the following tabs and enter the listed literal-text headers in order. Leave the data rows blank initially. The command inbox requires at least 5,101 physical rows. The app stops appending at 5,000 data rows. The worker can process up to 100 extra rows from overlapping app submissions at the cap.

| Spreadsheet and tab | Range | Headers |
| --- | --- | --- |
| Inbox, `Commands` | A1:H1 | `Operation ID`, `Envelope`, `Signature`, `Status`, `Updated At`, `Message`, `Result`, `Attempts` |
| Ledger, `Change History` | A1:J1 | `Operation ID`, `Operation SHA-256`, `Type`, `Applied At`, `Actor`, `State`, `Result`, `Target`, `Before`, `After` |
| Ledger, `Dashboard Config` | A1:B1 | `Revision`, `Charts` |
| Ledger, `Review Decisions` | A1:G1 | `Operation ID`, `Transaction ID`, `Decision`, `Note`, `Decided At`, `Actor`, `Reviewed Snapshot` |

Leave `Dashboard Config!A2:B2` blank for the first save. `Review Decisions` records dispositions only. Formula-generated `Transaction Review` entries and their linked transactions remain the upstream objects of review. Saving a disposition is a separate action from applying a transaction correction.

Share the workbook directly with the web service account as **Viewer** and the inbox directly as **Editor**. Keep both files, the Apps Script project, and their editor access private. The inbox includes signed user-supplied financial editing inputs. `Change History` includes previous and updated field values. Keep both out of telemetry and exports to shared locations.

## Prepare editable months

Use one reserved worksheet column at **AB or later** across all participating monthly `YYYY-MM` tabs. Check that the chosen column exists, has no formulas or existing data to preserve, and is outside the transaction report’s spill region. Enter `Beans Record ID` exactly in row 5. For each existing data row, assign a lowercase UUID v4 as a literal in that column and verify uniqueness. Generate the values once with a trusted local UUID generator or an owner-controlled migration. Paste the completed IDs as values, avoiding headers, separators and blank rows. Keep the legacy transaction IDs and references used by splits and reimbursements.

Stage the change one month at a time. Confirm imports for new rows assign their own immutable IDs in the reserved column. A monthly row without a valid ID stays read-only in the app. A row reorder must include the ID column. Process originals and duplicates only after verifying the copied workbook’s formula output and restore path.

## Configure Apps Script

1. Create a private, owner-controlled Apps Script project. Add the `.gs` files under `src/` and enable the **Google Sheets API advanced service**. `src/appsscript.json` shows the standalone worker’s manifest. When adding the worker to an existing importer project, merge the Sheets advanced service and required scope with its existing manifest. Preserve its timezone and existing scopes. If it uses a standard Google Cloud project, enable the Sheets API there as well. [Advanced Sheets setup](https://developers.google.com/apps-script/advanced/sheets)
2. In the project’s Script Properties, set `BUDGET_LEDGER_SPREADSHEET_ID`, `BUDGET_INBOX_SPREADSHEET_ID`, `BUDGET_COMMAND_SECRET`, and `BUDGET_RECORD_ID_COLUMN` such as `AB`. Use real spreadsheet IDs and match the app’s secret and record ID column exactly. Put the secret in Script Properties and the production server’s secret manager. A 32-byte cryptographic random secret encoded as text is appropriate.
3. In the staging app, enable one capability at a time. Begin with `transaction.correct`, `dashboard.save`, and `review.decide` as their tabs and staging data are ready. Submit a command through the staging app, then manually run `beansProcessCommandInbox` in the editor and approve the authorization prompts. Verify the correct sheet and audit receipt before installing a time trigger. Use a time-driven trigger owned by the workbook owner when ready. Appends made by API do not fire edit triggers. [Installable trigger behavior](https://developers.google.com/apps-script/guides/triggers/installable#restrictions)
4. Test expired and repeated submissions, stale expected values after a staged copy edit, and account isolation. Establish a maintenance window before live rollout. Keep production app commands disabled until the correct workbook and inbox IDs, secret, and trigger owner are verified against the deployment.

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
