# Spending charts design

Approved in chat on 2026-12-22.

Provide daily and weekly lines, monthly card bars with total lines, and yearly lines/points. Default rolling windows: 14 days, 8 weeks, 12 months, 5 years. Use gross charges initially and retain the existing net measure and category filter.

View mode is the initial mode. Show charts, legends, data tables, and a compact timespan editor. Edit layout reveals titles, measures, grouping, chart types, card checkboxes, independent all-card and selected-card total toggles, and add/remove/reorder/reset controls. Done editing hides settings; Save layout explicitly persists changes.

Rolling ranges include today in America/Los_Angeles (the reporting timezone). Days/weeks are trailing day counts; months/years are trailing calendar intervals with end-of-month clamping, plus one day for inclusive bounds. Fixed dates are retained independently when switching modes. Resolve relative ranges at display/save validation time without changing saved request contents.

Keep historical layouts and legacy single-card settings readable and unchanged until edited. Default charts apply only without a saved layout; Restore default charts is explicit. Keep revision checks, retry IDs and receipt validation unchanged. Preserve null (no records), actual zero, negative refunds, category filtering, and safe integer arithmetic.

## Approaches

Extend the existing chart builder and canvas renderer (chosen): keeps current save and reporting flows, requires no new dependencies. A separate dashboard or chart library would duplicate controls or add migration/dependency costs without improving the requested behavior.

## Builder decisions

Support `combo` as a third chart kind. Card colors stay stable when selections change. An empty card selection differs from all cards. Missing saved cards remain visible as unavailable and never become all cards. Both total toggles may be enabled together. Empty/all-hidden series explain how to select data. Keep a 366-bucket limit and eight-chart limit.

Only synthetic fixtures are used for validation. No live workbook writes, deployment, or authentication changes are in scope.
