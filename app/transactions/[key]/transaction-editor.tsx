"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { isCommandStatus, isUuid, type CommandStatus } from "@/lib/commands/schema";
import type { TransactionDetail, TransactionEditFields } from "@/lib/transactions/types";
import styles from "../transactions.module.css";

const fields = ["memo", "category", "subcategory", "tags"] as const;
const statusText: Record<CommandStatus, string> = {
  queued: "Correction queued. Apps Script will apply it when it checks the inbox.",
  running: "Apps Script is checking the correction.",
  completed: "Correction applied. Open the transaction again from the list to see current values.",
  conflict: "The source row changed. Open the transaction again to review its current values.",
  failed: "The correction failed. Check the command history before trying again.",
};

export function TransactionEditor({ editor }: { editor: NonNullable<TransactionDetail["editor"]> }) {
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [command, setCommand] = useState<{ id: string; status: CommandStatus } | null>(null);
  const id = command?.id;
  const waiting = command?.status === "queued" || command?.status === "running";

  useEffect(() => {
    if (!id || !waiting) return;

    let cancelled = false;
    let timer: number | undefined;
    const controller = new AbortController();
    async function checkStatus() {
      try {
        const response = await fetch(`/api/v1/commands?id=${id}`, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
        });
        if (response.status === 401 || response.status === 403) {
          if (!cancelled) setMessage("Sign in again to check the correction’s status.");
          return;
        }
        if (response.ok) {
          const data: { commands?: { id?: unknown; status?: unknown }[] } = await response.json();
          const found = Array.isArray(data?.commands) ? data.commands.find((item) => item?.id === id) : undefined;
          if (found && isCommandStatus(found.status) && !cancelled && id) {
            setCommand({ id, status: found.status });
            if (found.status !== "queued" && found.status !== "running") return;
          }
        }
      } catch {
        // A temporary status failure does not change the accepted command.
      }
      if (!cancelled) timer = window.setTimeout(checkStatus, 4_000);
    }
    timer = window.setTimeout(checkStatus, 4_000);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id, waiting]);

  async function queueCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || command) return;

    const data = new FormData(event.currentTarget);
    const changes: Partial<TransactionEditFields> = {};
    const expected: Partial<TransactionEditFields> = {};
    for (const field of fields) {
      const value = data.get(field);
      const original = editor.fields[field];
      const displayed = field === "memo" ? original.replace(/\r\n?/g, "\n") : original;
      if (typeof value !== "string" || value === displayed) continue;
      changes[field] = value;
      expected[field] = original;
    }
    if (Object.keys(changes).length === 0) {
      setMessage("Change a field before saving.");
      return;
    }

    const payload = { sheet: editor.sheet, recordId: editor.recordId, changes, expected };
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) {
      lastRequest.current = { fingerprint, id: crypto.randomUUID() };
    }

    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/v1/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: lastRequest.current.id, type: "transaction.correct", payload }),
        signal: AbortSignal.timeout(12_000),
      });
      if (response.status !== 202) {
        setMessage(response.status === 401 || response.status === 403
          ? "Reconnect command access before saving. Retry with the same changes."
          : "The correction was not confirmed. Try saving the same changes again.");
        return;
      }
      const result: { id?: unknown; status?: unknown } = await response.json();
      if (!isUuid(result?.id) || result.id !== lastRequest.current.id || !isCommandStatus(result.status)) {
        throw new Error("Invalid command response");
      }
      setCommand({ id: result.id, status: result.status });
    } catch {
      setMessage("The correction was not confirmed. Try saving the same changes again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="transaction-editor-heading">
      <h2 id="transaction-editor-heading">Correct transaction</h2>
      <p className={styles.muted}>Edit the source row values. Merchant rules may still affect the category shown in reports.</p>
      <form className={styles.editor} onSubmit={queueCorrection}>
        <fieldset disabled={busy || Boolean(command)}>
          <label className={styles.wide}>Memo <textarea name="memo" rows={3} maxLength={1000} defaultValue={editor.fields.memo} /></label>
          <label>Category <input name="category" maxLength={250} defaultValue={editor.fields.category} /></label>
          <label>Subcategory <input name="subcategory" maxLength={250} defaultValue={editor.fields.subcategory} /></label>
          <label>Tags <input name="tags" maxLength={250} defaultValue={editor.fields.tags} /></label>
          <button className={styles.primary} type="submit">{busy ? "Queuing…" : "Queue correction"}</button>
        </fieldset>
      </form>
      {(command || message) && <p className={styles.status} role="status">{message || (command && statusText[command.status])}</p>}
    </section>
  );
}
