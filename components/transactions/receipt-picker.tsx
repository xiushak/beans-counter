import { useState } from "react";
import { TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount, displayDay } from "@/lib/format";
import type { CreditChoice } from "@/lib/transactions/reimbursement-data";
import styles from "./receipt-picker.module.css";

function source(row: CreditChoice) {
  return row.id.startsWith("bank-") ? "Checking" : row.id.startsWith("venmo-") ? "Venmo" : "Cards";
}

export function ReceiptPicker({ choices, onAdd }: {
  choices: CreditChoice[]; onAdd: (row: CreditChoice) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const words = query.toLowerCase().replaceAll(",", "").trim().split(/\s+/);
  const matches = choices.filter(row => {
    if (filter !== "All" && filter !== source(row)) return false;
    const label = [source(row), row.card, row.merchant, row.date, displayDay(row.date), displayAmount(-row.amountMinor)]
      .join(" ").toLowerCase().replaceAll(",", "");
    return words.every(word => label.includes(word));
  });
  return <div className={styles.picker}>
    <label>Add a receipt
      <input type="search" placeholder="Search name, memo, amount or date" value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <div className={styles.filters} role="group" aria-label="Payment source">
      {["All", "Cards", "Venmo", "Checking"].map(name =>
        <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}
    </div>
    <small role="status">{matches.length ? matches.length === 1 ? "1 eligible match" : matches.length + " eligible matches" : "No matches. Try another source or enter the amount manually."}</small>
    <div className={styles.results} role="group" aria-label="Matching receipts">
      {matches.map(row => <button key={row.id} type="button" onClick={() => { onAdd(row); setQuery(""); }}>
        <span>{row.merchant}<small>{row.card} · <TransactionTimestamp date={row.date} /> · {row.id.slice(-5)}</small></span>
        <strong>{displayAmount(-row.amountMinor)}
          {row.availableMinor !== undefined && <small>{displayAmount(row.availableMinor)} available</small>}</strong>
      </button>)}
    </div>
  </div>;
}
