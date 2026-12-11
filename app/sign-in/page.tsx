import { Suspense } from "react";
import { redirect } from "next/navigation";
import { signInAsOwner } from "@/lib/auth/actions";
import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";

async function SignInForm({ searchParams }: PageProps<"/sign-in">) {
  if (await getOwnerSession()) redirect("/");

  const { error } = await searchParams;
  if (!getOwnerAuthConfig()) {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">Google sign-in is unavailable.</p>;
  }

  return (
    <form action={signInAsOwner} className="space-y-4">
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error === "AccessDenied"
            ? "Sign in with the Google account that owns this dashboard."
            : "Sign-in couldn't be completed. Try again."}
        </p>
      ) : null}
      <button
        type="submit"
        className="rounded-lg bg-zinc-900 px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-4 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-300"
      >
        Sign in with Google
      </button>
    </form>
  );
}

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <main className="grid min-h-dvh place-items-center px-6 py-12">
      <section className="w-full max-w-sm space-y-5">
        <h1 className="text-3xl font-semibold tracking-tight">Beans Counter</h1>
        <Suspense fallback={<p role="status">Loading sign-in…</p>}>
          <SignInForm {...props} />
        </Suspense>
      </section>
    </main>
  );
}
