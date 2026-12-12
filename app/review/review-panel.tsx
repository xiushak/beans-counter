"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ReviewQueue } from "@/lib/review/queue";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function ReviewPanel({ queue }: { queue: ReviewQueue }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const reasons = [...new Set(queue.items.map((item) => item.reason))].filter(Boolean).sort();
  const searchText = query.trim().toLowerCase();
  const items = queue.items.filter((item) => (!reason || item.reason === reason) &&
    (!searchText || item.merchant.toLowerCase().includes(searchText)));

  return (
    <section className="report-panel">
      <h2>Workbook review queue</h2>
      <p className="report-panel__description">{queue.source === "fixture" && "Sample workbook · "}{queue.items.length} items</p>
      <button type="button" className="account-action mb-3" disabled={refreshing}
        onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Refreshing…" : "Refresh queue"}</button>
      {queue.items.length > 0 && (
        <div className="flex flex-wrap gap-3 mb-4">
          <label className="grid gap-1 text-sm font-semibold">Reason
            <select className="account-action" value={reason} onChange={(event) => setReason(event.target.value)}>
              <option value="">All reasons</option>{reasons.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Merchant
            <input type="search" className="account-action" placeholder="Search merchants" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
      )}
      {items.length ? <div className="grid gap-3">
        {items.map((item, index) => (
          <details key={JSON.stringify([item.date, item.merchant, item.amountMinor, item.reason, index])} className="contributions">
            <summary className="contributions__summary">
              <span className="break-words">{item.merchant || "Unlabeled transaction"}<small className="block font-normal">{item.date} · {item.reason || "Review needed"}</small></span>
              <span>{money.format(item.amountMinor / 100)}</span><span aria-hidden="true" className="contributions__chevron" />
            </summary>
            <div className="px-3 py-4 grid gap-3 text-sm">
              <div><strong>Alert status</strong><p>{item.alertStatus || "Unavailable"}</p></div>
              <div><strong>Evidence</strong>
                <p className="flex flex-wrap gap-x-4">
                  {item.sourceUrl && <a className="underline" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Open workbook row</a>}
                  {item.emailUrl && <a className="underline" href={item.emailUrl} target="_blank" rel="noopener noreferrer">Open source in Gmail</a>}
                  {!item.sourceUrl && !item.emailUrl && "No verified source links available."}
                </p>
              </div>
            </div>
          </details>
        ))}
      </div> : <p className="panel-empty">{queue.items.length ? "No items match these filters." : "No transactions need review."}</p>}
    </section>
  );
}
