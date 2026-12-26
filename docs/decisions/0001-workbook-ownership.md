# 0001 — Workbook ownership and independent writers

Recorded 2026-12-25. Status: existing architecture, documented retrospectively.

## Context

The owner inspects spreadsheet evidence directly, imports Gmail alerts on a schedule and edits classifications from the web. A save must remain understandable even when an import is incomplete.

## Decision

Google Sheets holds the canonical ledger and derived views. The bound Apps Script maintained in [Budget Sync](https://github.com/xiushak/beans-counting-sync) handles routine Gmail import and finalization. [Beans Counter](https://github.com/xiushak/beans-counter) saves typed owner edits directly. Exception review runs separately. The earlier command-inbox design is superseded.

## Consequences

The app can confirm a save without waiting for the next scan. Each writer must verify the target independently. A script lock does not coordinate with the web lease. Preserve row identity across late arrivals and stage structural changes separately from normal writes.

## Verification and recovery

Exercise repeated alerts, late insertion beside an edited row and replay of one save. Check source identity, allocation totals and evidence links. During recovery reconcile the last verified operation before retrying. Code rollback cannot undo data changes.

Revisit if overlapping writers cannot be reconciled reliably or reporting ranges approach capacity. See [maintenance](../maintenance.md) and [dependencies](../dependencies.md).
