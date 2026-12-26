# Roles and handoffs

These are assignments for humans or agents. One person can cover several roles. Select only those needed for the task. Roles do not grant access or start agents.

| Role | Responsibility | Handoff |
| --- | --- | --- |
| Architect | Choose the smallest compatible design and identify affected contracts. | Decision record, dependencies and rollout order. |
| Frontend | Own page behavior, shared editors and navigation. | All entry points, loading and error states, keyboard check. |
| Design | Own theme variables, artwork, motion and visual accessibility. | Default and Watercolor comparisons, narrow layout and reduced motion. |
| Backend | Own server services, route validation and typed workbook operations. | Payload, conflict behavior, access checks and verified receipt. |
| Sync | Own Gmail eligibility, provider parsers, reconciliation and finalization. | Synthetic alerts, duplicate and partial-run tests. |
| Data | Own workbook schema, formula ranges and migration design. | Old and new shapes, isolation plan, reversible migration checks. |
| Finance | Define signs, dates, inclusion criteria and expected balances. | Worked example and independent control totals. |
| QA | Reproduce the failure and exercise happy, edge and failure paths. | Reproduction, expected and observed results, untested cases. |
| Security | Review owner boundaries, scopes and private data handling. | Affected trust boundary, defensive checks and residual risk. |
| Integration | Coordinate branches, shared files and final verification. | Combined diff, companion PRs, merge order and handoff. |

## Running parallel work

1. The integrator records the goal, base revisions, acceptance cases, shared files and a single owner per write area. Use a task issue or the current assignment. Check open PRs first.
2. Agree on names, units, identity, compatibility and example inputs before splitting implementation. Give each authorized parallel writer a distinct branch and worktree. Never switch a shared checkout underneath another contributor.
3. Keep shared schemas, generated files, lockfiles and coordinated workbook edits with their designated owner. If work overlaps, send a proposed contract or patch to that owner. Do not overwrite their changes.
4. Hand off the branch and commit, changed paths, assumptions, tests run, blocked checks and any required ordering. Review the actual diff against the agreed base.
5. The integrator combines branches on an integration branch, reruns cross-layer cases and records companion PRs. Merge, deployment and live data changes are separate decisions.

## Example assignment

For a new refund status, Finance defines the synthetic pending and posted totals. Data owns the formula proposal. Sync owns provider parsing. Backend and Frontend work against the agreed fixture. QA checks both status transitions. Integration verifies that an older reader remains safe during rollout. A contributor changing an example should coordinate with the fixture owner.

## Handoff note

- Task and acceptance condition
- Repository, base SHA, branch and head SHA
- Owned files and shared contracts
- Completed behavior and checks with outcomes
- Unresolved conflict, blocked verification or downstream dependency
- Next owner and precise next action

Use the [bootstrap prompt](agent-bootstrap.md) to start the next assignment.
