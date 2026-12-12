"use client";

import Script from "next/script";
import { useState } from "react";
import { WORKBOOK_FILE_SCOPE } from "@/lib/auth/sheets-grant";
import { connectWorkbookEditing } from "./actions";

type Token = { access_token?: string; scope?: string };
type Selection = { action: string; docs?: { id: string }[] };
type PickerBuilder = {
  addView(view: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setCallback(callback: (data: Selection) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
};
type GoogleWindow = Window & {
  gapi?: { load(name: string, config: { callback: () => void; onerror: () => void }): void };
  google?: {
    accounts?: { oauth2: { initTokenClient(config: {
      client_id: string;
      scope: string;
      include_granted_scopes: boolean;
      callback: (token: Token) => void;
      error_callback: () => void;
    }): { requestAccessToken(options: { prompt: string }): void } } };
    picker?: {
      PickerBuilder: new () => PickerBuilder;
      ViewId: { SPREADSHEETS: string };
      Action: { PICKED: string; CANCEL: string; ERROR: string };
    };
  };
};

export function WorkbookPicker({ workbookId, clientId, projectNumber, apiKey }: {
  workbookId: string; clientId: string; projectNumber: string; apiKey: string;
}) {
  const [pickerReady, setPickerReady] = useState(false);
  const [oauthReady, setOauthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(false);
  const [message, setMessage] = useState("");

  function failed() {
    setBusy(false);
    setMessage("Google could not open the workbook picker. Check the Google Picker configuration and try again.");
  }

  function chooseWorkbook() {
    const { picker, accounts } = (window as GoogleWindow).google ?? {};
    if (!picker || !accounts) return failed();
    setBusy(true);
    setSelected(false);
    setMessage("");

    try {
      const client = accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: WORKBOOK_FILE_SCOPE,
        include_granted_scopes: false,
        error_callback: failed,
        callback: (token) => {
          if (!token.access_token || token.scope?.trim() !== WORKBOOK_FILE_SCOPE) return failed();
          try {
            new picker.PickerBuilder()
              .addView(picker.ViewId.SPREADSHEETS)
              .setAppId(projectNumber)
              .setDeveloperKey(apiKey)
              .setOAuthToken(token.access_token)
              .setCallback((event) => {
                if (event.action === picker.Action.ERROR) return failed();
                if (event.action === picker.Action.CANCEL) setBusy(false);
                if (event.action !== picker.Action.PICKED) return;
                setBusy(false);
                if (event.docs?.length === 1 && event.docs[0].id === workbookId) {
                  setSelected(true);
                  setMessage("Budgeting workbook selected.");
                } else {
                  setMessage("Select the budgeting workbook configured for Beans Counter.");
                }
              })
              .build()
              .setVisible(true);
          } catch {
            failed();
          }
        },
      });
      client.requestAccessToken({ prompt: "select_account" });
    } catch {
      failed();
    }
  }

  return (
    <div className="grid gap-2 justify-items-start">
      <Script src="https://apis.google.com/js/api.js" onReady={() => {
        (window as GoogleWindow).gapi?.load("picker", { callback: () => setPickerReady(true), onerror: failed });
      }} onError={failed} />
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setOauthReady(true)} onError={failed} />
      {selected ? (
        <form action={connectWorkbookEditing}>
          <button className="account-action" type="submit">Enable workbook editing</button>
        </form>
      ) : (
        <button className="account-action" type="button" onClick={chooseWorkbook} disabled={!pickerReady || !oauthReady || busy}>
          {busy ? "Opening Google Picker…" : "Select budgeting workbook"}
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
