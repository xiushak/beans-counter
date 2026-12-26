# Contributing to Beans Counter

Start with [setup](README.md) and [repository instructions](AGENTS.md). Humans and agents use the same verification and privacy rules.

## Plan the change

- Read [architecture](docs/architecture.md), [dependencies](docs/dependencies.md) and [maintenance](docs/maintenance.md). Identify the authoritative input and downstream consumers.
- Check existing issues, open PRs, the current branch and uncommitted work. Use the bug, feature or task issue form for new work when appropriate. Never paste credentials, private URLs, real transactions or raw email into an issue.
- Agree on an outcome and testable acceptance criteria. For coordinated changes use [roles and handoffs](docs/agent-roles.md) and the [agent bootstrap](docs/agent-bootstrap.md).

## Work in isolation

For a new branch, fetch the intended base and use an unused path and name. From the repository root, for example:

```sh
git status --short --branch
git fetch origin main
git worktree add -b docs/example-web ../web-example origin/main
```

Work inside the new directory. Keep existing branches intact. For an assigned PR, use its actual head instead of starting a competing branch. Run npm ci, use fixture mode and follow the README for owner sign-in. A local server configured for Sheets can change a real file.

## Implement and verify

Use shared owner services and typed mutations. Keep the UI compatible with both Default and Watercolor, including keyboard and reduced-motion behavior. Use synthetic fixtures and follow [the test guide](docs/testing.md).

Review the staged changes and run `git diff --cached --check`. Keep commits focused. Update documentation with changed contracts. Record significant decisions under [docs/decisions](docs/decisions/README.md).

## Submit and hand off

Open a PR against the intended base. Include evidence, companion PRs, migration order, remaining checks and rollback. Flag any forced sequencing before requesting review. Resolve concurrent edits with the owner of the affected file. Verify the combined result again.

Check the deployment target separately from PR status. Preview uses fixtures. A successful preview cannot certify the live workbook. Never infer authorization to change production data from a code review.
