"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isCommandStatus, isUuid, type CommandSummary, type CommandType } from "@/lib/commands/schema";

type Inbox = { commands: CommandSummary[]; capabilities: string[] };

export function useCommandInbox() {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const requestIds = useRef(new Map<string, string>());
  const busy = useRef(false);
  const readSequence = useRef(0);

  const readInbox = useCallback((signal?: AbortSignal) => {
    const sequence = ++readSequence.current;
    const timeout = AbortSignal.timeout(15000);
    return fetch("/api/v1/commands", {
      cache: "no-store", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data: Inbox = await response.json();
      if (!Array.isArray(data.commands) || !Array.isArray(data.capabilities)) throw new Error();
      if (!signal?.aborted && sequence === readSequence.current) {
        setInbox(data);
        setUnavailable(false);
      }
    }).catch(() => {
      if (!signal?.aborted && sequence === readSequence.current) {
        setInbox(null);
        setUnavailable(true);
      }
    });
  }, []);
  const refresh = useCallback(() => readInbox(), [readInbox]);

  useEffect(() => {
    const controller = new AbortController();
    void readInbox(controller.signal);
    return () => controller.abort();
  }, [readInbox]);

  const pending = inbox?.commands.some((command) => command.status === "queued" || command.status === "running");
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      timer = setTimeout(async () => {
        if (document.visibilityState === "visible") await readInbox(controller.signal);
        if (!controller.signal.aborted) schedule();
      }, 5000);
    }
    schedule();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pending, readInbox]);

  async function submit(type: CommandType, payload: object): Promise<boolean> {
    if (busy.current || !inbox?.capabilities.includes(type)) return false;
    busy.current = true;
    setSubmitting(true);
    setMessage("");
    const key = JSON.stringify([type, payload]);
    try {
      const requestId = requestIds.current.get(key) ?? crypto.randomUUID();
      requestIds.current.set(key, requestId);
      const response = await fetch("/api/v1/commands", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, type, payload }), signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        if (response.status >= 500) throw new Error();
        requestIds.current.delete(key);
        setMessage(response.status === 401 ? "Your session has expired. Sign in again." :
          response.status === 409 ? "This request conflicts with the current data. Refresh before trying again." :
          "The command was declined. Refresh to check availability.");
        await refresh();
        return false;
      }
      const result = await response.json() as { id?: unknown; status?: unknown };
      if (!isUuid(result.id) || result.id !== requestId || !isCommandStatus(result.status)) throw new Error();
      requestIds.current.delete(key);
      setMessage(`Request received · ${result.status}.`);
      await refresh();
      return true;
    } catch {
      setMessage("Receipt could not be confirmed. Retry the same request to check it safely.");
      return false;
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  return { inbox, unavailable, submitting, message, refresh, submit };
}
