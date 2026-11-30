"use client";

import { useCallback, useSyncExternalStore } from "react";
import { X } from "@/components/icons";
import { PRODUCT_NAME } from "@/lib/product";

export const FIRST_RUN_KEY = "bridgeiq-firstrun-dismissed";
const EVENT = "bridgeiq-firstrun-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(FIRST_RUN_KEY) === "1";
  } catch {
    return true; // storage blocked: do not nag on every visit
  }
}

/** Three short orientation cards, shown until dismissed once. */
export function FirstRunCards() {
  // Server and hydration read "dismissed" so nothing flashes in for returning users.
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);
  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(FIRST_RUN_KEY, "1");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  if (dismissed) return null;

  return (
    <section className="firstrun" aria-labelledby="firstrun-title">
      <div className="firstrun__head">
        <h2 id="firstrun-title">How {PRODUCT_NAME} works</h2>
        <button type="button" className="firstrun__dismiss" onClick={dismiss} aria-label="Dismiss orientation">
          <span>Got it</span>
          <X size={13} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      <ul className="firstrun__cards">
        <li className="firstrun__card">
          <AskPreview />
          <h3>Ask</h3>
          <p>A sourced answer in seconds, for a quick read or a pointed follow-up.</p>
        </li>
        <li className="firstrun__card">
          <MarketPreview />
          <h3>Market report</h3>
          <p>Size, growth, consolidation and sponsor activity in about four minutes.</p>
        </li>
        <li className="firstrun__card">
          <CompanyPreview />
          <h3>Company report</h3>
          <p>A memo on one target: positioning, financials, risks and diligence questions.</p>
        </li>
      </ul>
    </section>
  );
}

/* Static, drawn-in-markup previews. Decorative, so hidden from assistive tech. */

function AskPreview() {
  return (
    <div className="firstrun__preview" aria-hidden="true">
      <span className="fr-line fr-w90" />
      <span className="fr-line fr-w75" />
      <span className="fr-line fr-w60" />
      <span className="fr-cites">
        <i>1</i>
        <i>2</i>
        <i>3</i>
      </span>
    </div>
  );
}

function MarketPreview() {
  return (
    <div className="firstrun__preview" aria-hidden="true">
      <span className="fr-kpis">
        {["$8.2B", "6.1%", "34%", "12"].map((v) => (
          <span key={v} className="fr-kpi">
            <b>{v}</b>
            <i />
          </span>
        ))}
      </span>
      <span className="fr-bars">
        {[38, 52, 46, 64, 78].map((h, i) => (
          <i key={i} style={{ height: `${h}%` }} />
        ))}
      </span>
    </div>
  );
}

function CompanyPreview() {
  return (
    <div className="firstrun__preview" aria-hidden="true">
      <span className="fr-outline">
        {["Executive read", "Sponsor fit", "Risks", "Diligence agenda"].map((t, i) => (
          <span key={t}>
            <b>{i + 1}</b>
            {t}
          </span>
        ))}
      </span>
    </div>
  );
}
