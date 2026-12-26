# Verification guide

Use fabricated providers, references and amounts. Keep personal data out of fixtures and screenshots. These are checks to run, not a claim of previous results.

From a configured checkout run:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

The [test runner](../scripts/test.mjs) discovers library tests. Browser flows require separate checks. Use fixture mode with an owner session.

- Check signed-out and wrong-owner access, missing grant, file mismatch and a failed range read.
- Check a stale revision, identical replay, changed payload with a reused request ID and an unexpected receipt.
- Open the shared editor from Overview, Transactions and Review. Test focus, draft retention, errors, keyboard navigation and reduced motion in Default and Watercolor on narrow and wide displays.

## Cross-system cases

| Synthetic input | Expected result |
| --- | --- |
| $100 charge split into $60 and $40 | One normalized purchase and two Ready allocations totaling $100 |
| Same purchase plus eligible $20 pending credit | $100 gross, $80 net under the current production rule |
| Verified posted update to that credit | Net stays $80 |
| $15 received in Venmo and held there | No checking deposit |
| Existing row moves during import | Identity and edit marker stay associated |

Check formula versions and IDs before comparing a test copy with production. For documentation-only changes verify file paths, links, formatting and diff scope. Report checks that could not run and any remaining deployment validation.
