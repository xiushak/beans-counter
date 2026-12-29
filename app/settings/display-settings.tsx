"use client";

import { dates, labels, pages, panels, sizes, type Preferences } from "@/lib/preferences/display";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveDisplayPreferences, useDisplayPreferences } from "@/components/display-preferences";
import { eastern } from "@/lib/transactions/timestamp";

const common = new Map([
  [eastern, "Eastern (New York)"], ["America/Chicago", "Central (Chicago)"],
  ["America/Denver", "Mountain (Denver)"], ["America/Los_Angeles", "Pacific (Los Angeles)"],
  ["UTC", "UTC"],
]);
const zones = Intl.supportedValuesOf("timeZone").filter(zone => !common.has(zone));
const field = "min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--foreground)]";

function Choice({ title, value, options, update }: {
  title: string; value: string; options: Record<string, string>; update: (value: string) => void;
}) {
  return <label className="grid min-w-0 content-start gap-2">{title}
    <select className={field} value={value} onChange={event => update(event.target.value)}>
      {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>;
}

export function DisplaySettings() {
  const router = useRouter();
  const preferences = useDisplayPreferences();
  const [draft, setDraft] = useState<Partial<Preferences>>({});
  const saved = { ...preferences, ...draft };
  function change(update: Partial<Preferences>) {
    setDraft({ ...draft, ...update });
    setStatus("");
  }
  function move(index: number, delta: number) {
    const order = [...saved.order];
    order.splice(index + delta, 0, ...order.splice(index, 1));
    change({ order });
  }
  const [limit, setLimit] = useState<string>();
  const [percent, setPercent] = useState<string>();
  const [zone, setZone] = useState<string>();
  const [status, setStatus] = useState("");
  return (
    <section className="report-panel grid gap-3">
      <h2>Display preferences</h2>
      <form className="grid gap-4" onChange={() => setStatus("")} onSubmit={event => {
        event.preventDefault();
        try {
          saveDisplayPreferences({ ...draft, size: saved.size, landing: saved.landing, limit: limit === undefined ? saved.limit : Math.round(Number(limit) * 100),
            percent: Number(percent ?? saved.percent), zone: zone ?? saved.zone });
          setDraft({});
          setLimit(undefined);
          setPercent(undefined);
          router.refresh();
          setZone(undefined);
          setStatus("Saved in this browser.");
        } catch {
          setStatus("Could not save. Allow site storage and try again.");
        }
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice title="After sign-in" options={pages} value={saved.landing} update={landing => change({ landing })} />
          <Choice title="Transactions per page" options={Object.fromEntries(sizes.map(n => [n, String(n)]))}
            value={String(saved.size)} update={value => change({ size: Number(value) })} />
          <Choice title="Transaction date" options={dates} value={saved.date} update={date => change({ date })} />
          <Choice title="Transaction clock" options={{ "12": "12-hour", "24": "24-hour" }}
            value={saved.clock24 ? "24" : "12"} update={value => change({ clock24: value === "24" })} />
          <div className="grid content-start gap-2">
            <label htmlFor="threshold">Group slices below (%)</label>
            <input className={field} id="threshold" type="number" min="0" max="100" step="any" required
              aria-describedby="group-help" value={percent ?? saved.percent} onChange={e => setPercent(e.target.value)} />
            <p id="group-help">Overview combines two or more smaller slices into “Other” on category and card charts. Use 0 to turn grouping off.</p>
          </div>
          <div className="grid min-w-0 content-start gap-2">
            <label htmlFor="zone">Transaction time zone</label>
            <select className={field} id="zone" aria-describedby="zone-help" value={zone ?? saved.zone} onChange={e => setZone(e.target.value)}>
              {[...common].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
              <optgroup label="All other time zones">
                {preferences.ready && zones.map(id => <option key={id} value={id}>{id.replaceAll("_", " ")}</option>)}
              </optgroup>
            </select>
            <p id="zone-help">Displayed dates can shift across midnight. Filters and reports still use the recorded date.</p>
          </div>
          <Choice title="Transaction display density" options={{ comfortable: "Comfortable", compact: "Compact" }}
            value={saved.compact ? "compact" : "comfortable"} update={value => change({ compact: value === "compact" })} />
          <Choice title="Overview pie chart labels" options={labels} value={saved.labels} update={labels => change({ labels })} />
          <label className="grid content-start gap-2">Monthly spending alert (USD)
            <input className={field} type="number" min="0" max="9999999999" step="0.01" placeholder="Off"
              value={limit ?? (saved.limit ? saved.limit / 100 : "")} onChange={e => setLimit(e.target.value)} />
            <span>Overview alerts you when the selected month’s net spending reaches this amount, before filters. Leave blank to turn off.</span>
          </label>
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={saved.privacy} onChange={e => change({ privacy: e.target.checked })} />
          Privacy mode · Hide financial pages until I reveal them
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">Overview panels</legend>
          <p>Check panels to show them. Use the arrows to change their order.</p>
          {saved.order.map((id, index) => <div key={id} className="flex items-center gap-2">
            <label className="flex flex-1 items-center gap-2">
              <input type="checkbox" checked={!saved.hidden.includes(id)} onChange={e => change({
                hidden: e.target.checked ? saved.hidden.filter(item => item !== id) : [...saved.hidden, id],
              })} />
              {panels[id]}
            </label>
            {[-1, 1].map(delta => <button key={delta} type="button" className="account-action disabled:opacity-40"
              aria-label={`Move ${panels[id]} ${delta < 0 ? "up" : "down"}`}
              disabled={!saved.order[index + delta]} onClick={() => move(index, delta)}>{delta < 0 ? "↑" : "↓"}</button>)}
          </div>)}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button className="account-action" type="submit">Save display preferences</button>
          <span role="status">{status || "Applies to this browser only."}</span>
        </div>
      </form>
    </section>
  );
}
