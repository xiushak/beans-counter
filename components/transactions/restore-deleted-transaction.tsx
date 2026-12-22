"use client";

import { useRouter } from "next/navigation";
import type { DeletedTransaction } from "@/lib/transactions/deletion";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

export function RestoreDeletedTransaction({ transactionId, revision, canRestore, summary }: DeletedTransaction) {
  const router = useRouter();
  const { write, busy, feedback } = useTransactionWrite();

  async function restore() {
    const receipt = await write({
      type: "transaction.deletion.set",
      payload: { transactionId, expectedRevision: revision, deleted: false },
    }, "Transaction restored.");
    if (receipt) router.refresh();
  }

  return <div>
    <button className="account-action" type="button" disabled={!canRestore || busy || Boolean(feedback?.receiptId) || feedback?.conflict}
      aria-label={`Restore ${summary?.merchant ?? `transaction ${transactionId}`}`} onClick={() => void restore()}>
      {busy ? "Restoring…" : "Restore"}
    </button>
    <TransactionSaveStatus feedback={feedback} />
    {feedback?.conflict && <button className="account-action" type="button" onClick={() => router.refresh()}>Reload</button>}
  </div>;
}
