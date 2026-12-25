"use client";

import { Art } from "../shared/art";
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
            <Art name="box" x={9} y={22} width={90} height={60} />
            <Art name="bean" className={styles.dropBean} x={45} y={26} width={18} height={23} />
            <Art name="box-front" x={20} y={48} width={69} height={35} />
            <Art name="seal" className={styles.stamp} x={60} y={52} width={20} height={20} />
          </svg>
          <span className={styles.label}><strong>{notice.source === "rule" ? "Rule: " : ""}{[notice.category, notice.subcategory].filter(Boolean).join(" · ") || "Usual category"}</strong><BeansproutLine scene="sorted" /></span>
        </> : <>
          <svg viewBox="0 0 100 86" className={styles.sortBox} aria-hidden="true">
            <Art name="book" x={3} y={8} width={94} height={70} />
            <Art name="seal" className={styles.stamp} x={55} y={28} width={29} height={29} />
          </svg>
          <span className={styles.label}><strong>Investigation notebook</strong><BeansproutLine scene="detectiveRecorded" /></span>
        </>}
      </div>}
    </div>
  );
}
