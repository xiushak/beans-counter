"use client";

import { Art } from "../shared/art";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { SubscriptionData } from "../../planning/subscriptions";
import type { EditReceipt, SubscriptionChange } from "../../workbook/schema";
import { BeansproutLine } from "../beansprout-line";
import { contextual } from "../config/contextual";
import { createReceiptTracker } from "../contextual/receipts";
import { pickLine, type Scene } from "../dialogue";
import { historyScene, receiptScene } from "./office-scenes";
import styles from "./office.module.css";

function Desk({ children, scene, compact = false }: {
  children: ReactNode; scene: Scene; compact?: boolean;
}) {
  // Let the detective finish the one-shot inspection when scrolled into view.
  const desk = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = desk.current;
    if (!element) return;
    let inView = false;
    function update() {
      if (element) element.dataset.active = String(inView && !document.hidden);
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return <span ref={desk} className={styles.desk} data-compact={compact} aria-hidden="true">
    <span className={styles.stage}>{children}</span>
    <BeansproutLine scene={scene} />
  </span>;
}

export function RecurringDetective({ detected }: Pick<SubscriptionData, "detected">) {
  const familiar = detected.some(service => (service.alerts ?? 0) > 1);
  return <Desk scene={familiar ? "familiarClue" : "recurringClue"}>
    <Image src="/delights/beansprout-portrait.png" width={448} height={502} className={styles.sleuth} alt="" unoptimized />
    <svg viewBox="0 0 120 80">
      <Art name="receipt" x={47} y={10} width={68} height={64} />
      <g className={styles.glass}>
        <Art name="lens" x={-90} y={26} width={47} height={41} transform="scale(-1 1)" />
        <Art name="mitten" x={32} y={53} width={24} height={20} />
      </g>
    </svg>
  </Desk>;
}

export function CaughtUpCat() {
  return <Desk scene="filesClear">
    <svg viewBox="0 0 120 80">
      <Art name="files" x={5} y={44} width={108} height={34} />
    </svg>
    <Image src="/delights/beansprout-nap.png" width={480} height={270} className={styles.nap} alt="" unoptimized />
  </Desk>;
}

type HistoryProps = Pick<SubscriptionData, "bills"> & { name: string; linked: SubscriptionData["transactions"] };

export function FilingCabinet({ bills, name, linked }: HistoryProps) {
  return <Desk compact scene={historyScene(bills, name, linked)}>
    <svg viewBox="0 0 120 80">
      <Art name="cabinet" x={6} y={3} width={68} height={71} />
      <g className={styles.drawer}>
        <Art name="papers" className={styles.papers} x={23} y={21} width={49} height={39} />
        <Art name="drawer" x={23} y={47} width={60} height={29} />
        <Art name="arm" x={52} y={42} width={66} height={27} />
      </g>
    </svg>
  </Desk>;
}

function ApprovalStamp() {
  return <svg viewBox="0 0 100 78">
    <Art name="sheet" x={7} y={40} width={84} height={35} />
    <Art name="seal" className={styles.seal} x={46} y={46} width={22} height={22} />
    <g className={styles.press}>
      <Art name="stamp" x={34} y={4} width={46} height={34} />
      <Art name="mitten" x={41} y={1} width={29} height={19} />
    </g>
  </svg>;
}

export function useOfficeReceipt() {
  const accept = useRef(createReceiptTracker());
  const previous = useRef<string | undefined>(undefined);
  const [notice, setNotice] = useState<{ id: string; line: string; stamp: boolean }>();

  useEffect(() => {
    if (!notice) return;
    const dismiss = () => setNotice(undefined);
    const timeout = window.setTimeout(dismiss, contextual.noticeMs);
    document.addEventListener("visibilitychange", dismiss);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", dismiss);
    };
  }, [notice]);

  function celebrate(receipt: EditReceipt, requestId: string, action: SubscriptionChange["action"], detected: boolean) {
    const scene = receiptScene(receipt, requestId, action, detected);
    if (!scene || document.hidden || !accept.current(requestId)) return;
    const line = pickLine(scene, Math.random, previous.current);
    previous.current = line;
    setNotice({ id: requestId, line, stamp: action === "add" });
  }

  const approval = notice && <span key={notice.id} className={styles.approval} aria-hidden="true">
    {notice.stamp && <ApprovalStamp />}
    {notice.line}
  </span>;
  return { celebrate, approval, clearApproval: () => setNotice(undefined) };
}
