"use client";

import { useActionState } from "react";
import { createCommandInboxForOwner } from "./actions";

export function CreateInboxForm() {
  const [result, action, pending] = useActionState(createCommandInboxForOwner, {});
  if (result.id) return (
    <div className="grid gap-2" role="status">
      <p>Command inbox created. Enter the ID in the worker setup.</p>
      <p className="break-all"><code>{result.id}</code></p>
      <a className="underline" href={"https://docs.google.com/spreadsheets/d/" + result.id + "/edit"} target="_blank" rel="noreferrer">
        Open command inbox
      </a>
    </div>
  );

  return (
    <form action={action} className="grid gap-2 justify-items-start">
      <button className="account-action" type="submit" disabled={pending}>
        {pending ? "Creating command inbox…" : "Create command inbox"}
      </button>
      {result.message && <p role="status">{result.message}</p>}
    </form>
  );
}
