import { useState } from "react";
import { displayAmount, displayDay } from "@/lib/format";
import type { CreditChoice } from "@/lib/transactions/reimbursement-data";
import styles from "./receipt-picker.module.css";

function source(row: CreditChoice) {
  return row.id.startsWith("bank-") ? "Checking" : row.id.startsWith("venmo-") ? "Venmo" : "Cards";
}

export function ReceiptPicker({ choices, value, onChange }: {
  choices: CreditChoice[]; value: string; onChange: (row?: CreditChoice) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const selected = choices.find(row => row.id === value);
  const words = query.toLowerCase().replaceAll(",", "").trim().split(/\s+/);
  const matches = choices.filter(row => {
    if (filter !== "All" && filter !== source(row)) return false;
    const label = [source(row), row.card, row.merchant, row.date, displayDay(row.date), displayAmount(-row.amountMinor)]
      .join(" ").toLowerCase().replaceAll(",", "");
    return words.every(word => label.includes(word));
  });
  return <div className={styles.picker}>
    <label>Reimbursement transaction
      <input type="search" placeholder="Search name, memo, amount or date" value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <div className={styles.filters} role="group" aria-label="Payment source">
      {["All", "Cards", "Venmo", "Checking"].map(name =>
        <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}
    </div>
    {value && <div className={styles.selected}>
      <span>{selected ? selected.merchant + " · " + displayAmount(-selected.amountMinor) : "Credit unavailable"}</span>
      <button type="button" onClick={() => onChange()}>Unlink</button>
    </div>}
    <small role="status">{matches.length ? matches.length + " eligible matches" : "No matches. Try another source or enter the amount manually."}</small>
    <div className={styles.results} role="group" aria-label="Matching receipts">
      {matches.map(row => <button key={row.id} type="button" aria-pressed={value === row.id} onClick={() => onChange(row)}>
        <span>{row.merchant}<small>{row.card} · {displayDay(row.date)} · {row.id.slice(-5)}</small></span>
        <strong>{displayAmount(-row.amountMinor)}
          {row.availableMinor !== undefined && <small>{displayAmount(row.availableMinor)} available</small>}</strong>
      </button>)}
    </div>
  </div>;
}
