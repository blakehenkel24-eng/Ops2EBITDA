"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MoreHorizontal, Pencil, Pin, Search, Trash2 } from "@/components/icons";
import {
  filterHistory,
  groupHistory,
  modeLabel,
  relativeTime,
  statusLabel,
  type HistoryItem,
} from "@/lib/atlas/history";

export type { HistoryItem } from "@/lib/atlas/history";

/**
 * Wall clock that ticks once a minute. Returns 0 on the server and during
 * hydration so relative times never mismatch; callers hide time while it is 0.
 */
export function useNow(intervalMs = 60_000): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const id = window.setInterval(onChange, intervalMs);
      return () => window.clearInterval(id);
    },
    [intervalMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / intervalMs) * intervalMs,
    () => 0,
  );
}

export interface HistoryListProps {
  items: HistoryItem[];
  activeId?: string;
  onOpen: (item: HistoryItem) => void;
  onRename?: (item: HistoryItem, title: string) => void;
  onDelete?: (item: HistoryItem) => void;
  onTogglePin?: (item: HistoryItem) => void;
}

export function HistoryStatusDot({ status }: { status: HistoryItem["status"] }) {
  if (!status) return null;
  return <span className={`history-dot is-${status}`} aria-hidden="true" />;
}

/** Mode tag, status dot and time, shared by the drawer rows and the Continue row. */
export function HistoryMeta({ item, now }: { item: HistoryItem; now: number }) {
  const live = item.status === "running" || item.status === "queued";
  const showStatusText = live || item.status === "failed" || item.status === "canceled";
  return (
    <span className="history-meta">
      <HistoryStatusDot status={item.status} />
      {item.status && !showStatusText && <span className="sr-only">{statusLabel(item.status)}. </span>}
      <span className="history-meta__tag">{modeLabel(item)}</span>
      {showStatusText && <span>{statusLabel(item.status)}</span>}
      {now > 0 && <span>{relativeTime(item.updatedAt, now)}</span>}
      {item.runCount && item.runCount > 1 ? <span>{item.runCount} runs</span> : null}
    </span>
  );
}

