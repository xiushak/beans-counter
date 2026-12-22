"use client";

import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode,
} from "react";
import { displayAmount } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions/types";
import { TransactionTimestamp } from "./transaction-metadata";
import { TransactionWorkspace } from "./transaction-workspace";
import styles from "./transaction-dialog.module.css";

type TransactionSelection = { transactionKey: string; merchant: string; trigger: HTMLButtonElement };
const TransactionDialogContext = createContext<((selection: TransactionSelection) => void) | null>(null);

export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const [selection, openTransaction] = useState<TransactionSelection | null>(null);

  return (
    <TransactionDialogContext value={openTransaction}>
      {children}
      {selection && <TransactionDialog key={selection.transactionKey} selection={selection} close={() => openTransaction(null)} />}
    </TransactionDialogContext>
  );
}

export function TransactionOptions({ transactionKey, merchant }: { transactionKey: string; merchant: string }) {
  const openTransaction = useContext(TransactionDialogContext);
  if (!openTransaction) throw new Error("Transaction options require a transaction dialog provider.");

  return (
    <button className={styles.iconButton} type="button" aria-haspopup="dialog"
      aria-label={`Open transaction details for ${merchant || "this transaction"}`}
      onClick={(event) => openTransaction({ transactionKey, merchant, trigger: event.currentTarget })}>
      <span aria-hidden="true">⋯</span>
    </button>
  );
}

function TransactionDialog({ selection, close }: { selection: TransactionSelection; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController>(null);
  const [transaction, setTransaction] = useState<TransactionDetail | null>(null);
  const [error, setError] = useState("");
  const titleId = useId();

  const load = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    fetch(`/api/v1/transactions/${encodeURIComponent(selection.transactionKey)}`, {
      cache: "no-store", signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null) as { transaction?: TransactionDetail; error?: string } | null;
        if (!response.ok || !data?.transaction) throw new Error(data?.error || "Transaction details could not be loaded.");
        if (!controller.signal.aborted) {
          setTransaction(data.transaction);
          setError("");
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Transaction details could not be loaded.");
        }
      });
  }, [selection.transactionKey]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    load();
    return () => pending.current?.abort();
  }, [load]);

  function closeDialog() {
    close();
    requestAnimationFrame(() => {
      if (selection.trigger.isConnected) {
        selection.trigger.focus({ preventScroll: true });
      } else {
        const main = document.querySelector("main");
        if (!main) return;
        if (!main.hasAttribute("tabindex")) {
          main.setAttribute("tabindex", "-1");
          main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
        }
        main.focus({ preventScroll: true });
      }
    });
  }

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby={titleId} onClose={(event) => {
      if (!event.currentTarget.open) closeDialog();
    }}>
      <header className={styles.dialogHeader}>
        <div>
          <h2 id={titleId}>{transaction?.merchant || selection.merchant || "Transaction"}</h2>
          {transaction && <p>
            <strong>{displayAmount(transaction.amountMinor)}</strong>
            <TransactionTimestamp date={transaction.date} timeEt={transaction.timeEt} />
          </p>}
        </div>
        <button className={styles.iconButton} type="button" aria-label="Close transaction details"
          onClick={() => dialog.current?.close()}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className={styles.dialogBody}>
        {error && <div className={styles.loadError}>
          <p role="status">{error}</p>
          <button className="account-action" type="button" onClick={() => { setError(""); load(); }}>Retry</button>
        </div>}
        {transaction ? <TransactionWorkspace transaction={transaction} showTimestamp={false} onSaved={load} /> :
          !error && <p role="status">Loading transaction…</p>}
      </div>
    </dialog>
  );
}
