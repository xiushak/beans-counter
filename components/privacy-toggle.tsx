"use client";

import { useState } from "react";
import { useDisplayPreferences } from "./display-preferences";

export function PrivacyToggle() {
  const { privacy, ready } = useDisplayPreferences();
  if (!ready) return <span data-private="pending" hidden />;
  return privacy ? <Toggle /> : <span data-private="off" hidden />;
}

function Toggle() {
  const [revealed, setRevealed] = useState(false);
  return <div className="dashboard-frame py-3" data-private={revealed ? "off" : "on"}>
    <button className="account-action" type="button" onClick={() => setRevealed(!revealed)}>
      {revealed ? "Hide financial details" : "Show financial details"}
    </button>
  </div>;
}