export function HistoryList({ items, activeId, onOpen, onRename, onDelete, onTogglePin }: HistoryListProps) {
  const now = useNow();
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => filterHistory(items, query), [items, query]);
  // `now` is 0 until mounted; skip grouping then so server and client markup agree.
  const groups = useMemo(() => (now ? groupHistory(visible, now) : []), [visible, now]);
  const hasMenu = Boolean(onRename || onDelete || onTogglePin);

  const focusRow = useCallback((id: string) => {
    window.requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>(`[data-history-open="${CSS.escape(id)}"]`)?.focus();
    });
  }, []);

  // Close the menu on any outside press.
  useEffect(() => {
    if (!menuId) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-history-menu], [data-history-menu-trigger]")) {
        setMenuId(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuId]);

  const onListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const openId = target.getAttribute("data-history-open");
    if (!openId) return;
    const buttons = Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-history-open]") ?? []);
    const index = buttons.indexOf(target);
    const move = (next: number) => {
      e.preventDefault();
      buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus();
    };
    const item = items.find((i) => i.id === openId);
    if (e.key === "ArrowDown") move(index + 1);
    else if (e.key === "ArrowUp") {
      if (index === 0) {
        e.preventDefault();
        rootRef.current?.querySelector<HTMLElement>("[data-history-search]")?.focus();
      } else move(index - 1);
    } else if (e.key === "Home") move(0);
    else if (e.key === "End") move(buttons.length - 1);
    else if (e.key === "F2" && item && onRename) {
      e.preventDefault();
      setEditingId(item.id);
    } else if ((e.key === "Delete" || e.key === "Backspace") && item && onDelete) {
      e.preventDefault();
      setConfirmId(item.id);
    } else if (e.key === "ContextMenu" && item && hasMenu) {
      e.preventDefault();
      setMenuId(item.id);
    }
  };

  if (items.length === 0) {
    return (
      <div className="history-list history-list--empty">
        <p className="history-empty">Nothing here yet. Reports and chats you run will collect in this list.</p>
      </div>
    );
  }

  return (
    <div className="history-list" ref={rootRef} onKeyDown={onListKeyDown}>
      <div className="history-search">
        <Search size={14} strokeWidth={1.6} aria-hidden="true" />
        <input
          data-history-search
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.preventDefault();
              setQuery("");
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              rootRef.current?.querySelector<HTMLElement>("[data-history-open]")?.focus();
            }
          }}
          placeholder="Search reports and chats"
          aria-label="Search reports and chats"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {query ? `${visible.length} ${visible.length === 1 ? "result" : "results"}` : ""}
      </p>

      {visible.length === 0 ? (
        <p className="history-empty">
          Nothing matches &ldquo;{query.trim()}&rdquo;. Try a company or sector name.
        </p>
      ) : (
        <div className="history-groups">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`history-group-${group.id}`} className="history-group">
              <h3 id={`history-group-${group.id}`} className="history-group__label">
                {group.label}
              </h3>
              <ul>
                {group.items.map((item) => (
                  <HistoryRow
                    key={item.id}
                    item={item}
                    now={now}
                    active={item.id === activeId}
                    editing={editingId === item.id}
                    confirming={confirmId === item.id}
                    menuOpen={menuId === item.id}
                    onOpen={onOpen}
                    onRename={onRename}
                    onDelete={onDelete}
                    onTogglePin={onTogglePin}
                    setEditingId={setEditingId}
                    setConfirmId={setConfirmId}
                    setMenuId={setMenuId}
                    focusRow={focusRow}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

interface HistoryRowProps extends Pick<HistoryListProps, "onOpen" | "onRename" | "onDelete" | "onTogglePin"> {
  item: HistoryItem;
  now: number;
  active: boolean;
  editing: boolean;
  confirming: boolean;
  menuOpen: boolean;
  setEditingId: (id: string | null) => void;
  setConfirmId: (id: string | null) => void;
  setMenuId: (id: string | null) => void;
  focusRow: (id: string) => void;
}

function HistoryRow({
  item,
  now,
  active,
  editing,
  confirming,
  menuOpen,
  onOpen,
  onRename,
  onDelete,
  onTogglePin,
  setEditingId,
  setConfirmId,
  setMenuId,
  focusRow,
}: HistoryRowProps) {
  const hasMenu = Boolean(onRename || onDelete || onTogglePin);
  const settled = useRef(false);

  const finishRename = (value: string | null) => {
    if (settled.current) return;
    settled.current = true;
    const next = value?.trim();
    setEditingId(null);
    if (next && next !== item.title) onRename?.(item, next);
    focusRow(item.id);
  };

  if (editing) {
    return (
      <li className="history-item is-editing">
        <input
          className="history-rename"
          defaultValue={item.title}
          aria-label="Rename"
          maxLength={120}
          autoFocus
          onFocus={(e) => {
            settled.current = false;
            e.currentTarget.select();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") finishRename(e.currentTarget.value);
            else if (e.key === "Escape") finishRename(null);
          }}
          onBlur={(e) => finishRename(e.currentTarget.value)}
        />
      </li>
    );
  }

  if (confirming) {
    return (
      <li
        className="history-item is-confirming"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            setConfirmId(null);
            focusRow(item.id);
          }
        }}
      >
        <p className="history-confirm__text">
          Delete <strong>{item.title}</strong>? This cannot be undone.
        </p>
        <div className="history-confirm__actions">
          <button
            type="button"
            className="history-btn history-btn--danger"
            onClick={() => {
              setConfirmId(null);
              onDelete?.(item);
            }}
          >
            Delete
          </button>
          <button
            type="button"
            className="history-btn"
            autoFocus
            onClick={() => {
              setConfirmId(null);
              focusRow(item.id);
            }}
          >
            Keep
          </button>
        </div>
      </li>
    );
  }

  const closeMenu = (refocusTrigger: boolean) => {
    setMenuId(null);
    if (refocusTrigger) {
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-history-menu-trigger="${CSS.escape(item.id)}"]`)?.focus();
      });
    }
  };

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = entries.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      entries[(i + 1) % entries.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      entries[(i - 1 + entries.length) % entries.length]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    } else if (e.key === "Tab") {
      closeMenu(false);
    }
  };

  return (
    <li className={`history-item${active ? " is-active" : ""}${menuOpen ? " is-menu-open" : ""}`}>
      <button
        type="button"
        className="history-item__main"
        data-history-open={item.id}
        aria-current={active ? "true" : undefined}
        onClick={() => onOpen(item)}
      >
        <span className="history-item__title">{item.title || "Untitled"}</span>
        <HistoryMeta item={item} now={now} />
      </button>
      {hasMenu && (
        <>
          <button
            type="button"
            className="history-item__more"
            data-history-menu-trigger={item.id}
            aria-label={`Actions for ${item.title || "Untitled"}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuId(menuOpen ? null : item.id)}
          >
            <MoreHorizontal size={16} strokeWidth={1.6} />
          </button>
          {menuOpen && (
            <div className="history-menu" role="menu" data-history-menu onKeyDown={onMenuKeyDown}>
              {onRename && (
                <button
                  type="button"
                  role="menuitem"
                  autoFocus
                  onClick={() => {
                    closeMenu(false);
                    setEditingId(item.id);
                  }}
                >
                  <Pencil size={14} strokeWidth={1.6} /> Rename
                </button>
              )}
              {onTogglePin && (
                <button
                  type="button"
                  role="menuitem"
                  autoFocus={!onRename}
                  onClick={() => {
                    closeMenu(true);
                    onTogglePin(item);
                  }}
                >
                  <Pin size={14} strokeWidth={1.6} /> {item.pinned ? "Unpin" : "Pin"}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  role="menuitem"
                  autoFocus={!onRename && !onTogglePin}
                  onClick={() => {
                    closeMenu(false);
                    setConfirmId(item.id);
                  }}
                >
                  <Trash2 size={14} strokeWidth={1.6} /> Delete
                </button>
              )}
            </div>
          )}
        </>
      )}
    </li>
  );
}
