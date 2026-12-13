"use client";

import { useActionState } from "react";
import { assignRecordIdsForOwner, prepareWorkbookForOwner } from "./actions";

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

export function AssignRecordIdsForm() {
  const [result, action, pending] = useActionState(assignRecordIdsForOwner, { message: "" });
  return (
    <form action={action} className="grid gap-2 justify-items-start">
      <button className="account-action" type="submit" disabled={pending}>
        {pending ? "Assigning IDs…" : "Assign missing transaction IDs"}
      </button>
      {result.message && <p role="status">{result.message}</p>}
    </form>
  );
}
