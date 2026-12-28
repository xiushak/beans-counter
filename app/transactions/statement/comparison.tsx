"use client";
import { useState } from "react";
import { displayAmount } from "@/lib/format";
import { compareStatement, sapphire, type LedgerEntry } from "@/lib/transactions/statement";
import styles from "../transactions.module.css";
import tools from "@/components/dashboard/cash-flow.module.css";

export function Comparison({ ledger, sample }: { ledger: LedgerEntry[]; sample: boolean }) {
  const [result, setResult] = useState<ReturnType<typeof compareStatement>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endings = [...new Set(ledger.map((r) => r.ending))];
  const label = (entry: LedgerEntry) => [entry.date, entry.merchant, displayAmount(entry.cents)].join(" · ");
  return (
    <section className={styles.panel}>
      <h2>
        {sapphire}
        {sample && " · Sample ledger"}
      </h2>
      <p>
        Choose the account used for this single-card export. The posting period includes both dates. Payments are
        skipped.
      </p>
      <p>The CSV stays in this browser and is discarded after comparison. No workbook changes.</p>
      <a className={styles.textLink} href="/samples/sapphire.csv" download>
        Download sample CSV · November 2026
      </a>
      <div className={tools.tools}>
        <form
          onChange={() => {
            setResult(undefined);
            setError("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            const file = values.get("csv") as File;
            setBusy(true);
            setResult(undefined);
            setError("");
            try {
              if (file.size > 1_000_000) throw Error("Use a CSV under 1 MB.");
              setResult(
                compareStatement(
                  await file.text(),
                  ledger,
                  String(values.get("ending")),
                  String(values.get("from")),
                  String(values.get("to")),
                ),
              );
            } catch (err) {
              setError(err instanceof Error ? err.message : "Check the CSV.");
            } finally {
              (form.elements.namedItem("csv") as HTMLInputElement).value = "";
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="min-w-0">
            <label>
              Card ending
              <select name="ending" required defaultValue={sample ? "1122" : ""}>
                <option value="">Select</option>
                {endings.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              From
              <input type="date" required name="from" defaultValue={sample ? "2026-11-01" : ""} />
            </label>
            <label>
              Through
              <input type="date" required name="to" defaultValue={sample ? "2026-11-30" : ""} />
            </label>
            <label className="max-w-full">
              CSV
              <input type="file" required accept=".csv" name="csv" />
            </label>
            <button className="account-action">Compare statement</button>
          </fieldset>
        </form>
      </div>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status" className="grid gap-3 wrap-anywhere">
          <strong>{result.matched} matched · CSV row numbers include the header</strong>
          {Object.entries({
            "Missing from ledger": result.missing.map((n) => "Row " + n),
            "Likely duplicates to check": result.duplicates,
            "Ambiguous matches": result.ambiguous.map((n) => "Row " + n),
            "Unmatched authorizations": result.authorizations.map(label),
            "Other ledger-only activity": result.ledgerOnly.map(label),
          }).map(([name, entries]) => (
            <details key={name} open={entries.length > 0}>
              <summary>
                {name} · {entries.length}
              </summary>
              <ul>
                {entries.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </details>
          ))}
          <button className="account-action justify-self-start" onClick={() => setResult(undefined)}>
            Clear comparison
          </button>
        </div>
      )}
    </section>
  );
}
