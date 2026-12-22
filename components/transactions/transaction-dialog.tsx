"use client";

import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { displayAmount } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions/types";
import { TransactionTimestamp } from "./transaction-metadata";
import { TransactionWorkspace } from "./transaction-workspace";
import styles from "./transaction-dialog.module.css";

type TransactionSelection = { transactionKey: string; merchant: string; trigger: HTMLButtonElement };
const TransactionDialogContext = createContext<((selection: TransactionSelection) => void) | null>(null);

function restoreFocus(trigger: HTMLButtonElement) {
  if (trigger.isConnected) {
    trigger.focus({ preventScroll: true });
    return;
  }
  const main = document.querySelector("main");
  if (!main) return;
  if (!main.hasAttribute("tabindex")) {
    main.setAttribute("tabindex", "-1");
    main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
  }
  main.focus({ preventScroll: true });
}

export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [selection, openTransaction] = useState<TransactionSelection | null>(null);
  const [refreshing, startTransition] = useTransition();
  const lastTrigger = useRef<HTMLButtonElement>(null);

  function showTransaction(selection: TransactionSelection) {
    lastTrigger.current = null;
    openTransaction(selection);
  }

  function refreshView() {
    startTransition(() => router.refresh());
  }

  function closeTransaction(trigger: HTMLButtonElement) {
    lastTrigger.current = trigger;
    openTransaction(null);
    requestAnimationFrame(() => {
      if (lastTrigger.current === trigger) restoreFocus(trigger);
    });
  }

  useEffect(() => {
    const trigger = lastTrigger.current;
    if (!selection && !refreshing && trigger && !trigger.isConnected && document.activeElement === document.body) {
      restoreFocus(trigger);
    }
  }, [selection, refreshing]);

  return (
    <TransactionDialogContext value={showTransaction}>
      {children}
      {selection && <TransactionDialog key={selection.transactionKey} selection={selection}
        close={closeTransaction} refreshView={refreshView} />}
    </TransactionDialogContext>
  );
}

export function TransactionOptions({ transactionKey, merchant, label }: { transactionKey: string; merchant: string; label?: string }) {
  const openTransaction = useContext(TransactionDialogContext);
  if (!openTransaction) throw new Error("Transaction options require a transaction dialog provider.");

  return (
    <button className={label ? "account-action" : styles.iconButton} type="button" aria-haspopup="dialog"
      aria-label={`${label || "Open transaction details"} for ${merchant || "this transaction"}`}
      onClick={(event) => openTransaction({ transactionKey, merchant, trigger: event.currentTarget })}>
      {label || <span aria-hidden="true">⋯</span>}
    </button>
  );
}

function TransactionDialog({ selection, close, refreshView }: {
  selection: TransactionSelection;
  close: (trigger: HTMLButtonElement) => void;
  refreshView: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController>(null);
  const saved = useRef(false);
  const closed = useRef(false);
  const [transaction, setTransaction] = useState<TransactionDetail | null>(null);
  const [error, setError] = useState("");
  const titleId = useId();

  const load = useCallback((key: string) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    fetch(`/api/v1/transactions/${encodeURIComponent(key)}`, {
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
  }, []);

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
    load(selection.transactionKey);
    return () => pending.current?.abort();
  }, [load, selection.transactionKey]);

  function reload() {
    setError("");
    load(transaction?.key ?? selection.transactionKey);
  }

  function refreshAfterSave() {
    if (closed.current) {
      refreshView();
      return;
    }
    saved.current = true;
    reload();
  }

  function closeDialog() {
    if (closed.current) return;
    closed.current = true;
    close(selection.trigger);
    // The open workspace refreshes from its detail endpoint after each write.
    // Refresh its surrounding list once when returning to it.
    if (saved.current) refreshView();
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
          <button className="account-action" type="button" onClick={reload}>Retry</button>
        </div>}
        {transaction ? <TransactionWorkspace transaction={transaction} showTimestamp={false}
          onSaved={refreshAfterSave} onReload={reload} /> :
          !error && <p role="status">Loading transaction…</p>}
      </div>
    </dialog>
  );
}
