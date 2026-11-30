"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ArrowUp, X } from "@/components/icons";
import { ATLAS_COMMANDS } from "@/lib/atlas/prompts";
import { PRODUCT_NAME } from "@/lib/product";

export type ComposerMode = "ask" | "market" | "company";

const MODES: { id: ComposerMode; label: string; short: string }[] = [
  { id: "ask", label: "Ask", short: "Ask" },
  { id: "market", label: "Market report", short: "Market" },
  { id: "company", label: "Company report", short: "Company" },
];

export interface ChatComposerProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  mode: ComposerMode;
  onModeChange: (mode: ComposerMode) => void;
  onSubmit: () => void;
  onStop: () => void;
  /** A slash command picked from the menu (name without the slash). */
  onSlashCommand: (name: string) => void;
  /** A chat answer is streaming: the send button becomes Stop. */
  streaming: boolean;
  /** Sending is blocked (e.g. a report is running and the composer is in Ask mode). */
  blocked?: boolean;
  placeholder: string;
  hint?: string;
  dealName?: string | null;
  onOpenDeal?: () => void;
  onClearDeal?: () => void;
  /** Desk home (empty state) gets a taller box. */
  variant?: "desk" | "dock";
}

/**
 * The composer: one input, a mode switch (Ask · Market report · Company report), the active deal,
 * and send or stop. Slash commands still work and open a described menu.
 */
export function ChatComposer({
  textareaRef,
  value,
  onChange,
  mode,
  onModeChange,
  onSubmit,
  onStop,
  onSlashCommand,
  streaming,
  blocked = false,
  placeholder,
  hint,
  dealName,
  onOpenDeal,
  onClearDeal,
  variant = "dock",
}: ChatComposerProps) {
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const modeRefs = useRef<Record<ComposerMode, HTMLButtonElement | null>>({ ask: null, market: null, company: null });

  const slashFilter = value.startsWith("/") && !value.includes(" ") ? value.slice(1).toLowerCase() : null;
  const commands = useMemo(
    () => (slashFilter === null ? [] : ATLAS_COMMANDS.filter((cmd) => cmd.name.startsWith(slashFilter))),
    [slashFilter]
  );
  const showSlashMenu = commands.length > 0 && !slashDismissed;
  const canSend = !blocked && value.trim().length > 0;

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`;
  }, [value, textareaRef]);

  useEffect(() => {
    if (!showSlashMenu) return;
    menuRef.current?.children[slashIndex]?.scrollIntoView({ block: "nearest" });
  }, [slashIndex, showSlashMenu]);

  const change = (next: string) => {
    onChange(next);
    setSlashDismissed(false);
    setSlashIndex(0);
  };

  const pick = (name: string) => {
    setSlashDismissed(false);
    onSlashCommand(name);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => Math.min(i + 1, commands.length - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const name = commands[Math.min(slashIndex, commands.length - 1)].name;
        if (e.key === "Tab") change(`/${name}`);
        else pick(name);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }
    if (e.key === "Escape" && streaming) {
      e.preventDefault();
      onStop();
      return;
    }
    // Enter sends, Shift+Enter breaks the line, ⌘/Ctrl+Enter always sends.
    if (e.key === "Enter" && (!e.shiftKey || e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (canSend && !streaming) onSubmit();
    }
  };

  const onModeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = MODES.findIndex((m) => m.id === mode);
    let next = i;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % MODES.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + MODES.length) % MODES.length;
    else return;
    e.preventDefault();
    onModeChange(MODES[next].id);
    modeRefs.current[MODES[next].id]?.focus();
  };

  const sendLabel = mode === "market" ? "Start market report" : mode === "company" ? "Start company report" : "Send message";

  return (
    <div className={`chat-composer is-${variant} ${value ? "is-filled" : ""}`}>
      {showSlashMenu && (
        <div className="chat-slash" role="listbox" aria-label="Commands">
          <p className="chat-slash__head">Commands</p>
          <div ref={menuRef} className="chat-slash__list">
            {commands.map((cmd, i) => (
              <button
                key={cmd.name}
                type="button"
                role="option"
                aria-selected={i === slashIndex}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(cmd.name)}
                className="chat-slash__item"
              >
                <span className="chat-slash__name">/{cmd.name}</span>
                <span className="chat-slash__desc">{cmd.prompt}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="chat-composer__box">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => change(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={`Message ${PRODUCT_NAME}`}
          aria-keyshortcuts="Meta+K"
          rows={1}
          className="chat-composer__input"
        />
        <div className="chat-composer__footer">
          <div className="chat-modes" role="radiogroup" aria-label="What to run" onKeyDown={onModeKey}>
            {MODES.map((m) => (
              <button
                key={m.id}
                ref={(el) => {
                  modeRefs.current[m.id] = el;
                }}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                tabIndex={mode === m.id ? 0 : -1}
                onClick={() => onModeChange(m.id)}
                className="chat-modes__option"
              >
                <span className="chat-modes__long">{m.label}</span>
                <span className="chat-modes__short" aria-hidden="true">
                  {m.short}
                </span>
              </button>
            ))}
          </div>

          {dealName && (
            <span className="chat-deal-chip">
              <button type="button" onClick={onOpenDeal} className="chat-deal-chip__name" title="Open the deal workspace">
                <span className="chat-deal-chip__dot" aria-hidden="true" />
                <span className="chat-deal-chip__label">{dealName}</span>
              </button>
              {onClearDeal && (
                <button type="button" onClick={onClearDeal} className="chat-deal-chip__clear" aria-label={`Stop using ${dealName} as context`}>
                  <X size={12} strokeWidth={1.8} />
                </button>
              )}
            </span>
          )}

          {streaming ? (
            <button type="button" onClick={onStop} className="chat-send is-stop" aria-label="Stop generating" title="Stop (Esc)">
              <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12">
                <rect x="1" y="1" width="10" height="10" rx="2" fill="currentColor" />
              </svg>
            </button>
          ) : (
            <button type="button" onClick={onSubmit} disabled={!canSend} className="chat-send" aria-label={sendLabel} title={`${sendLabel} (Enter)`}>
              <ArrowUp size={17} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>
      {hint && <p className="chat-composer__hint">{hint}</p>}
    </div>
  );
}
