"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ThemeTokens } from "@/lib/theme";

function formatRelativeTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function NotificationsMenu({ theme }: { theme: ThemeTokens }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const notificationsQuery = useQuery({
    queryKey: ["learning", "notifications"],
    queryFn: async () => {
      const res = await api.GET("/learning/notifications");
      if (res.error || !res.data) {
        return { unreadCount: 0, items: [] };
      }
      return res.data;
    },
    refetchInterval: 30_000,
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/learning/notifications/read-all");
      if (res.error) throw new Error("Failed to mark notifications read");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["learning", "notifications"],
      });
    },
  });

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const items = notificationsQuery.data?.items ?? [];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="relative flex h-10 w-10 items-center justify-center rounded-2xl border cursor-pointer transition-transform active:scale-95"
        style={{
          backgroundColor: theme.surfaceSoft,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Recent updates"
          className="absolute right-0 top-12 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border p-3 shadow-xl space-y-2"
          style={{
            backgroundColor: theme.sidebar,
            borderColor: theme.border,
          }}
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markAllRead.isPending}
                onClick={() => markAllRead.mutate()}
                className="text-[11px] font-bold text-accent hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-ink-secondary">
              No notifications yet. Complete a lesson or practice check to see
              updates here.
            </p>
          ) : (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
              {items.map((item) => {
                const content = (
                  <div
                    className="rounded-xl border px-3 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: item.isRead
                        ? theme.sidebar
                        : theme.surfaceSoft,
                      borderColor: theme.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-ink flex items-center gap-1.5">
                        {!item.isRead && (
                          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
                        )}
                        <span>{item.title}</span>
                      </span>
                      <span className="text-[10px] text-ink-muted shrink-0">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-secondary line-clamp-2">
                      {item.message}
                    </p>
                  </div>
                );

                return (
                  <li key={item.id}>
                    {item.lessonId ? (
                      <Link
                        href={`/modules?lessonId=${encodeURIComponent(item.lessonId)}`}
                        onClick={() => setOpen(false)}
                        className="block"
                      >
                        {content}
                      </Link>
                    ) : (
                      content
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
