"use client";

import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { TextStreamChatTransport, isTextUIPart, type UIMessagePart, type UIDataTypes, type UITools } from "ai";
import { Fragment, useRef, useEffect, useState, useCallback, useMemo } from "react";
import type { UIMessage } from "@ai-sdk/react";
import {
  AtlasChatMessage,
  type AnswerAction,
  type AnswerFeedback,
  type AnswerMeta,
  type ReportMeta,
} from "./AtlasChatMessage";
import { AtlasResearchProgress, AtlasRunProgress } from "./AtlasResearchProgress";
import { AtlasWelcome } from "./AtlasWelcome";
import { HistoryList, useNow } from "./HistoryList";
import { ChatComposer, type ComposerMode } from "./ChatComposer";
import { ChatHeader } from "./ChatHeader";
import { DealWorkspacePanel } from "./DealWorkspacePanel";
import { ATLAS_COMMANDS } from "@/lib/atlas/prompts";
import { downloadAtlasExport, getExportCommandFormat, getLastAssistantExportTarget } from "@/lib/atlas/export-client";
import { MessageSquarePlus, PanelLeftClose, ResearchMark, RotateCcw } from "@/components/icons";
import type { ResearchSource } from "@/lib/atlas/types";
import { PRODUCT_CHAT_PATH, PRODUCT_NAME, PRODUCT_PATH } from "@/lib/product";
import {
  isRunId,
  isTerminal,
  stageTimeline,
  type ReportMode,
  type ResearchRun,
} from "@/lib/atlas/research-run";
import { cancelRun, forgetLocalRun, startRun, useResearchRun, useResearchRunList } from "@/lib/atlas/research-run-client";
import { parseChatStream, stripChatProtocol } from "@/lib/atlas/text-stream";
import { relativeTime, type HistoryItem } from "@/lib/atlas/history";
import {
  buildHistoryItems,
  cleanHistoryText,
  deriveThreadTitle,
  patchOverride,
  readOverrides,
  syncRunParam,
  readSessions,
  upsertSession,
  writeOverrides,
  writeSessions,
  type ChatSession,
  type HistoryOverrides,
} from "@/lib/atlas/chat-sessions";

type Parts = UIMessagePart<UIDataTypes, UITools>[];
type Session = ChatSession<UIMessage>;
interface MessageMetadata {
  sources?: ResearchSource[];
  meta?: AnswerMeta;
  reportMeta?: ReportMeta;
}

const REPORT_PREFIX = /^\[mode:(market|company)]\s*/;
// Embedded chat has no URL of its own, so it remembers the report it is following here.
const ACTIVE_RUN_STORAGE_KEY = "bridgeiq-active-run";
const NEW_THREAD_TITLE = "New chat";

function rawText(parts: Parts): string {
  return parts
    .filter(isTextUIPart)
    .map((p) => p.text)
    .join("");
}

/** What the reader sees: no protocol lines, no report prefix. */
function getMessageText(parts: Parts): string {
  return stripChatProtocol(rawText(parts)).replace(REPORT_PREFIX, "");
}

function metadataOf(message: UIMessage): MessageMetadata {
  return (message.metadata as MessageMetadata | undefined) ?? {};
}

