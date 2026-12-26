import { Suspense } from "react";
import { ThemeImage, ThemePicker } from "@/lib/themes/provider";
import { redirect } from "next/navigation";
import { signInAsOwner } from "@/lib/auth/actions";
import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";

async function SignInForm({ searchParams }: PageProps<"/sign-in">) {
  if (await getOwnerSession()) redirect("/");

  const { error } = await searchParams;
  if (!getOwnerAuthConfig()) {
    return <p className="panel-empty">Google sign-in is unavailable.</p>;
  }

  return (
    <form action={signInAsOwner} className="space-y-4">
      {error ? (
        <p role="alert" className="text-sm text-red-800">
          {error === "AccessDenied"
            ? "Sign in with the Google account that owns this dashboard."
            : "Sign-in couldn't be completed. Try again."}
        </p>
      ) : null}
      <button type="submit" className="account-action account-action--primary">
        Sign in with Google
      </button>
    </form>
  );
}

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <main className="sign-in">
      <section className="sign-in__card">
        <div className="sign-in__copy">
          <span className="paw-mark" aria-hidden="true" />
          <h1>Beans Counter</h1>
          <p className="panel-empty">Sign in to your private budgeting workspace.</p>
          <ThemePicker />
          <Suspense fallback={<p role="status">Loading sign-in.</p>}>
            <SignInForm {...props} />
          </Suspense>
        </div>
        <div className="sign-in__art">
          <ThemeImage art="portrait" alt="Beansprout, a gray tabby with white paws" width={448} height={502} preload />
        </div>
      </section>
    </main>
  );
}
