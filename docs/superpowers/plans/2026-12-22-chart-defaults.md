# Spending Charts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver four default multi-series charts with rolling/fixed ranges and view/edit modes.

**Architecture:** Extend optional saved config fields with backward-compatible parsing. Keep date resolution and series construction pure; consume them in focused chart controls and the existing canvas renderer.

**Tech Stack:** Next.js App Router, React, TypeScript, CSS modules, Canvas, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-22-chart-defaults-design.md`

## Global Constraints

- Preserve legacy serialized layouts and existing save/retry/revision behavior.
- Use synthetic fixtures; no live workbook writes or auth changes.
- Keep eight charts and at most 366 buckets per chart.
- Follow installed Next.js client-component guidance; add no production dependencies.

## Review Focus

- Relative intervals across leap days/month ends and report timezone midnight.
- Selected totals must exclude hidden cards and retain negative/zero values.
- Unavailable/legacy card selections must never silently widen a total.
- Invalid dates/counts and excessive bucket counts must fail validation without crashing.
- View-mode changes must survive edit/view toggles and save round trips.

### Task 1: Date ranges, selection series, and persistence

**Files:** `lib/charts/config.ts`, new `lib/charts/ranges.ts`, new `lib/charts/defaults.ts`, new `lib/charts/plot-series.ts`, `lib/workbook/schema.ts`, `lib/charts/workspace.ts`, new `lib/charts/options.test.ts`.

**Interfaces:** `resolveChartRange(chart, today)` returns fixed effective bounds or null; `buildPlotSeries(dataset, chart)` returns labeled card/total series or null; `defaultCharts(today)` returns the four presets. Existing single-series builder remains the aggregation primitive. Workspace supplies server-calculated today for hydration.

- [ ] Add failing tests for relative boundaries, defaults, multi-card totals, null/zero/refunds, legacy compatibility, and strict save parsing.
- [ ] Run `npm test` and verify failures are missing behavior.
- [ ] Implement range resolution, defaults, multi-series derivation and optional schema fields.
- [ ] Run `npm test`; expected all passing.

### Task 2: View/edit UI and multi-series rendering

**Files:** `components/charts/chart-builder.tsx`, new `chart-card.tsx`, new `chart-timespan.tsx`, `chart-plot.tsx`, `charts.module.css`, `AGENTS.md`.

**Interfaces:** Builder owns editing and chart state; chart card uses Task 1 outputs, always renders timespan and conditionally renders settings. Plot receives labeled series and effective date bounds.

- [ ] Implement view-by-default, edit/done controls, reset and saved-layout preservation.
- [ ] Implement compact rolling/fixed range controls and edit-only card/total settings.
- [ ] Render stable colored lines, grouped bars and combo charts with legends and accessible data tables.
- [ ] Update feature map; run typecheck, lint, tests, build and inspect the rendered UI with synthetic data if browser tooling is available.

### Task 3: Review and finish

- [ ] Review complete diff independently against the design, including failure modes above.
- [ ] Fix material findings with regression tests and rerun affected checks.
- [ ] Report checks and limitations; keep work on the feature branch for review.