function createSessionId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `atlas-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Cited sources travel without page text; the message renderer only needs the citation fields. */
function toMessageSources(run: ResearchRun): ResearchSource[] {
  return run.sources.map((s) => ({ ...s, snippet: "", query: "" }));
}

function reportMetaOf(run: ResearchRun): ReportMeta {
  return {
    subject: run.subject,
    mode: run.mode,
    createdAt: run.createdAt,
    durationMs: Math.max(0, run.updatedAt - run.createdAt),
    sourceCount: run.sources.length || run.counts.sources,
    factCount: run.counts.facts,
    gapsFilled: run.counts.gapsFilled,
  };
}

/** The finished report as a chat thread, so exports, commands and follow-ups work on it. */
function runToMessages(run: ResearchRun): UIMessage[] {
  return [
    { id: `${run.id}-q`, role: "user", parts: [{ type: "text", text: `[mode:${run.mode}] ${run.subject}` }] },
    {
      id: `${run.id}-memo`,
      role: "assistant",
      parts: [{ type: "text", text: run.memo ?? "" }],
      metadata: { sources: toMessageSources(run), reportMeta: reportMetaOf(run) } satisfies MessageMetadata,
    },
  ];
}

function readRunParam(): string | null {
  const id = new URLSearchParams(window.location.search).get("run");
  return isRunId(id) ? id : null;
}

function previewOf(messages: UIMessage[]) {
  const last = [...messages].reverse().find((m) => m.role !== "system");
  const text = last ? cleanHistoryText(getMessageText(last.parts)) : "";
  return text.length > 74 ? `${text.slice(0, 74).trim()}…` : text;
}

/** ◔ ◑ ◕ ● for the tab title while a report runs. */
function progressGlyph(fraction: number) {
  if (fraction >= 0.75) return "◕";
  if (fraction >= 0.5) return "◑";
  if (fraction >= 0.25) return "◔";
  return "○";
}

type NotifyState = "default" | "granted" | "denied" | "unsupported";
function readNotifyState(): NotifyState {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

const STATUS_CONTEXT = "Checking the operating library…";
const STATUS_CONTEXT_DEAL = "Reading the deal room and operating library…";

function friendlyError(error: Error | undefined) {
  const message = error?.message ?? "";
  if (/fetch|network|failed to/i.test(message)) return "Could not reach Bridge. Check your connection and retry.";
  return "The answer did not come through. Retry, or rephrase the question.";
}

export function AtlasChat({ fullPage = false }: { fullPage?: boolean }) {
  const [input, setInput] = useState("");
  const [composerMode, setComposerMode] = useState<ComposerMode>("ask");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeDealId, setActiveDealId] = useState<string | null>(null);
  const [dealNames, setDealNames] = useState<Record<string, string>>({});
  const [dealPanelOpen, setDealPanelOpen] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [overrides, setOverrides] = useState<HistoryOverrides>({});
  const [activeSessionId, setActiveSessionId] = useState(createSessionId);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [runListKey, setRunListKey] = useState(0);
  const [adoptedRunId, setAdoptedRunId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | null>(null);
  const [notifyState, setNotifyState] = useState<NotifyState>(readNotifyState);
  /** A report that finished while the reader was away: "Ready · finished 6 min ago". */
  const [readyNote, setReadyNote] = useState<{ runId: string; finishedAt: number } | null>(null);
  /** A report that just finished in this tab: the tab title says so until the reader looks. */
  const [readyFlash, setReadyFlash] = useState<string | null>(null);

  const historyLoadedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sendStartedRef = useRef<number | null>(null);
  const activeSessionIdRef = useRef(activeSessionId);
  const watchedLiveRef = useRef<Set<string>>(new Set());
  const titlingRef = useRef<Set<string>>(new Set());
  const baseTitleRef = useRef<string | null>(null);
  const now = useNow();

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  // One transport for the life of the component; the deal travels with each request.
  const transport = useMemo(() => new TextStreamChatTransport({ api: "/api/atlas/chat", body: { mode: "chat" } }), []);
  const requestBody = useMemo(() => ({ mode: "chat", dealId: activeDealId }), [activeDealId]);

  const finishRef = useRef<(message: UIMessage, isAbort: boolean) => void>(() => {});
  const { messages, sendMessage, regenerate, stop, status, error, clearError, setMessages } = useChat({
    transport,
    onFinish: ({ message, isAbort }) => finishRef.current(message, isAbort),
  });

  const isLoading = status === "submitted" || status === "streaming";
  const hasMessages = messages.length > 0;

  // ── Titles (J7): from the question at once, then one tiny call names it in analyst language ──
  const requestTitle = useCallback((sessionId: string, question: string, answer: string) => {
    if (titlingRef.current.has(sessionId)) return;
    titlingRef.current.add(sessionId);
    void fetch("/api/atlas/chat/title", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, answer: answer.slice(0, 600) }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ title?: string }>) : null))
      .then((data) => {
        if (!data?.title) return;
        setSessions((current) => {
          const existing = current.find((s) => s.id === sessionId);
          if (!existing || existing.titled) return current;
          const next = current.map((s) => (s.id === sessionId ? { ...s, title: data.title!, titled: true } : s));
          writeSessions(next);
          return next;
        });
      })
      .catch(() => {
        // The derived title stays; titling is cosmetic.
      });
  }, []);

  // Runs after each chat reply: attach the meta line data, drop empty stopped replies, title the thread.
  useEffect(() => {
    finishRef.current = (message, isAbort) => {
      if (message.role !== "assistant") return;
      const parsed = parseChatStream(rawText(message.parts));
      const started = sendStartedRef.current;
      sendStartedRef.current = null;
      if (isAbort && !parsed.text.trim()) {
        setMessages((current) => current.filter((m) => m.id !== message.id));
        return;
      }
      const meta: AnswerMeta = {
        durationMs: started ? Date.now() - started : undefined,
        usedLibrary: parsed.status?.library ?? undefined,
        createdAt: Date.now(),
      };
      setMessages((current) => {
        const next = current.map((m) =>
          m.id === message.id ? { ...m, metadata: { ...metadataOf(m), meta } satisfies MessageMetadata } : m
        );
        const users = next.filter((m) => m.role === "user");
        const firstUser = users[0];
        if (fullPage && users.length === 1 && firstUser && !REPORT_PREFIX.test(rawText(firstUser.parts)) && parsed.text.trim() && !parsed.error) {
          requestTitle(activeSessionIdRef.current, getMessageText(firstUser.parts), parsed.text);
        }
        return next;
      });
    };
  }, [fullPage, requestTitle, setMessages]);

  useEffect(() => {
    if (!fullPage) return;
    const query = window.matchMedia("(min-width: 900px)");
    const sync = () => setHistoryOpen(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [fullPage]);

  useEffect(() => {
    if (!fullPage) return;
    const timeoutId = window.setTimeout(() => {
      setSessions(readSessions<UIMessage>());
      setOverrides(readOverrides());
      historyLoadedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [fullPage]);

  // Save the thread whenever it settles (not on every streamed token).
  useEffect(() => {
    if (!fullPage || !historyLoadedRef.current || messages.length === 0 || status === "streaming") return;
    const firstUser = messages.find((m) => m.role === "user");
    const reportMode = firstUser ? rawText(firstUser.parts).match(REPORT_PREFIX)?.[1] : undefined;
    const last = messages[messages.length - 1];
    setSessions((current) => {
      const existing = current.find((s) => s.id === activeSessionId);
      const prevLast = existing?.messages[existing.messages.length - 1];
      const changed =
        !existing ||
        existing.messages.length !== messages.length ||
        prevLast?.id !== last.id ||
        rawText(prevLast.parts).length !== rawText(last.parts).length;
      const session: Session = {
        id: activeSessionId,
        title: existing?.titled ? existing.title : firstUser ? deriveThreadTitle(rawText(firstUser.parts)) : NEW_THREAD_TITLE,
        titled: existing?.titled,
        preview: previewOf(messages),
        updatedAt: changed ? Date.now() : existing.updatedAt,
        messages,
        ...(reportMode ? { report: { mode: reportMode as ReportMode } } : {}),
      };
      const next = upsertSession(current, session);
      writeSessions(next);
      return next;
    });
  }, [activeSessionId, fullPage, messages, status]);

  // ── Report runs: durable, followed by id (URL in full page, localStorage when embedded) ──
  const { run: followedRun, connection, markCanceled } = useResearchRun(activeRunId);
  const run = followedRun && followedRun.id === activeRunId ? followedRun : null;
  const runRunning = run ? !isTerminal(run.status) : Boolean(activeRunId);
  const runs = useResearchRunList(fullPage && (historyOpen || !hasMessages), runListKey);

  const showRun = useCallback(
    (id: string | null) => {
      setActiveRunId(id);
      setRunError(null);
      setCanceling(false);
      setAdoptedRunId(null);
      try {
        if (fullPage) {
          syncRunParam(id);
          // Per-tab copy: if the page remounts before the router has the new URL, the run is not lost.
          if (id) window.sessionStorage.setItem(ACTIVE_RUN_STORAGE_KEY, id);
          else window.sessionStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
        } else if (id) {
          window.localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, id);
        } else {
          window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
        }
      } catch {
        // URL or storage unavailable: the run still shows in this tab.
      }
    },
    [fullPage]
  );

  // Reconnect to the report named in the URL (or, embedded, the one this browser was following).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let id: string | null = null;
      try {
        id = fullPage
          ? readRunParam() ?? window.sessionStorage.getItem(ACTIVE_RUN_STORAGE_KEY)
          : window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
      } catch {
        id = null;
      }
      if (!isRunId(id)) return;
      setActiveRunId(id);
      if (fullPage) syncRunParam(id);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fullPage]);

  // Remember which runs this tab watched while they ran: only those earn "Report ready" and a notification.
  useEffect(() => {
    if (run && !isTerminal(run.status)) watchedLiveRef.current.add(run.id);
  }, [run]);

  // A finished report becomes an ordinary thread (keeping any follow-ups already saved for it).
  useEffect(() => {
    if (!run || run.status !== "done" || !run.memo || adoptedRunId === run.id) return;
    const finished = run;
    const timer = window.setTimeout(() => {
      setAdoptedRunId(finished.id);
      if (!fullPage) {
        try {
          window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
      const watched = watchedLiveRef.current.has(finished.id);
      const away = typeof document !== "undefined" && document.hidden;
      if (watched) {
        setReadyFlash(finished.id);
        if (away && readNotifyState() === "granted") {
          try {
            const note = new Notification("Report ready", { body: finished.subject, tag: finished.id });
            note.onclick = () => {
              window.focus();
              note.close();
            };
          } catch {
            // Some browsers only allow notifications from a service worker; the tab title still says it.
          }
        }
      }
      setReadyNote(!watched || away ? { runId: finished.id, finishedAt: finished.updatedAt } : null);
      const saved = readSessions<UIMessage>().find((session) => session.id === finished.id);
      setActiveSessionId(finished.id);
      setMessages(
        saved?.messages.length
          ? saved.messages.map((m) =>
              m.id === `${finished.id}-memo` && !metadataOf(m).reportMeta
                ? { ...m, metadata: { ...metadataOf(m), reportMeta: reportMetaOf(finished) } }
                : m
            )
          : runToMessages(finished)
      );
      setRunListKey((k) => k + 1);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [adoptedRunId, fullPage, run, setMessages]);

  const runInView = Boolean(activeRunId) && adoptedRunId !== activeRunId;

  // ── Tab title (P0 #8): "◔ 3/9 · Bridge" while a report runs, then "Report ready" ──
  useEffect(() => {
    if (!fullPage) return;
    if (baseTitleRef.current === null) baseTitleRef.current = document.title;
    const base = baseTitleRef.current;
    if (runInView && run && !isTerminal(run.status)) {
      const steps = stageTimeline(run).filter((s) => s.status !== "skipped");
      const done = steps.filter((s) => s.status === "done").length;
      const total = Math.max(steps.length, 1);
      document.title = `${progressGlyph(done / total)} ${done}/${total} · ${PRODUCT_NAME}`;
    } else if (readyFlash) {
      document.title = `Report ready · ${PRODUCT_NAME}`;
    } else {
      document.title = base;
    }
  }, [fullPage, run, runInView, readyFlash]);

  // "Report ready" stays in the tab until the reader has seen the page for a moment.
  useEffect(() => {
    if (!readyFlash) return;
    let timer: number | undefined;
    const arm = () => {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => setReadyFlash(null), 6_000);
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [readyFlash]);

  useEffect(() => {
    return () => {
      if (baseTitleRef.current !== null) document.title = baseTitleRef.current;
    };
  }, []);

  const requestNotify = useCallback(() => {
    if (typeof Notification === "undefined") return;
    void Notification.requestPermission().then((permission) => setNotifyState(permission));
  }, []);

  const handleCancelRun = useCallback(async () => {
    if (!activeRunId || canceling) return;
    setCanceling(true);
    try {
      markCanceled(await cancelRun(activeRunId));
      setRunListKey((k) => k + 1);
    } catch {
      setRunError("Could not cancel the report. Try again in a moment.");
    } finally {
      setCanceling(false);
    }
  }, [activeRunId, canceling, markCanceled]);

  const lastAssistantIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  }, [messages]);

  // Follow the conversation as it grows, but only while the reader is at the bottom:
  // scrolling up to read must not be yanked back down by streaming text.
  const stickToBottomRef = useRef(true);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [hasMessages, activeRunId]);

  useEffect(() => {
    if (!hasMessages && !isLoading) return;
    if (!stickToBottomRef.current) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isLoading, hasMessages]);

  // A finished report opens at its cover, not at the last section.
  const openedReportRef = useRef<string | null>(null);
  useEffect(() => {
    if (!run || runRunning || openedReportRef.current === run.id) return;
    openedReportRef.current = run.id;
    stickToBottomRef.current = false;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [run, runRunning]);

  // ── Sending ──
  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      clearError();
      stickToBottomRef.current = true;
      sendStartedRef.current = Date.now();
      setReadyNote(null);
      void sendMessage({ text: trimmed }, { body: requestBody });
    },
    [clearError, requestBody, sendMessage]
  );

  const handleExportLastAssistant = useCallback(
    async (format: "pdf" | "docx") => {
      if (exportingFormat) return;
      const target = getLastAssistantExportTarget(
        messages.map((message) => ({
          role: message.role,
          text: stripChatProtocol(rawText(message.parts)),
          reportMeta: metadataOf(message).reportMeta,
        }))
      );
      if (!target) return;
      setExportingFormat(format);
      try {
        await downloadAtlasExport(target, format);
      } catch {
        setRunError("The export did not complete. Try again, or copy the answer instead.");
      } finally {
        setExportingFormat(null);
      }
    },
    [exportingFormat, messages]
  );

  // Each market or company report is its own durable run and, once written, its own thread.
  const sendResearch = useCallback(
    async (mode: ReportMode, query: string) => {
      const subject = query.trim();
      if (!subject) return;
      setMessages([]);
      setReadyNote(null);
      setActiveSessionId(createSessionId());
      try {
        const started = await startRun({ mode, subject, dealId: activeDealId });
        watchedLiveRef.current.add(started.id);
        showRun(started.id);
        setRunListKey((k) => k + 1);
      } catch (err) {
        setRunError(err instanceof Error ? err.message : "Could not start the report. Try again in a moment.");
      }
    },
    [activeDealId, setMessages, showRun]
  );

  /** Power commands (from chips, the command bar or the slash menu). */
  const runCommand = useCallback(
    (command: string) => {
      const name = command.replace(/^\//, "").trim().toLowerCase();
      const exportFormat = getExportCommandFormat(`/${name}`);
      if (exportFormat) {
        void handleExportLastAssistant(exportFormat);
        return;
      }
      if (name === "market" || name === "company") {
        setComposerMode(name);
        textareaRef.current?.focus();
        return;
      }
      if (isLoading) return;
      if (runInView) showRun(null);
      send(`/${name}`);
    },
    [handleExportLastAssistant, isLoading, runInView, send, showRun]
  );

  const handleAction = useCallback(
    (action: AnswerAction) => {
      if (action.type === "command") runCommand(action.command);
      else if (!isLoading) send(action.text);
    },
    [isLoading, runCommand, send]
  );

  const handleSubmit = useCallback(() => {
    const text = input.trim();
    if (!text) return;
    if (composerMode !== "ask") {
      void sendResearch(composerMode, text);
      setInput("");
      setComposerMode("ask");
      return;
    }
    if (isLoading || (runInView && runRunning)) return;
    const exportFormat = getExportCommandFormat(text);
    if (exportFormat) {
      void handleExportLastAssistant(exportFormat);
      setInput("");
      return;
    }
    if (runInView) showRun(null);
    send(text);
    setInput("");
  }, [composerMode, handleExportLastAssistant, input, isLoading, runInView, runRunning, send, sendResearch, showRun]);

  const handleSlashCommand = useCallback(
    (name: string) => {
      setInput("");
      const command = ATLAS_COMMANDS.find((c) => c.name === name);
      if (command?.mode) {
        setComposerMode(command.mode);
        textareaRef.current?.focus();
        return;
      }
      runCommand(name);
    },
    [runCommand]
  );

  const handleStop = useCallback(() => {
    void stop();
  }, [stop]);

  const handleRetry = useCallback(() => {
    clearError();
    sendStartedRef.current = Date.now();
    void regenerate({ body: requestBody });
  }, [clearError, regenerate, requestBody]);

  const handleFeedback = useCallback(
    (messageId: string, feedback: AnswerFeedback) => {
      const message = messages.find((m) => m.id === messageId);
      const report = message ? metadataOf(message).reportMeta : undefined;
      const question = messages.find((m) => m.role === "user");
      void fetch("/api/atlas/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...feedback,
          kind: report ? "report" : "chat",
          mode: report?.mode,
          subject: report?.subject ?? (question ? getMessageText(question.parts).slice(0, 300) : ""),
          runId: report && isRunId(activeSessionId) ? activeSessionId : null,
          excerpt: message ? getMessageText(message.parts).slice(0, 2_000) : "",
        }),
      }).catch(() => {
        // Feedback is best effort.
      });
    },
    [activeSessionId, messages]
  );

  // On narrow screens the history panel covers the chat, so close it once a choice is made.
  const closeHistoryOnMobile = useCallback(() => {
    if (window.matchMedia("(max-width: 899px)").matches) setHistoryOpen(false);
  }, []);

  const handleNewChat = useCallback(() => {
    if (isLoading) void stop();
    setMessages([]);
    setInput("");
    setComposerMode("ask");
    setReadyNote(null);
    setReadyFlash(null);
    clearError();
    setActiveSessionId(createSessionId());
    showRun(null);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }, [clearError, isLoading, setMessages, showRun, stop]);

  const openRun = useCallback(
    (id: string) => {
      if (id === activeRunId && runInView) return;
      if (isLoading) void stop();
      setMessages([]);
      setReadyNote(null);
      clearError();
      setActiveSessionId(createSessionId());
      showRun(id);
    },
    [activeRunId, clearError, isLoading, runInView, setMessages, showRun, stop]
  );

  const selectSession = useCallback(
    (session: Session) => {
      if (isLoading) void stop();
      setActiveSessionId(session.id);
      setMessages(session.messages);
      setReadyNote(null);
      clearError();
      showRun(null);
    },
    [clearError, isLoading, setMessages, showRun, stop]
  );

  // ── History (P0 #6): chats and reports in one list ──
  const historyItems = useMemo(() => buildHistoryItems(sessions, runs, overrides), [sessions, runs, overrides]);

  const openHistoryItem = useCallback(
    (item: HistoryItem) => {
      const session = sessions.find((s) => s.id === item.id);
      const knownRun = runs.some((r) => r.id === item.id);
      if (item.kind === "report" && (knownRun || !session)) openRun(item.id);
      else if (session) selectSession(session);
      closeHistoryOnMobile();
    },
    [closeHistoryOnMobile, openRun, runs, selectSession, sessions]
  );

  const updateOverrides = useCallback((id: string, patch: Parameters<typeof patchOverride>[2]) => {
    setOverrides((current) => {
      const next = patchOverride(current, id, patch);
      writeOverrides(next);
      return next;
    });
  }, []);

  const renameItem = useCallback(
    (id: string, title: string) => updateOverrides(id, { title: title.trim() || undefined }),
    [updateOverrides]
  );

  const deleteItem = useCallback(
    (item: HistoryItem) => {
      setSessions((current) => {
        const next = current.filter((s) => s.id !== item.id);
        writeSessions(next);
        return next;
      });
      if (item.kind === "report") {
        // Runs live on the server; hide this one here and drop it from this browser's index.
        updateOverrides(item.id, { deleted: true, pinned: false, title: undefined });
        forgetLocalRun(item.id);
      } else {
        updateOverrides(item.id, { pinned: false, title: undefined });
      }
      if (item.id === activeSessionId || item.id === activeRunId) handleNewChat();
    },
    [activeRunId, activeSessionId, handleNewChat, updateOverrides]
  );

  const togglePin = useCallback(
    (item: HistoryItem) => updateOverrides(item.id, { pinned: !item.pinned }),
    [updateOverrides]
  );

  const activeHistoryId = runInView && activeRunId ? activeRunId : activeSessionId;
  const activeItem = historyItems.find((item) => item.id === activeHistoryId);
  const firstUser = messages.find((m) => m.role === "user");
  const threadTitle =
    activeItem?.title ??
    (runInView && run?.subject ? run.subject : firstUser ? deriveThreadTitle(rawText(firstUser.parts)) : NEW_THREAD_TITLE);
  const canRename = Boolean(activeItem) || hasMessages;

  const handleRenameCurrent = useCallback(
    (title: string) => {
      renameItem(activeHistoryId, title);
      // A renamed chat keeps its name even before the first save lists it.
      setSessions((current) => {
        const next = current.map((s) => (s.id === activeHistoryId ? { ...s, title, titled: true } : s));
        writeSessions(next);
        return next;
      });
    },
    [activeHistoryId, renameItem]
  );

  const handleDeskStart = useCallback(
    (mode: ComposerMode, text: string) => {
      if (mode === "ask") {
        send(text);
        return;
      }
      // Reports take minutes: fill the composer so the scope can be adjusted before it runs.
      setComposerMode(mode);
      setInput(text);
      window.requestAnimationFrame(() => {
        const ta = textareaRef.current;
        ta?.focus();
        ta?.setSelectionRange(ta.value.length, ta.value.length);
      });
    },
    [send]
  );

  // ── Keyboard (P0 #16): ⌘K focuses the composer (twice: new chat), Esc stops a streaming answer ──
  useEffect(() => {
    if (!fullPage) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const ta = textareaRef.current;
        if (ta && document.activeElement === ta && !ta.value) handleNewChat();
        else ta?.focus();
        return;
      }
      if (e.key === "Escape" && isLoading && !e.defaultPrevented) {
        handleStop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullPage, handleNewChat, handleStop, isLoading]);

  // ── Deal chip: the active deal's name ──
  useEffect(() => {
    if (!activeDealId || dealNames[activeDealId]) return;
    let cancelled = false;
    void fetch("/api/atlas/deals")
      .then((res) => (res.ok ? (res.json() as Promise<{ deals?: { id: string; name: string }[] }>) : null))
      .then((data) => {
        if (cancelled) return;
        const names = Object.fromEntries((data?.deals ?? []).map((d) => [d.id, d.name]));
        // Always record the active id so a deal missing from the list does not refetch forever.
        setDealNames({ ...names, [activeDealId]: names[activeDealId] || "Active deal" });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeDealId, dealNames]);
  const dealName = activeDealId ? dealNames[activeDealId] ?? "Active deal" : null;

  // ── Composer ──
  const askBlocked = composerMode === "ask" && runInView && runRunning;
  const placeholder =
    composerMode === "market"
      ? "Name a market, e.g. US commercial pest control"
      : composerMode === "company"
        ? "Name a company, e.g. Pye-Barker Fire & Safety"
        : askBlocked
          ? "The report is running. Ask follow-ups once it is ready."
          : hasMessages
            ? "Ask a follow-up"
            : "Ask about a market, a company or an operating lever";
  const hint =
    composerMode === "ask"
      ? `${PRODUCT_NAME} can be wrong. Check figures against the cited sources.`
      : "About four minutes. It runs in the background; you can leave and come back.";
  const emptyDesk = !hasMessages && !isLoading && !runInView;

  const composer = (
    <ChatComposer
      textareaRef={textareaRef}
      value={input}
      onChange={setInput}
      mode={composerMode}
      onModeChange={setComposerMode}
      onSubmit={handleSubmit}
      onStop={handleStop}
      onSlashCommand={handleSlashCommand}
      streaming={isLoading}
      blocked={askBlocked}
      placeholder={placeholder}
      hint={emptyDesk && fullPage ? undefined : hint}
      dealName={dealName}
      onOpenDeal={fullPage ? () => setDealPanelOpen(true) : undefined}
      onClearDeal={() => setActiveDealId(null)}
      variant={emptyDesk && fullPage ? "desk" : "dock"}
    />
  );

  // The composer moves between the desk home and the dock; keep focus with it.
  useEffect(() => {
    if (fullPage && hasMessages) textareaRef.current?.focus({ preventScroll: true });
  }, [fullPage, hasMessages]);

  const lastMessage = messages[messages.length - 1];
  const waitingForReply = isLoading && lastMessage?.role === "user";
  const contextLabel = activeDealId ? STATUS_CONTEXT_DEAL : STATUS_CONTEXT;

  const rootClass = fullPage
    ? `atlas-chat-viewport atlas-research-surface chat-page ${historyOpen ? "is-history-open" : ""}`
    : "flex h-full flex-col";
  const shellClass = fullPage ? `atlas-chat-document ${emptyDesk ? "is-empty" : ""}` : "flex h-full flex-col";
  const scrollClass = fullPage ? "atlas-chat-scroll" : "flex-1 overflow-y-auto px-4 md:px-8 py-6";
  const dockClass = fullPage ? "atlas-chat-composer chat-dock" : "chat-dock is-embedded border-t border-line/50 bg-paper/80 px-4 md:px-8 py-3";

  return (
    <div className={rootClass}>
      {fullPage && (
        <>
          <aside className="atlas-history-panel chat-drawer" aria-label="History" aria-hidden={!historyOpen} inert={!historyOpen}>
            <div className="atlas-desk-head flex h-14 items-center justify-between px-4">
              <div className="flex items-center gap-2">
                <ResearchMark size={17} strokeWidth={1.7} className="atlas-desk-mark" aria-hidden="true" />
                <Link href={PRODUCT_PATH} className="atlas-desk-brand">
                  {PRODUCT_NAME}
                </Link>
              </div>
              <button type="button" onClick={() => setHistoryOpen(false)} className="atlas-history-icon-button" aria-label="Close history">
                <PanelLeftClose size={15} strokeWidth={1.8} />
              </button>
            </div>
            <div className="chat-drawer__body">
              <button
                type="button"
                className="chat-drawer__new"
                onClick={() => {
                  handleNewChat();
                  closeHistoryOnMobile();
                }}
              >
                <MessageSquarePlus size={15} strokeWidth={1.8} /> New chat
              </button>
              {historyItems.length > 0 ? (
                <HistoryList
                  items={historyItems}
                  activeId={activeHistoryId}
                  onOpen={openHistoryItem}
                  onRename={(item, title) => renameItem(item.id, title)}
                  onDelete={deleteItem}
                  onTogglePin={togglePin}
                />
              ) : (
                <p className="history-empty">Chats and reports you start will be listed here.</p>
              )}
            </div>
            <Link href="/" className="atlas-desk-home">
              ← Ops2EBITDA knowledge base
            </Link>
          </aside>
          <DealWorkspacePanel
            open={dealPanelOpen}
            onClose={() => setDealPanelOpen(false)}
            activeDealId={activeDealId}
            onActiveDealChange={setActiveDealId}
          />
        </>
      )}
      <section className={shellClass}>
        {fullPage && (
          <ChatHeader
            title={threadTitle}
            onRename={canRename ? handleRenameCurrent : undefined}
            historyOpen={historyOpen}
            onOpenHistory={() => setHistoryOpen(true)}
            onNewChat={handleNewChat}
            onExport={lastAssistantIdx >= 0 && !isLoading ? (format) => void handleExportLastAssistant(format) : undefined}
            exporting={exportingFormat}
            onOpenDeal={() => setDealPanelOpen(true)}
            dealOpen={dealPanelOpen}
          />
        )}
        <div ref={scrollRef} className={scrollClass}>
          {emptyDesk &&
            (fullPage ? (
              <AtlasWelcome onStart={handleDeskStart} continueItems={historyItems} onOpen={openHistoryItem} composer={composer} />
            ) : (
              <AtlasWelcome onStart={handleDeskStart} />
            ))}

          <div className="atlas-thread mx-auto max-w-4xl">
            {readyNote && readyNote.runId === activeSessionId && !runInView && (
              <p className="chat-ready-note" role="status">
                <span className="chat-ready-note__dot" aria-hidden="true" />
                Ready · finished {now ? relativeTime(readyNote.finishedAt, now) : "earlier"}
              </p>
            )}

            {messages.map((message, idx) => {
              const isLastMessage = idx === messages.length - 1;
              const meta = metadataOf(message);

              if (message.role === "user") {
                return <AtlasChatMessage key={message.id} role="user" content={getMessageText(message.parts)} />;
              }

              const parsed = parseChatStream(rawText(message.parts));
              const streamingThis = isLoading && isLastMessage;
              // Before the first word, one status line stands in for the answer.
              if (streamingThis && !parsed.text.trim()) {
                return <AtlasResearchProgress key={message.id} visible label={parsed.status?.label ?? contextLabel} />;
              }

              let reportMode: ReportMode | undefined;
              let reportQuery: string | undefined;
              const prev = messages[idx - 1];
              if (prev?.role === "user") {
                const prevText = rawText(prev.parts);
                const match = prevText.match(REPORT_PREFIX);
                if (match) {
                  reportMode = match[1] as ReportMode;
                  reportQuery = prevText.slice(match[0].length);
                }
              }
              const isLastAnswer = idx === lastAssistantIdx;
              const settled = isLastAnswer && !isLoading;

              return (
                <Fragment key={message.id}>
                  {(parsed.text.trim() || !parsed.error) && (
                    <AtlasChatMessage
                      role="assistant"
                      content={parsed.text}
                      sources={meta.sources}
                      isStreaming={streamingThis}
                      reportMode={reportMode}
                      reportQuery={reportQuery}
                      meta={meta.meta}
                      reportMeta={meta.reportMeta}
                      isLast={isLastAnswer}
                      onCommand={settled ? runCommand : undefined}
                      onAction={settled ? handleAction : undefined}
                      onRegenerate={settled && !reportMode && !parsed.error ? handleRetry : undefined}
                      onFeedback={streamingThis ? undefined : (feedback) => handleFeedback(message.id, feedback)}
                    />
                  )}
                  {parsed.error && !streamingThis && (
                    <ChatErrorLine message={parsed.error} onRetry={settled ? handleRetry : undefined} />
                  )}
                </Fragment>
              );
            })}

            {waitingForReply && <AtlasResearchProgress visible label={contextLabel} />}
            {status === "error" && <ChatErrorLine message={friendlyError(error)} onRetry={handleRetry} />}

            {runInView && (
              <>
                {run?.subject && <AtlasChatMessage role="user" content={run.subject} />}
                {run ? (
                  <AtlasRunProgress
                    run={run}
                    connection={connection}
                    onCancel={handleCancelRun}
                    canceling={canceling}
                    fullPageHref={fullPage ? undefined : `${PRODUCT_CHAT_PATH}?run=${encodeURIComponent(run.id)}`}
                    notify={fullPage ? notifyState : undefined}
                    onRequestNotify={requestNotify}
                  />
                ) : (
                  <p className="atlas-run__note">
                    {connection === "missing"
                      ? "This report could not be found. It may have been started on another server; start it again from the composer."
                      : "Connecting to the report…"}
                  </p>
                )}
                {run?.draft && (
                  <AtlasChatMessage
                    role="assistant"
                    content={run.draft}
                    sources={toMessageSources(run)}
                    isStreaming={runRunning}
                    reportMode={runRunning ? undefined : run.mode}
                    reportQuery={runRunning ? undefined : run.subject}
                    reportMeta={runRunning ? undefined : reportMetaOf(run)}
                  />
                )}
              </>
            )}
            {runError && <p className="atlas-run__error">{runError}</p>}
          </div>
        </div>

        {!(fullPage && emptyDesk) && (
          <div className={dockClass}>
            <div className="relative mx-auto max-w-4xl">{composer}</div>
          </div>
        )}
      </section>
    </div>
  );
}

/** A failed answer: what happened and the next step. */
function ChatErrorLine({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="chat-error" role="alert">
      <p>{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="chat-error__retry">
          <RotateCcw size={13} strokeWidth={1.8} /> Retry
        </button>
      )}
    </div>
  );
}
