import Link from "next/link";
import type { ReactNode } from "react";
import { displayAmount, displayDay } from "@/lib/format";
import { WorkspaceNav } from "./workspace-nav";
import styles from "./planning.module.css";

export function PlanningPage({ current, title, sample, children }: {
  current: "/subscriptions" | "/reimbursements";
  title: string;
  sample?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <WorkspaceNav current={current} />
      <main className="dashboard dashboard-frame">
        <div className="dashboard__intro">
          <div>
            <h1>{title}</h1>
            {sample && <p className="dashboard__period">Sample data</p>}
          </div>
        </div>
        {children}
      </main>
    </>
  );
}

export function PlanningUnavailable() {
  return (
    <section className="report-panel">
      <h2>Workbook data unavailable</h2>
      <p className="report-panel__description">
        Reload to try again or <Link className="underline" href="/" prefetch={false}>check your Google Sheets connection</Link>.
      </p>
    </section>
  );
}

export function PlanningTable({ headers, label, children }: { headers: string[]; label: string; children: ReactNode }) {
  return (
    <div className={styles.scroll} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <thead><tr>{headers.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function PlanningDate({ value }: { value: string | null }) {
  return value ? <time className={styles.amount} dateTime={value}>{displayDay(value)}</time> : "—";
}

export function PlanningAmount({ value }: { value: number | null }) {
  return <span className={styles.amount}>{value === null ? "—" : displayAmount(value)}</span>;
}
