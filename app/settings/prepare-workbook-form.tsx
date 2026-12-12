"use client";

import { useActionState } from "react";
import { prepareWorkbookForOwner } from "./actions";

export function PrepareWorkbookForm() {
  const [result, action, pending] = useActionState(prepareWorkbookForOwner, { message: "" });
  return (
    <form action={action} className="grid gap-2 justify-items-start">
      <button className="account-action" type="submit" disabled={pending}>
        {pending ? "Preparing workbook…" : "Prepare edit tabs"}
      </button>
      {result.message && <p role="status">{result.message}</p>}
    </form>
  );
}
