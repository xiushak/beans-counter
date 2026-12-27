"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { displayAmount, displayDay } from "@/lib/format";
import { saveWorkbookEdit } from "@/lib/workbook/save";
import styles from "./cash-flow.module.css";

const key = "beans.checking.buffer";
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  return () => window.removeEventListener("storage", refresh);
}
function readBuffer() {
  try { return localStorage.getItem(key) ?? "0"; } catch { return "0"; }
}

export function CheckingTools({ today, opening, asOf, calculated, minimum, sample, ledger }: {
  today: string; opening: number | null; asOf: string | null; calculated: number | null; minimum: number | null;
  sample: boolean; ledger: { day: string; balance: number }[];
}) {
  const router = useRouter();
  const stored = useSyncExternalStore(subscribe, readBuffer, () => "0");
  const [override, setOverride] = useState<string>();
  const buffer = override ?? stored;
  const floor = Math.round(Number(buffer) * 100);
  const [day, setDay] = useState(today);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const balance = Math.round(Number(value) * 100);
  const estimate = calculated === null ? null : ledger.findLast(row => row.day <= day)?.balance ?? opening;
  const room = minimum !== null && Number.isSafeInteger(floor) && floor >= 0 ? minimum - floor : null;
  return <div className={styles.tools}>
    <label>Minimum buffer ($) <input type="number" min="0" step=".01" value={buffer}
      onChange={event => {
        const raw = event.target.value;
        setOverride(raw);
        try { if (event.target.validity.valid) localStorage.setItem(key, raw); } catch { /* Session only. */ }
      }} /></label>
    <p>Estimated safe to spend · <strong>{room === null ? "Unavailable" : displayAmount(Math.max(0, room))}</strong></p>
    {room !== null && room < 0 && <p role="alert">Projected shortfall against buffer · {displayAmount(-room)}</p>}
    <small>Lowest projected balance less your buffer. Missing alerts or unscheduled bills can reduce this amount.</small>
    <details>
      <summary>Reconcile checking balance</summary>
      <form onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        if (sample) { setMessage("Preview only. Sample data stays unchanged."); return; }
        setSaving(true);
        try {
          await saveWorkbookEdit({ requestId: crypto.randomUUID(), type: "checking.reconcile",
            payload: { balance, day, expected: opening, asOf } });
          setMessage("Closing balance saved.");
          setValue("");
          router.refresh();
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Refresh to verify the saved balance.");
        } finally { setSaving(false); }
      }}>
        <p>Use a bank closing balance that includes every posting on that date. Saving replaces the recorded starting point.</p>
        <label>Closing date <input type="date" required min={asOf && asOf <= today ? asOf : "2000-01-01"} max={today}
          value={day} onChange={event => setDay(event.target.value)} /></label>
        <label>Bank balance ($) <input required type="number" step=".01" value={value}
          onChange={event => { setValue(event.target.value); setMessage(""); }} /></label>
        {value && day && estimate !== null && <p>Difference on {displayDay(day)} · {displayAmount(balance - estimate)}</p>}
        <button className="account-action" disabled={saving}>{sample ? "Preview reconciliation" : "Save closing balance"}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  </div>;
}
