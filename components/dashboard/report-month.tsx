"use client";

import { useState } from "react";

export function ReportMonth({ month, label }: { month: string; label: string }) {
  const [displayed, setDisplayed] = useState({ month, turned: false });

  if (displayed.month !== month) {
    setDisplayed({ month, turned: true });
  }

  return (
    <p className="overview-hero__month" aria-live="polite" aria-atomic="true">
      <span key={month} className="overview-hero__month-label" data-turned={displayed.turned || undefined}>
        <time dateTime={month}>{label}</time>
        {displayed.turned && <span className="overview-hero__sock" aria-hidden="true" />}
      </span>
    </p>
  );
}
