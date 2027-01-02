
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type {
  ZeusProposedAction,
  ZeusSnapshot,
} from "@/lib/ai/zeus";
import ZeusCollaborationPanel from "@/components/admin/zeus/zeus-collaboration-panel";

type MessageItem = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
  proposedAction?: ZeusProposedAction | null;
};

type RoomMessage = {
  id: string;
  sender_type: "super_admin" | "zeus" | "agent" | "system";
  sender_agent_id: string | null;
  content: string;
  sequence_number: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const QUICK_PROMPTS = [
  "Give me a short executive briefing on current research and drafts.",
  "Prepare a deep research plan on Rwanda tourism performance and investment.",
  "Find strong official evidence for the current research topic.",
];

function mapRoomMessage(message: RoomMessage): MessageItem {
  const isUser = message.sender_type === "super_admin";

  let meta = "Zeus Command Room";

  if (message.sender_type === "agent") {
    meta = "Specialist Agent";
  } else if (message.sender_type === "system") {
    meta = "System";
  } else if (isUser) {
    meta = "Super Admin";
  } else {
    meta = "Zeus Coordinator";
  }

  const metadata = message.metadata ?? {};

  const provider =
    typeof metadata.provider === "string" ? metadata.provider : null;

  const model =
    typeof metadata.model === "string" ? metadata.model : null;

  if (message.sender_type === "zeus" && provider && model) {
    meta = `${provider} / ${model}`;
  }

  return {
    id: message.id,
    role: isUser ? "user" : "assistant",
    content: message.content,
    meta,
  };
}

export default function ZeusConsole({
  initialSnapshot,
}: {
  initialSnapshot: ZeusSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<ZeusSnapshot>(initialSnapshot);
  const [showCollaboration, setShowCollaboration] = useState(false);

  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Good day, Super Admin. I am Zeus, your central research coordinator. I can brief you on all 6 specialist agents, review evidence and claim quality, draft new research tasks, search official primary sources, and propose orchestration runs — always keeping outputs as drafts under your explicit approval.",
      meta: "Zeus Coordinator · Safeguards Active",
    },
  ]);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [executingActionId, setExecutingActionId] = useState<string | null>(
    null
  );
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");

  const msgCounter = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  function nextMsgId(prefix: string): string {
    msgCounter.current += 1;
    return `${prefix}-${msgCounter.current}`;
  }

  async function loadRoomHistory() {
    setLoadingHistory(true);
    setHistoryError("");

    try {
      const response = await fetch("/api/admin/zeus/room", {
        method: "GET",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not load room history.");
      }

      const savedMessages = (data.messages ?? []) as RoomMessage[];

      if (savedMessages.length > 0) {
        setMessages(savedMessages.map(mapRoomMessage));
      }
    } catch (err) {
      setHistoryError(
        err instanceof Error
          ? err.message
          : "Unable to load saved conversation history."
      );
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadRoomHistory(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;

    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, loading]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();

    if (!trimmed || loading || loadingHistory) return;

    const userMsg: MessageItem = {
      id: nextMsgId("u"),
      role: "user",
      content: trimmed,
      meta: "Super Admin",
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/admin/zeus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Zeus could not respond right now.");
      }

      if (data.snapshot) {
        setSnapshot(data.snapshot);
      }

      const reply =
        typeof data.reply === "string"
          ? data.reply
          : "No response text returned.";

      const assistantMsg: MessageItem = {
        id: nextMsgId("a"),
        role: "assistant",
        content: reply,
        meta: `${data.provider ?? "ai"} / ${data.model ?? "model"}`,
        proposedAction: data.proposedAction ?? null,
      };

      if (data.persistenceWarning) {
        setHistoryError(data.persistenceWarning);
      }

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Network error communicating with Zeus.";

      setError(message);

      if (
        message.toLowerCase().includes("save") ||
        message.toLowerCase().includes("persist")
      ) {
        setHistoryError(
          "A conversation message could not be saved. Check the room API before continuing."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function confirmAction(
    messageId: string,
    action: ZeusProposedAction
  ) {
    setExecutingActionId(messageId);
    setError("");

    try {
      const response = await fetch("/api/admin/zeus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmedAction: action }),
      });

      const data = await response.json();

      if (data.snapshot) {
        setSnapshot(data.snapshot);
      }

      const resultMessage =
        data.executedAction?.message ||
        data.error ||
        "Action completed.";

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === messageId ? { ...m, proposedAction: null } : m
        ),
        {
          id: nextMsgId("s"),
          role: "assistant",
          content: data.success
            ? `Confirmed and executed: ${resultMessage}`
            : `Action failed: ${resultMessage}`,
          meta: data.success
            ? "Action Executed · Draft Safeguard Maintained"
            : "Action Error",
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to execute confirmed action."
      );
    } finally {
      setExecutingActionId(null);
    }
  }

  function dismissAction(messageId: string) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, proposedAction: null } : m
      )
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.65fr_1fr]">
      <section className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-100 bg-emerald-950 px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
                Central AI Leadership Agent
              </p>
              <h2 className="mt-1 text-xl font-bold">
                Zeus Command Console
              </h2>
            </div>

            <span className="rounded-full border border-amber-300/40 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200">
              Human Approval Required
            </span>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 space-y-4 overflow-y-auto p-5"
          style={{ minHeight: "420px", maxHeight: "560px" }}
        >
          {loadingHistory && (
            <p className="text-xs italic text-gray-500">
              Loading saved Command Room conversation...
            </p>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-emerald-800 text-white"
                    : "border border-gray-200 bg-gray-50 text-gray-900"
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>

                {msg.meta && (
                  <p
                    className={`mt-2 text-[11px] ${
                      msg.role === "user"
                        ? "text-emerald-100"
                        : "text-gray-500"
                    }`}
                  >
                    {msg.meta}
                  </p>
                )}

                {msg.proposedAction && (
                  <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                      Proposed Action · Requires Your Confirmation
                    </p>

                    <p className="mt-1 text-sm font-semibold">
                      {msg.proposedAction.label}
                    </p>

                    <p className="mt-1 text-xs text-amber-900">
                      {msg.proposedAction.summary}
                    </p>

                    <pre className="mt-2 max-h-36 overflow-auto rounded bg-white/80 p-2 text-[11px] text-gray-700">
                      {JSON.stringify(
                        msg.proposedAction.payload,
                        null,
                        2
                      )}
                    </pre>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={executingActionId === msg.id}
                        onClick={() =>
                          void confirmAction(
                            msg.id,
                            msg.proposedAction!
                          )
                        }
                        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                      >
                        {executingActionId === msg.id
                          ? "Executing..."
                          : "Confirm & Execute"}
                      </button>

                      <button
                        type="button"
                        disabled={executingActionId === msg.id}
                        onClick={() => dismissAction(msg.id)}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs italic text-gray-500">
              Zeus is reviewing live platform context...
            </div>
          )}
        </div>

        <div className="border-t border-gray-100 bg-gray-50 p-4">
          {historyError && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {historyError}
              <button
                type="button"
                onClick={() => void loadRoomHistory()}
                disabled={loadingHistory}
                className="ml-2 font-bold underline disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          <div className="mb-3 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading || loadingHistory}
                onClick={() => void sendMessage(prompt)}
                className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
              >
                {prompt.length > 48
                  ? `${prompt.slice(0, 48)}…`
                  : prompt}
              </button>
            ))}
          </div>

          {error && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={3000}
              disabled={loadingHistory}
              placeholder="Instruct Zeus (e.g. brief me on runs, propose a task, check sources)..."
              className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-emerald-700"
              aria-label="Message Zeus"
            />

            <button
              type="submit"
              disabled={loading || loadingHistory || !input.trim()}
              className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </div>
      </section>

      <aside className="space-y-4">
        <details
          className="rounded-xl border border-gray-200 bg-white p-4"
          onToggle={(event) => setShowCollaboration(event.currentTarget.open)}
        >
          <summary className="cursor-pointer text-sm font-semibold text-gray-900">Specialist collaboration settings</summary>
          {showCollaboration && <div className="pt-4"><ZeusCollaborationPanel /></div>}
        </details>
        <details className="rounded-xl border border-gray-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-gray-900">System status and technical details</summary>
          <div className="space-y-4 pt-4">
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="text-sm font-bold text-gray-900">
            Live Evidence &amp; Source Health
          </h3>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-gray-50 p-2.5">
              <dt className="text-gray-500">Total sources</dt>
              <dd className="mt-1 text-lg font-bold text-gray-900">
                {snapshot.sources.total}
              </dd>
            </div>

            <div className="rounded-lg bg-emerald-50 p-2.5">
              <dt className="text-emerald-800">
                Primary official (newest {snapshot.sources.classificationSampleSize})
              </dt>
              <dd className="mt-1 text-lg font-bold text-emerald-900">
                {snapshot.sources.primaryOfficial}
              </dd>
            </div>

            <div className="rounded-lg bg-emerald-50/70 p-2.5">
              <dt className="text-emerald-800">Verified (human)</dt>
              <dd className="mt-1 text-lg font-bold text-emerald-900">
                {snapshot.sources.verified}
              </dd>
            </div>

            <div className="rounded-lg bg-amber-50 p-2.5">
              <dt className="text-amber-800">Unverified</dt>
              <dd className="mt-1 text-lg font-bold text-amber-900">
                {snapshot.sources.unverified}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-xs text-gray-600">
            Claims: <strong>{snapshot.claims.total}</strong> total ·{" "}
            {snapshot.claims.supported} supported ·{" "}
            {snapshot.claims.needsReview} review ·{" "}
            {snapshot.claims.contradicted} contradicted
          </p>

          <Link
            href="/admin/library"
            className="mt-3 inline-block text-xs font-semibold text-emerald-800 underline"
          >
            Open Research Library →
          </Link>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h3 className="text-sm font-bold text-gray-900">
            Specialist Agents (
            {snapshot.agents.filter((a) => a.is_enabled).length}/
            {snapshot.agents.length} enabled)
          </h3>

          <ul className="mt-3 space-y-2 text-xs">
            {snapshot.agents.map((agent) => (
              <li
                key={agent.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
              >
                <span className="truncate font-medium text-gray-800">
                  {agent.name}
                </span>

                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    agent.is_enabled
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-gray-200 text-gray-600"
                  }`}
                >
                  {agent.is_enabled ? "ON" : "OFF"}
                </span>
              </li>
            ))}
          </ul>

          <Link
            href="/admin/agents/orchestration"
            className="mt-3 inline-block text-xs font-semibold text-emerald-800 underline"
          >
            Open Multi-Agent Orchestration →
          </Link>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950">
          <h3 className="font-bold">Mandatory Safeguards</h3>

          <ul className="mt-2 list-disc space-y-1.5 pl-4">
            <li>Zeus cannot approve or publish any research output.</li>
            <li>Zeus cannot delete tasks, runs, or sources.</li>
            <li>All actions require explicit Super Admin confirmation.</li>
            <li>
              Publications awaiting human editorial review:{" "}
              <strong>{snapshot.pendingEditorialCount}</strong>
            </li>
          </ul>

          <Link
            href="/admin/editorial"
            className="mt-3 inline-block font-semibold text-amber-900 underline"
          >
            Open Editorial Review →
          </Link>
        </div>
          </div>
        </details>
      </aside>
    </div>
  );
}
