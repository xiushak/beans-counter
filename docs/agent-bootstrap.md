# Start an agent task

Copy this prompt and fill in the four fields. The role describes responsibilities. The assignment determines permissions. For a single contributor, use “general contributor” and leave collaborators empty.

```text
Work on Beans Counter as [role or general contributor].
Task: [outcome and acceptance criteria]
Delivery: [analysis, local changes, or pull request]
Scope: [owned paths, shared contracts, exclusions and collaborators]

Read AGENTS.md and CONTRIBUTING.md in the affected repository. Check the current branch, working tree, upstream, relevant issues and open PRs in xiushak/beans-counter and xiushak/beans-counting-sync. Preserve other contributors’ work. When available, open the private Budgeting Drive index “00 Start here and reusable prompts” and read only the relevant guides. Use guide 23 for data flows and guide 12 for coordination.

Trace the affected path from source to output. Verify assumptions against current code and the intended workbook environment. State any conflict with another task before touching overlapping files. Agree on shared contracts and handoff order. Do not delegate or change live data, automations, deployment settings or releases unless authorized.

Implement the requested scope using existing patterns. Test with synthetic data or an isolated copy. Update affected documentation. Report changed paths, checks and results, remaining risks, dependencies and the next owner. Distinguish proposed, committed, merged and deployed work.
```

See [roles and handoffs](agent-roles.md), [dependency checks](dependencies.md) and [testing](testing.md). If Drive is unavailable, use the repository references, continue independently verifiable work and identify the missing evidence.
