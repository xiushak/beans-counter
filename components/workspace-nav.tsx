import Link from "next/link";
import { signOutOwner } from "@/lib/auth/actions";

const pages = [
  { href: "/", label: "Overview" },
  { href: "/transactions", label: "Transactions" },
  { href: "/review", label: "Review" },
  { href: "/charts", label: "Charts" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/reimbursements", label: "Reimbursements" },
  { href: "/settings", label: "Settings" },
];

export function WorkspaceNav({ showSignOut = true }: { showSignOut?: boolean }) {
  return (
    <nav aria-label="Budgeting workspace" className="dashboard-frame flex flex-wrap items-center gap-x-5 gap-y-2 py-3 text-sm font-semibold">
      {pages.map(({ href, label }) => (
        <Link key={href} href={href} prefetch={false} className="rounded-sm py-1 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4">
          {label}
        </Link>
      ))}
      {showSignOut && (
        <form action={signOutOwner} className="ml-auto">
          <button className="account-action" type="submit">Sign out</button>
        </form>
      )}
    </nav>
  );
}
