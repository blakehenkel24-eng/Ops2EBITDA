"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FileDown, History, MessageSquarePlus, Pencil, ResearchMark } from "@/components/icons";
import { Ops2EBITDALogo } from "./Ops2EBITDALogo";
import { PRODUCT_NAME, PRODUCT_PATH } from "@/lib/product";

export interface ChatHeaderProps {
  title: string;
  /** Rename the current thread; omitted while there is nothing to rename. */
  onRename?: (title: string) => void;
  historyOpen: boolean;
  onOpenHistory: () => void;
  onNewChat: () => void;
  newChatDisabled?: boolean;
  onExport?: (format: "pdf" | "docx") => void;
  exporting?: "pdf" | "docx" | null;
  onOpenDeal: () => void;
  dealOpen: boolean;
}

/** The one bar on the Bridge page: wordmark, the thread title (editable), and thread actions. */
export function ChatHeader({
  title,
  onRename,
  historyOpen,
  onOpenHistory,
  onNewChat,
  newChatDisabled,
  onExport,
  exporting,
  onOpenDeal,
  dealOpen,
}: ChatHeaderProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [exportOpen, setExportOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    if (!exportOpen) return;
    const close = (e: MouseEvent) => {
      if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [exportOpen]);

  const startEditing = () => {
    setDraft(title);
    setEditing(true);
  };

  const commit = () => {
    const next = draft.replace(/\s+/g, " ").trim();
    setEditing(false);
    if (next && next !== title) onRename?.(next.slice(0, 80));
  };

  return (
    <header className="chat-header">
      <div className="chat-header__start">
        {!historyOpen && (
          <button type="button" onClick={onOpenHistory} className="chat-icon-button" aria-label="Open history" aria-expanded={false}>
            <History size={17} strokeWidth={1.7} />
          </button>
        )}
        <Link href="/" className="chat-header__wordmark" aria-label="Ops2EBITDA home">
          <Ops2EBITDALogo />
        </Link>
        <Link href={PRODUCT_PATH} className="chat-header__product">
          {PRODUCT_NAME}
        </Link>
      </div>

      <div className="chat-header__title">
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
            maxLength={80}
            aria-label="Thread title"
            className="chat-header__title-input"
          />
        ) : onRename ? (
          <button type="button" onClick={startEditing} className="chat-header__title-button" title="Rename this thread">
            <span>{title}</span>
            <Pencil size={12} strokeWidth={1.7} aria-hidden="true" />
          </button>
        ) : (
          <span className="chat-header__title-text">{title}</span>
        )}
      </div>

      <div className="chat-header__end">
        {onExport && (
          <div className="chat-export" ref={exportRef}>
            <button
              type="button"
              className="chat-icon-button"
              onClick={() => setExportOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              aria-label="Export the latest answer"
              disabled={Boolean(exporting)}
            >
              <FileDown size={16} strokeWidth={1.7} />
            </button>
            {exportOpen && (
              <div className="chat-menu" role="menu">
                {(["pdf", "docx"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportOpen(false);
                      onExport(format);
                    }}
                  >
                    {format === "pdf" ? "Export PDF" : "Export Word"}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onOpenDeal}
          className="chat-icon-button"
          aria-label="Open the deal workspace"
          aria-expanded={dealOpen}
        >
          <ResearchMark size={16} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={onNewChat}
          disabled={newChatDisabled}
          className="chat-icon-button"
          aria-label="New chat"
          title="New chat (⌘K twice)"
        >
          <MessageSquarePlus size={17} strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
