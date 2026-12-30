# Beans Counter coding guide

Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and PRs. Use the [agent bootstrap](docs/agent-bootstrap.md) for new assignments and [role guide](docs/agent-roles.md) for parallel work. Check [architecture](docs/architecture.md), [dependencies](docs/dependencies.md) and [decisions](docs/decisions/README.md) before changing shared contracts.

## Start here

This is a private Next.js App Router budgeting app backed by Google Sheets. Read `README.md` for setup, authorization, and workbook requirements; use `.env.example` for configuration names. Fixture mode still requires the configured owner's session. Use `package.json` for current versions and commands.

Use the map below to find the feature's UI and data service before changing shared components. Keep this guide current when moving entry points or changing data flows. Keep project guidance outside the generated Next.js blocks below.

## Working across repositories

Read [the maintenance guide](docs/maintenance.md) before changing a workbook contract. [Budget Sync](https://github.com/xiushak/beans-counting-sync) is the separate GitHub repository for the bound Apps Script importer. Its Gmail writes, the app's direct edits and scheduled exception review are independent.

Use the private Budgeting Drive index **00 Start here and reusable prompts** when available. Read the relevant sections, verify them against the current branch and update affected guides with the change. Use guide 06 for environment differences, 08–09 for dependencies and migrations, 11 for access, 12 for handoff and 15 for reconciliation. Keep private links, workbook identifiers, credentials and real examples out of Git. If Drive is unavailable, include any outstanding documentation change in the handoff.

## UI and theme compatibility

- Every new or changed UI element, including buttons, dialogs, forms, charts, icons and animations, must work in all registered themes, currently **Default** and **Watercolor**.
- Share components, layout and behavior. Use existing CSS variables and the artwork catalog in `lib/themes/`. Give new variables and artwork keys a Default value so other themes can inherit it. Update [the theme guide](docs/themes.md) when adding or changing theme assets or variables.
- Before finishing a UI change, switch themes in the app and exercise the affected flow in each one. Check readability, contrast, keyboard focus, hover, pressed and disabled states where applicable, and narrow and wide layouts. Confirm switching preserves in-progress input. Report any checks you could not run.

## Feature map

For Overview changes, read [the period and balance decision](docs/decisions/0002-overview-periods.md) and [regression cases](docs/testing.md#overview-regression-checks). Preserve the distinction between posted cash, net spending and projected movements.

| Feature | UI entry points | Data and behavior |
| --- | --- | --- |
| Monthly dashboard | `app/page.tsx`, `components/dashboard/dashboard.tsx`, `components/filter-choices.tsx`, `components/dashboard/spending-breakdown.tsx`, `components/dashboard/contribution-list.tsx` | `lib/reports/owner-report.ts`, `lib/reports/monthly.ts`, `lib/reports/date-filters.ts` |
| Checking cash flow | `components/dashboard/cash-flow-panel.tsx`, shared `balance-line.tsx` | `lib/planning/owner-cash-flow.ts`, `lib/planning/cash-flow.ts` follow the selected month for actuals and show 30-day estimates only when viewing the current Pacific month. Use `lib/planning/reconciliation.ts` for plan matching and `lib/workbook/balance.ts` for guarded B4 and E4 edits. Posted checking expenses in `lib/transactions/checking.ts` feed Transactions and net reports. |
| Review queue | `app/review/page.tsx`, `app/review/review-panel.tsx` | `lib/review/owner-queue.ts`, `lib/review/queue.ts`, `lib/review/transactions.ts` |
| Merchant rules | `app/review/merchant-rule-editor.tsx` | `lib/review/merchant-rules.ts` |
| Transaction list and standalone detail | `components/filter-choices.tsx`, `app/transactions/page.tsx`, `app/transactions/[key]/page.tsx` | `lib/transactions/service.ts`, `lib/transactions/data.ts`, `lib/transactions/types.ts` |
| Shared transaction dialog | `components/transactions/transaction-dialog.tsx`, `components/transactions/transaction-workspace.tsx` | Detail lookup through `app/api/v1/transactions/[key]/route.ts` |
| Category assignment and creation | `app/settings/settings-categories.tsx`, `components/transactions/transaction-category-form.tsx`, `components/category-selection.tsx`, `components/category-form.tsx` | `lib/transactions/category-overrides.ts`, `lib/review/owner-categories.ts`, `lib/review/merchant-rules.ts` |
| Transaction corrections | `components/transactions/transaction-editor.tsx` | `lib/transactions/draft.ts`, `lib/transactions/data.ts` |
| Transaction reimbursements | `components/transactions/transaction-reimbursement-form.tsx` | `lib/transactions/reimbursements.ts`, `lib/transactions/reimbursement-data.ts` |
| Delete and restore | `components/transactions/transaction-deletion.tsx`, `components/transactions/restore-deleted-transaction.tsx` | `lib/transactions/deletion.ts`, `lib/transactions/deletion-workbook.ts`, `lib/transactions/report-identity.ts` |
| Charts | `app/charts/page.tsx`, `components/charts/chart-builder.tsx`, `components/charts/chart-card.tsx`, `components/charts/chart-timespan.tsx`, `components/charts/chart-plot.tsx` | `lib/charts/workspace.ts`, `lib/charts/dataset.ts`, `lib/charts/series.ts`, `lib/charts/plot-series.ts`, `lib/charts/ranges.ts`, `lib/charts/defaults.ts`, `lib/charts/config.ts` |
| Subscriptions and reimbursement overview | `app/subscriptions/page.tsx`, `app/subscriptions/subscription-panel.tsx`, `app/reimbursements/page.tsx`, `components/planning.tsx` | `lib/planning/owner.ts`, `lib/planning/data.ts`, `lib/planning/subscriptions.ts`, `lib/planning/matching.ts` |
| Category budgets | `app/settings/category-budgets.tsx`, `components/dashboard/budget-panel.tsx` | `lib/preferences/budgets.ts` uses full monthly net category totals before filters. |
| Transaction visibility | `components/transactions/visibility.tsx`, `app/transactions/transaction-results.tsx`, `components/dashboard/contribution-list.tsx` | Hide by transaction key in browser preferences after pagination. Keep budgets, reports, payment tools, review and deletion independent. |
| Display preferences | `app/settings/display-settings.tsx`, `components/display-preferences.tsx`, `components/dashboard/overview-panels.tsx`, `components/privacy-toggle.tsx` | `lib/preferences/display.ts`, `lib/transactions/timestamp.ts`. Browser storage holds display preferences. Only the landing page and transaction page size are mirrored to cookies. Payment settlement keeps its own batch limit. |
| Settings and workbook setup | `app/settings/page.tsx`, `app/settings/actions.ts`, `app/settings/workbook-picker.tsx` | `lib/workbook/access.ts`, `lib/workbook/write.ts` |
| Sign-in and owner access | `app/sign-in/page.tsx`, `app/api/auth/[...nextauth]/route.ts` | `lib/auth/config.ts`, `lib/auth/session.ts`, `lib/auth/sheets-grant.ts`, `lib/auth/sheets-oauth.ts` |
| Navigation, layout, styling | `components/workspace-nav.tsx`, `app/layout.tsx`, `app/globals.css` | Feature-local `*.module.css`; shared transaction form styles in `app/transactions/transactions.module.css` |

### Review and spending extensions

- The Review action center uses `app/review/action-center.tsx`, `sync-health.tsx`, `run-history.tsx` and `lib/review/history.ts`. Keep the independent importer snapshot and nightly runs separate.
- [Bulk edits and merchant previews](docs/bulk-editing.md) use `components/bulk-editor.tsx`, `lib/review/bulk.ts` and the read-only `app/api/v1/edit-preview/route.ts`. Saves go through the existing owner-checked writer.
- [Manual spending](docs/decisions/0004-manual-spending.md) uses `lib/transactions/manual-ledger.ts`, `manual.ts` and `duplicates.ts`. Keep the app-only net contribution separate from checking and gross charges. Timeline events in `lib/transactions/timeline.ts` require verified targets.
- See `lib/reports/comparison.ts`, `lib/preferences/budgets.ts` and `lib/planning/subscription-costs.ts` for matched days, effective months and linked cost history.

## Follow the data

- Reads start with `lib/reports/owner-source.ts`, which chooses signed-out, fixture, Sheets, or unavailable state. Owner-facing services load data; parsers and transformations generally live in the adjacent `data.ts`, `monthly.ts`, or `queue.ts` files.
- `lib/sheets/client.ts` handles bounded report reads. `lib/workbook/sheets.ts` provides workbook metadata, grid reads, and mutation primitives. Sheet headers and range constants live with the relevant feature; search for the tab name or `RANGE` before adding a new read.
- Interactive saves flow from the form through `lib/workbook/save.ts` to `app/api/v1/workbook/route.ts`, then `lib/workbook/schema.ts` validation and `lib/workbook/write.ts` mutation dispatch. `lib/workbook/history.ts` handles audit history. Workbook setup also uses server actions in `app/settings/actions.ts`.
- Shared transaction write state and conflict feedback live in `components/transactions/use-transaction-write.ts`, `components/transactions/save-status.tsx`, and `lib/transactions/draft.ts`. Preserve request IDs on retries, revision checks, and receipt validation when changing saves.
- Thin read API routes live under `app/api/v1/`; trace them to their services rather than duplicating data logic in a route or page.

Overview and Transactions share `components/filter-choices.tsx` and `lib/reports/category-filters.ts`. Repeated `card`, `category` (whole parent), and `child` (JSON pair of parent and subcategory) parameters preserve selections. Transactions also accepts older flat `subcategory` links. Overview uses net contributions for filter options, totals, the running total, category and card breakdowns, and transaction list. The monthly report API retains separate gross and net figures.

Reimbursement links live in Reimbursement Allocations A:D. Transaction Reimbursements E:F holds a marker and total or a legacy receipt link. See [receipt allocation rules](docs/receipt-allocations.md). Use `lib/transactions/reimbursement-credits.ts` for candidate selection and save verification. The first link extends legacy four-column tabs in the save batch.

Checking category edits and checking/manual splits use [Expense Details](lib/transactions/expense-edits.ts). Keep extended expense IDs separate from verified Gmail identities. Checking subscriptions use [direct debits](lib/transactions/checking.ts) and the existing bank event IDs. Keep the [draft](app/subscriptions/actions.ts), [shared schedule form](components/schedule-form.tsx) and [subscription planner](lib/planning/subscriptions.ts) in sync. Recheck the source before writing a schedule and first link in a single batch. See [decision 0005](docs/decisions/0005-checking-subscriptions.md).

Subscription dismissals live in Subscription Dismissals A2:B5001, keyed by `serviceKey` in `lib/planning/matching.ts`. Both reasons suppress suggestions until restored. Keep detection formulas and individual transaction links independent of dismissals.

## Beansprout

- See `lib/delights/README.md` for architecture, settings, testing, and extension guidance. Components and CSS live in `lib/delights/`, artwork in `public/themes/`.
- Dashboard portrait state lives in `beansprout-portrait.tsx` and `portrait/`; card-contained physics and tail interactions live in `surprise-paw.tsx`, `paws/`, and `tail.module.css`.
- Edit shortcuts in `easter-eggs/registry.ts`; use one keyboard listener per mounted collection, shared action dispatch and the long-press menu. Respect inputs, active dialogs, reduced motion, and bounded effects; clean up on unmount.
- The Subscriptions panel mounts `subscriptions/keeper.tsx` in the confirmed schedule. It passes a local collection to the shared menu and shortcut listener. Keep its performances isolated from workbook edits. The schedule views in `subscriptions/views/` consume the existing snapshot and Pacific reporting day. See `lib/delights/README.md` for receipt and history safeguards.
- Edit playful scenes in `dialogue.ts`. Use `<BeansproutLine scene="caughtUp" />` or `pickLine("pet")`. Keep factual success and error messages separate.
- Contextual effects in `contextual/` are decorative; category sorting and review notebook stamps require validated save receipts. A review proposal is not an applied workbook change.
- Page Suspense fallbacks use `beansprout-loading.tsx` with `animation="biscuits"` or `animation="curled"`. Tests live in `lib/delights/*.test.ts`.

## Chart details

- Charts open in View mode; timespans remain editable. Edit layout reveals card selection, independent all-card/selected-card totals, and layout controls. Save layout persists changes explicitly.
- Rolling ranges use Pacific reporting dates and resolve without overwriting retained fixed dates or saved request payloads. Legacy single-card configurations remain readable. No saved layout gets replaced by defaults automatically.
- `series.ts` builds one canonical series; `plot-series.ts` derives the visible card series and totals. Keep null (no records), zero, and refunds distinct.

## Transaction and review details

- `TransactionDialogProvider` owns the modal; `TransactionOptions` opens it; `TransactionWorkspace` renders the shared editors. Check all callers before changing these components: Review, dashboard contributions, and transaction views share them.
- The pen beside Memo in transaction details opens the shared correction editor. When direct correction is unavailable, use the verified ID and revision in `lib/transactions/memos.ts`. Never direct users to edit a source row for a memo.
- Review's **Categorize** control belongs inside the expanded item, directly below **Create rule for this merchant**. It uses the same assignment and category/subcategory creation forms as transaction details.
- `attachReviewTransactions` in `lib/review/transactions.ts` attaches verified display metadata. Its absence must not silently hide categorization: `reviewTransactionKey` in `lib/review/queue.ts` also supports a valid email-ID lookup, resolved by `getTransactionForOwner` in `lib/transactions/service.ts`.
- Missing references or unavailable category editors should show an explanation. Preserve identity checks at lookup/save time; opening a dialog is not evidence that a transaction is writable.
- Category creation (`category.add`), a transaction's category override (`transaction.category.set`), and merchant rules (`merchant.rule.add`) are separate operations. Creating a category selects it in the form; **Save category** assigns it to the transaction.
- Merchant rule edits and deletions compare the original row and all four literal cells before updating Transaction Review K:N. Deletion clears the rule and unchecks Apply rule.
- Review decisions are proposals, not category changes or automatic removal from the queue. Gross charges and net spending are distinct report definitions; preserve that distinction when changing totals.

## Checks and quick searches

- `npm run dev`: local development. Use synthetic fixtures for development; setup and live-workbook verification are described in `README.md`.
- `npm run typecheck`: generates Next.js route types, then runs TypeScript.
- `npm run lint`: ESLint. For a focused change, pass the affected files to `npx --no-install eslint`.
- `npm test`: runs `scripts/test.mjs`, which compiles and discovers `lib/<directory>/*.test.ts` and executes them with Node's test runner. It does not discover component/browser tests or forward file-filter arguments.
- `npm run build`: production build check. Use checks appropriate to the change; documentation-only updates need path/link and diff checks, not a full application build.
- `rg --files app components lib`: find feature files. `rg -n 'TransactionOptions|TransactionWorkspace' app components`: find shared editor callers. `rg -n 'transaction.category.set|category.add|merchant.rule.add' app components lib`: trace category writes.
- Fixtures are in `lib/reports/fixtures.ts`, `lib/transactions/fixtures.ts`, and inline in some owner services. Keep tests synthetic; do not copy live workbook data or credentials into fixtures or documentation.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
