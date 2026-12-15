"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";

export default function AdminMessagesClient() {
  const queryClient = useQueryClient();
  const [selectedThreadId, setSelectedThreadId] = useState("");
  const [replyText, setReplyText] = useState("");
  const { data: portalAccess } = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load portal access");
      return res.data;
    },
  });
  const canReply = Boolean(
    portalAccess?.capabilities.includes("support.reply"),
  );

  const {
    data: threads = [],
    isLoading: threadsLoading,
    isError: threadsError,
  } = useQuery({
    queryKey: ["payments", "admin", "threads"],
    enabled: Boolean(portalAccess),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.GET("/payments/admin/threads");
      if (res.error) throw new Error("Unable to load Support Chats");
      return res.data ?? [];
    },
  });

  const activeThreadId = selectedThreadId || threads[0]?.threadId || "";

  const { data: activeThread, isError: activeThreadError } = useQuery({
    queryKey: ["payments", "admin", "thread", activeThreadId],
    enabled: Boolean(activeThreadId),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.GET("/payments/admin/threads/{threadId}", {
        params: { path: { threadId: activeThreadId } },
      });
      if (res.error) throw new Error("Unable to load this Support Chat");
      return res.data ?? null;
    },
  });

  const sendReply = useMutation({
    mutationFn: async () => {
      const res = await api.POST(
        "/payments/admin/threads/{threadId}/messages",
        {
          params: { path: { threadId: activeThreadId } },
          body: { body: replyText },
        },
      );
      if (res.error) throw new Error("Failed to send reply");
    },
    onSuccess: () => {
      setReplyText("");
      void queryClient.invalidateQueries({
        queryKey: ["payments", "admin", "thread", activeThreadId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["payments", "admin", "threads"],
      });
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!replyText.trim() || !activeThreadId) return;
    sendReply.mutate();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <section className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-4 shadow-sm space-y-3">
        <h1 className="font-display text-base font-bold text-ink px-2">
          Reviewee Threads
        </h1>
        {threadsLoading ? (
          <p className="text-xs text-ink-secondary px-2">Loading...</p>
        ) : threadsError ? (
          <p role="alert" className="text-xs text-red-700 px-2">
            Support Chats could not be loaded.
          </p>
        ) : threads.length === 0 ? (
          <p className="text-xs text-ink-secondary px-2">No messages yet.</p>
        ) : (
          <div className="space-y-1.5">
            {threads.map((t) => (
              <button
                key={t.threadId}
                type="button"
                onClick={() => setSelectedThreadId(t.threadId)}
                className={`w-full rounded-2xl p-3 text-left text-xs transition cursor-pointer ${
                  activeThreadId === t.threadId
                    ? "bg-surface-soft text-ink font-semibold"
                    : "bg-canvas text-ink-secondary hover:bg-surface-soft/50"
                }`}
              >
                <div className="font-semibold text-ink">{t.userName}</div>
                <div className="text-[11px] text-ink-muted truncate">
                  {t.userEmail}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm flex flex-col gap-4">
        <h2 className="font-display text-lg font-bold text-ink">
          Support Chat
        </h2>
        <div className="flex-1 min-h-64 max-h-96 overflow-y-auto space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
          {activeThreadError ? (
            <p role="alert" className="text-xs text-red-700">
              This Support Chat could not be loaded.
            </p>
          ) : !activeThread ? (
            <p className="text-xs text-ink-muted">
              Select a reviewee thread to view messages.
            </p>
          ) : (
            activeThread.messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-2xl p-3 text-xs space-y-2 max-w-[85%] ${
                  m.senderRole === "admin"
                    ? "bg-surface-soft text-ink ml-auto"
                    : "bg-surface border border-[var(--border-subtle)] text-ink mr-auto"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span className="font-semibold uppercase">
                    {m.senderRole}
                  </span>
                  {m.proofStatus && (
                    <span className="rounded-full bg-canvas px-2 py-0.5 font-semibold text-accent uppercase">
                      {m.proofStatus}
                    </span>
                  )}
                </div>
                <p>{m.body}</p>
                {m.proofImageUrl && (
                  <a href={m.proofImageUrl} target="_blank" rel="noreferrer">
                    <img
                      src={m.proofImageUrl}
                      alt="Payment proof"
                      className="max-h-40 rounded-xl border border-[var(--border-subtle)] object-contain"
                    />
                  </a>
                )}
              </div>
            ))
          )}
        </div>

        {canReply && activeThreadId && (
          <form onSubmit={onSubmit} className="flex gap-2">
            <input
              type="text"
              placeholder="Reply to reviewee..."
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
            />
            <button
              type="submit"
              disabled={!replyText.trim() || sendReply.isPending}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              Send reply
            </button>
          </form>
        )}
        {sendReply.isError && (
          <p role="alert" className="text-xs text-red-700">
            {sendReply.error.message}
          </p>
        )}
      </section>
    </div>
  );
}
