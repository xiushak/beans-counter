"use client";

import { useEffect, useRef, useState } from "react";
import { BeansproutLine } from "../beansprout-line";
import { contextual } from "../config/contextual";
import { confirmedDelightEvent, createReceiptTracker, type ConfirmedDelight } from "./receipts";
import styles from "./contextual.module.css";

export function ConfirmedDelights() {
  const [notice, setNotice] = useState<ConfirmedDelight>();
  const panel = useRef<HTMLDivElement>(null);
  const accept = useRef(createReceiptTracker());
  useEffect(() => {
    let timeout: number | undefined;
    function dismiss() {
      window.clearTimeout(timeout);
      if (panel.current?.hidePopover && panel.current.matches(":popover-open")) panel.current.hidePopover();
      setNotice(undefined);
    }
    function receive(event: Event) {
      const detail = (event as CustomEvent<ConfirmedDelight>).detail;
      if (!accept.current(detail.id) || document.hidden) return;
      window.clearTimeout(timeout);
      setNotice(detail);
      if (panel.current?.showPopover && !panel.current.matches(":popover-open")) panel.current.showPopover();
      timeout = window.setTimeout(dismiss, contextual.noticeMs);
    }
    function visibility() { if (document.hidden) dismiss(); }
    window.addEventListener(confirmedDelightEvent, receive);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener(confirmedDelightEvent, receive);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  return (
    <div ref={panel} popover="manual" className={styles.notice} data-visible={Boolean(notice)} aria-hidden="true">
      {notice && <div key={notice.id} className={styles.noticeContent}>
        {notice.kind === "category" ? <>
          <svg viewBox="0 0 108 86" className={styles.sortBox} aria-hidden="true">
            <path d="M21 39l32-13 33 13-33 15z" fill="url(#bean-cocoa)" stroke="#445c5c" />
            <g className={styles.dropBean}><ellipse cx="54" cy="39" rx="8" ry="11" fill="url(#bean-clay)" stroke="#754d3c" /><path d="M53 30q-5 8 2 17" stroke="#754d3c" fill="none" /></g>
            <path d="M21 39l-10 8 24 12 18-5M86 39l10 8-24 12-19-5" fill="url(#bean-ochre)" stroke="#445c5c" strokeLinejoin="round" />
            <path d="M21 45l32 15 33-15v25L53 83 21 69z" fill="url(#bean-ochre)" stroke="#445c5c" strokeLinejoin="round" />
            <path d="M53 60v23" stroke="#445c5c" />
            <g filter="url(#bean-watercolor)" className={styles.stamp} fill="url(#bean-cocoa)" transform="translate(70 62)"><ellipse cx="-7" cy="-6" rx="2.4" ry="3.4"/><ellipse cx="0" cy="-9" rx="2.4" ry="3.4"/><ellipse cx="7" cy="-6" rx="2.4" ry="3.4"/><path d="M-7 5q7-13 14 0 0 7-7 4-7 3-7-4z"/></g>
          </svg>
          <span className={styles.label}><strong>{notice.source === "rule" ? "Rule: " : ""}{[notice.category, notice.subcategory].filter(Boolean).join(" · ") || "Usual category"}</strong><BeansproutLine scene="sorted" /></span>
        </> : <>
          <svg viewBox="0 0 100 86" className={styles.sortBox} aria-hidden="true">
            <rect x="15" y="10" width="70" height="66" rx="5" fill="url(#bean-clay)" stroke="#445c5c" />
            <rect x="24" y="16" width="55" height="53" rx="3" fill="url(#bean-paper)" />
            <path d="M32 27h39M32 36h39M32 45h25M32 54h39" stroke="#c7b6a3" />
            <g filter="url(#bean-watercolor)" className={styles.stamp} fill="url(#bean-cocoa)" transform="translate(53 45) scale(1.7)"><circle r="15" fill="none" stroke="#a65344"/><ellipse cx="-7" cy="-5" rx="2.7" ry="3.5"/><ellipse cx="0" cy="-8" rx="2.7" ry="3.5"/><ellipse cx="7" cy="-5" rx="2.7" ry="3.5"/><path d="M-7 5q7-13 14 0 0 7-7 4-7 3-7-4z"/></g>
          </svg>
          <span className={styles.label}><strong>Investigation notebook</strong><BeansproutLine scene="detectiveRecorded" /></span>
        </>}
      </div>}
    </div>
  );
}
