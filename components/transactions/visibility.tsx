"use client";

import { useState } from "react";
import { saveDisplayPreferences, useDisplayPreferences } from "@/components/display-preferences";

export function TransactionVisibility({ transactionKey }: { transactionKey?: string }) {
  const { hiddenTransactions } = useDisplayPreferences();
  const [error, setError] = useState(false);
  const hidden = transactionKey && hiddenTransactions.includes(transactionKey);
  if (!transactionKey && !hiddenTransactions.length) return null;
  function toggle() {
    try {
      saveDisplayPreferences({ hiddenTransactions: !transactionKey ? [] : hidden
        ? hiddenTransactions.filter(key => key !== transactionKey)
        : [...hiddenTransactions, transactionKey] });
      setError(false);
    } catch { setError(true); }
  }
  return <div className="grid justify-items-start gap-2 my-3">
    <button type="button" className="account-action" onClick={toggle}>
      {transactionKey ? hidden ? "Unhide transaction" : "Hide transaction" : `Unhide all transactions (${hiddenTransactions.length})`}
    </button>
    <p className="text-sm">Hiding removes rows from Transactions and the Overview breakdown in this browser. Totals, budgets, Review and payment tools stay unchanged.</p>
    {error && <p role="alert">Could not change visibility. Allow site storage and try again.</p>}
  </div>;
}

export function HiddenRowsToggle({ count, show, onChange }: {
  count: number; show: boolean; onChange: (show: boolean) => void;
}) {
  if (!count) return null;
  return <label className="flex flex-wrap items-center gap-2 py-2 text-sm">
    <input type="checkbox" checked={show} onChange={event => onChange(event.target.checked)} />
    Show hidden rows on this page ({count}) · Totals include hidden rows.
  </label>;
}
