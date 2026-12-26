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
```

Checking and reimbursement balances have distinct inputs. Reconcile by stable transaction ID before counting rows. See [dependencies](dependencies.md) and [the decision record](decisions/0001-workbook-ownership.md).
