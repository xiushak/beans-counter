import { PrivacyToggle } from "./privacy-toggle";
import { ThemePicker } from "@/lib/themes/provider";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOutOwner } from "@/lib/auth/actions";

const pages = [
  { href: "/", label: "Overview" },
  { href: "/transactions", label: "Transactions" },
  { href: "/review", label: "Review" },
  { href: "/charts", label: "Charts" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/reimbursements", label: "Reimbursements" },
  { href: "/settings", label: "Settings" },
] as const;

export function WorkspaceNav({ current, sessionControl }: {
  current: typeof pages[number]["href"];
  sessionControl?: ReactNode;
}) {
  return (
    <>
    <header className="workspace-header">
      <div className="dashboard-frame workspace-header__bar">
        <Link href="/" className="workspace-brand" prefetch={false}>
          <span className="paw-mark" aria-hidden="true" />
          Beans Counter
        </Link>
        <div className="workspace-actions">
          <ThemePicker />
          {sessionControl ?? (
            <form action={signOutOwner}>
              <button className="account-action" type="submit">Sign out</button>
            </form>
          )}
        </div>
      </div>
      <nav aria-label="Budgeting workspace" className="dashboard-frame workspace-nav">
        {pages.map(({ href, label }) => (
          <Link key={href} href={href} prefetch={false} aria-current={current === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
    {current !== "/settings" && <PrivacyToggle key={current} />}
    </>
  );
}
