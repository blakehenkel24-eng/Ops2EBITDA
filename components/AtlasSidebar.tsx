"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { BridgeMark, X, Maximize2 } from "@/components/icons";
import { AtlasChat } from "./AtlasChat";
import { PRODUCT_CHAT_PATH, PRODUCT_NAME, PRODUCT_PATH } from "@/lib/product";

export function AtlasSidebar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // The product pages have their own full UI
  if (pathname.startsWith(PRODUCT_PATH)) return null;

  return (
    <>
      {/* Launcher: a quiet text control with the bridge mark, not a floating AI bubble */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-50 inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-paper px-3.5 text-[0.875rem] text-ink transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transition-none"
        >
          <BridgeMark size={15} className="text-accent" aria-hidden="true" />
          Ask {PRODUCT_NAME}
        </button>
      )}

      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-ink/20"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Slide-out panel */}
      <div
        className={`fixed top-0 right-0 z-50 h-full w-full max-w-md bg-paper-2 text-ink border-l border-line transition-transform duration-200 motion-reduce:transition-none ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        aria-hidden={!open}
        inert={!open}
      >
        {/* Panel header */}
        <div className="flex items-center justify-between px-4 h-12 border-b border-rule">
          <span className="font-mono-label text-ink border-l-2 border-accent pl-2">{PRODUCT_NAME}</span>
          <div className="flex items-center gap-2">
            <Link
              href={PRODUCT_CHAT_PATH}
              className="text-stone hover:text-ink transition-colors p-1"
              title="Expand to full page"
            >
              <Maximize2 size={14} strokeWidth={1.5} />
            </Link>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-stone hover:text-ink transition-colors p-1"
              aria-label={`Close ${PRODUCT_NAME}`}
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Chat (only render when open to save resources) */}
        {open && (
          <div className="h-[calc(100%-3rem)]">
            <AtlasChat />
          </div>
        )}
      </div>
    </>
  );
}
