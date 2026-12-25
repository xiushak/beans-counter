"use client";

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

function Mitten() {
  return <g fill="url(#bean-paper)" stroke="#445c5c" strokeWidth="1.6" strokeLinecap="round">
    <path d="M-10 2Q-13-10 0-10Q13-10 10 2Q10 8 0 8Q-10 8-10 2Z" />
    <path d="M-4 7V3M4 7V3" />
  </g>;
}

export function RecurringDetective({ detected }: Pick<SubscriptionData, "detected">) {
  const familiar = detected.some(service => (service.alerts ?? 0) > 1);
  return <Desk scene={familiar ? "familiarClue" : "recurringClue"}>
    <Image src="/delights/beansprout-portrait.png" width={448} height={502} className={styles.sleuth} alt="" unoptimized />
    <svg filter="url(#bean-watercolor)" viewBox="0 0 120 80" fill="none" stroke="#445c5c" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M42 35h72v38H4V59h38Z" fill="url(#bean-ochre)" />
      <path d="M50 66V21l5 3 5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3 4-3v45Z" fill="url(#bean-paper)" />
      <path d="M60 32h23M92 32h7M60 44h23M92 44h7M60 56h23M92 56h7" stroke="#b39b83" />
      <g className={styles.glass}>
        <path d="M64 53L43 66" strokeWidth="8" strokeLinecap="round" />
        <circle cx="74" cy="44" r="16" fill="url(#bean-teal)" fillOpacity=".8" strokeWidth="4" />
        <path d="M63 44h22" strokeWidth="3" />
        <path d="M65 40q2-6 10-6" stroke="white" strokeLinecap="round" strokeWidth="3" />
        <g transform="translate(44 63)"><Mitten /></g>
      </g>
    </svg>
  </Desk>;
}

export function CaughtUpCat() {
  return <Desk scene="filesClear">
    <svg filter="url(#bean-watercolor)" viewBox="0 0 120 80" fill="url(#bean-paper)" stroke="#445c5c" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M8 48h100v26H8Z" />
      <path d="M10 54h98M6 59h97M9 64h100M13 69h94" stroke="#cda67c" />
      <path d="M5 49h107v7H5Z" fill="url(#bean-ochre)" />
      <path d="M83 49h24v28H83Z" fill="#f8dfa0" />
      <path d="M88 65l5 5 9-13" fill="none" stroke="#546951" strokeWidth="3" />
    </svg>
    <Image src="/delights/beansprout-nap.png" width={480} height={270} className={styles.nap} alt="" unoptimized />
  </Desk>;
}

type HistoryProps = Pick<SubscriptionData, "bills"> & { name: string; linked: SubscriptionData["transactions"] };

export function FilingCabinet({ bills, name, linked }: HistoryProps) {
  return <Desk compact scene={historyScene(bills, name, linked)}>
    <svg filter="url(#bean-watercolor)" viewBox="0 0 120 80" stroke="#445c5c" strokeWidth="2" strokeLinejoin="round">
      <rect x="8" y="4" width="64" height="69" rx="5" fill="url(#bean-clay)" />
      <rect x="14" y="10" width="52" height="24" rx="3" fill="url(#bean-ochre)" />
      <path d="M30 20v5h20v-5" fill="none" strokeWidth="3" />
      <rect x="14" y="39" width="52" height="28" rx="2" fill="#735344" />
      <g className={styles.drawer}>
        <path d="M17 42h48l17 15H34Z" fill="#ffd185" />
        <g className={styles.papers}>
          <path d="M28 54l-3-24 33-4 5 29Z" fill="#f5dba6" />
          <path d="M38 53l5-31 32 6-5 29Z" fill="url(#bean-paper)" />
          <path d="M48 31l20 4m-22 3 19 4" stroke="#a39482" />
        </g>
        <rect x="29" y="48" width="54" height="27" rx="3" fill="url(#bean-ochre)" />
        <path d="M46 58v5h20v-5" fill="none" strokeWidth="3" />
        <path d="M114 46Q89 44 63 54l5 14q32-8 46-6" fill="url(#bean-tabby)" />
        <path d="M84 48l4 13m6-14 2 10" strokeWidth="4" />
        <g transform="translate(63 60) rotate(65)"><Mitten /></g>
      </g>
    </svg>
  </Desk>;
}

function ApprovalStamp() {
  return <svg filter="url(#bean-watercolor)" viewBox="0 0 100 78" stroke="#445c5c" strokeWidth="2" strokeLinejoin="round">
    <path d="M7 43h74l10 28H17Z" fill="url(#bean-paper)" />
    <path d="M17 50h14m-12 6h14m-12 6h11" stroke="#d4bfa8" />
    <g className={styles.seal} fill="#ad5045" stroke="none">
      <ellipse cx="57" cy="57" rx="20" ry="11" fill="none" stroke="#ad5045" />
      <path d="M49 61q8-13 16 0c0 4-5 1-8 1s-8 3-8-1" />
      {[47, 54, 61, 68].map(x => <ellipse key={x} cx={x} cy={x === 47 || x === 68 ? 56 : 52} rx="2.6" ry="2.3" />)}
    </g>
    <g className={styles.press}>
      <path d="M52 22C18-4 94-4 62 22v9H52Z" fill="#be634e" />
      <rect x="34" y="27" width="46" height="10" rx="3" fill="#cb955e" />
      <path d="M36 37h42" strokeWidth="4" />
      <g transform="translate(57 11) scale(1.4 1)"><Mitten /></g>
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
