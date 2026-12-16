"use client";

import { useEffect, useState } from "react";
import { getLocalDateKey, getPrayerOfTheDay } from "@/lib/prayers";
import type { ThemeTokens } from "@/lib/theme";

export function PrayerOfTheDayModal({
  userId,
  theme,
}: {
  userId: string;
  theme: ThemeTokens;
}) {
  const storageKey = `lisensyado:prayer-seen:${userId}`;
  const todayKey = getLocalDateKey();
  const prayer = getPrayerOfTheDay();

  const [isOpen, setIsOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(storageKey) !== todayKey;
    } catch {
      return false;
    }
  });

  function dismiss() {
    try {
      window.localStorage.setItem(storageKey, todayKey);
    } catch {
      // ignore storage errors
    }
    setIsOpen(false);
  }

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        dismiss();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prayer-of-the-day-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <div
        className="w-full max-w-lg rounded-[26px] border p-6 sm:p-7 shadow-2xl space-y-4"
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider"
              style={{
                backgroundColor: theme.surfaceSoft,
                color: theme.accent,
              }}
            >
              Prayer of the Day
            </span>
            <h2
              id="prayer-of-the-day-title"
              className="mt-2.5 text-xl font-extrabold tracking-tight"
            >
              {prayer.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close prayer"
            className="rounded-xl border px-2.5 py-1 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
            style={{ borderColor: theme.border }}
          >
            ✕
          </button>
        </div>

        <blockquote
          className="rounded-2xl border p-4 sm:p-5 text-sm leading-relaxed italic"
          style={{
            backgroundColor: theme.surfaceSoft,
            borderColor: theme.border,
            color: theme.textSecondary,
          }}
        >
          “{prayer.body}”
        </blockquote>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>— {prayer.reference}</span>
          <a
            href={prayer.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent hover:underline"
          >
            Source: {prayer.sourceLabel}
          </a>
        </div>

        <button
          type="button"
          onClick={dismiss}
          className="w-full h-11 rounded-[14px] bg-accent text-xs font-bold text-[#E8FFD7] cursor-pointer transition-transform active:scale-[0.98]"
          style={{
            boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.45)",
          }}
        >
          Amen, Continue to Review →
        </button>
      </div>
    </div>
  );
}
