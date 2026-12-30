# Beans Counter architecture

The workbook is the shared store. GitHub hosts the source. Google runs the importer. The app and scheduled reviews use separate access paths.

```mermaid
flowchart TD
  G["Gmail"] -->|Alerts| S["Bound Apps Script"]
  S -->|Verified writes| W["Google Sheets"]
  W -->|Reports| A["Next.js owner app"]
  A -->|Typed edits| W
  G -->|Evidence| R["Exception review"]
  R -->|Scoped decisions| W
```

## Owner save lifecycle

```mermaid
sequenceDiagram
  participant UI as Shared editor
  participant API as Workbook route
  participant W as Sheets
  UI->>API: Intent and request ID
  API->>API: Check owner, origin, schema and file grant
  API->>W: Acquire lease and inspect journal
  alt Matching completed request
    API-->>UI: Existing receipt
  else New valid edit
    API->>W: Batch mutation and audit entry
    API-->>UI: Receipt after confirmation
  else Stale evidence
    API-->>UI: Conflict, retain draft
  end
```

The [route](../app/api/v1/workbook/route.ts) validates the request. The [writer](../lib/workbook/write.ts) plans changes. [Sheets primitives](../lib/workbook/sheets.ts) manage the lease. After an uncertain result retain the request ID and retry the identical intent.

## Reading the ledger

```mermaid
flowchart TD
  M["Registered months"] --> B["Budget Data A6"]
  V["Venmo Paid and Spending"] --> B
  B --> N["AH6 normalized transactions"]
  N --> T["All Transactions filters"]
  N --> S["S6 allocations and AE net"]
  B --> G["Gross card charges excluding Venmo"]
  S --> R["App net spending and charts"]
  C["Checking Cash Flow H:L"] --> P["Eligible posted expenses"]
  P --> R
  P --> L["App Transactions"]
  N --> L
  C --> A["Selected month posted activity"]
  C --> B1["Postings after the closing date"]
  B2["Recorded close B4 and E4"] --> B1
  B1 --> F["Rolling 30-day checking forecast"]
  D["Included Checking plans"] --> F
  G --> K["Possible card reserves"]
  K --> F
  R --> S1["Unfiltered Monthly Summary"]
  A --> I["Recognized income"]
  I --> S1
```

The workbook calculates 60 days starting after E4. The app independently projects today through day 29 in Pacific time, checking daily workbook totals where they overlap. Only the owner’s explicit reconciliation writes the close. Neither the calculated balance nor a projected payment creates a transaction. See the [decision record](decisions/0002-overview-periods.md).

The imported checking ledger stays separate from the monthly card tabs. The app joins eligible withdrawals at read time. A posted rent payment therefore appears in Transactions and app net spending even when it has no row in All Transactions. Card payoffs and account transfers affect checking only.

The reimbursement tracker reads workbook balances and app overrides separately. The tracker combines legacy E links with [Reimbursement Allocations](receipt-allocations.md). Fully allocated Venmo receipts leave web review. Partial ones show their remaining amount. Venmo Activity I:J and Gmail stay unchanged. Check both sources before resolving a discrepancy. Reconcile by stable transaction ID before counting rows. See [dependencies](dependencies.md) and [the decision record](decisions/0001-workbook-ownership.md).

## Browser preferences and report boundaries

[DisplayProvider](../components/display-preferences.tsx) reads `beans:display` from local storage. The [preference parser](../lib/preferences/display.ts) validates saved choices and appends new Overview panels to an existing order. Storage events update other tabs on the same origin. These choices persist across sign-out. Clearing site data removes them.

Two preferences also reach the server through cookies. The [sign-in action](../lib/auth/actions.ts) accepts only a supported destination from `beans-home`. The [Transactions page](../app/transactions/page.tsx) reads `beans-size` for active and deleted lists. The API keeps its default page size. Both cookies expire after one year unless refreshed by saving display preferences.

| Stage | Behavior |
| --- | --- |
| Before Overview filters | [Dashboard](../components/dashboard/dashboard.tsx) passes full monthly net category totals to [Category budgets](../components/dashboard/budget-panel.tsx) and the full net total to the monthly alert. Unavailable reports suppress both. |
| After Overview filters | Category and card charts apply the grouping threshold to each filtered total. Grouping changes the legend and drill-down choices. Each category still has its own budget. |
| After pagination | [Transaction results](../app/transactions/transaction-results.tsx) and [Overview contributions](../components/dashboard/contribution-list.tsx) hide matching transaction keys. A split can hide several linked rows. Unlinked rows stay visible. Counts and page boundaries stay fixed. |
| Timestamp display | [Transaction timestamps](../lib/transactions/timestamp.ts) convert an Eastern wall time only when it identifies one instant. The recorded date still determines filters, sorting and month membership. |

Privacy mode and row hiding are visual controls. Owner authorization still applies to pages, direct detail links and API requests. Changing preferences creates no workbook write, audit receipt or importer task. Category budget rows store an optional effective month. Undated rows preserve the prior browser limit, dated rows replace it for that category going forward, and a dated zero ends it. A browser running older code may discard dated history when saving preferences. Preserve site data before a rollback. See [Settings](../README.md#display-preferences) and [settlement limits](payments.md#coverage-and-settlement).
