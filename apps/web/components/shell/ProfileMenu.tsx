"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { components } from "@/lib/api.types";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";

type UserProfile = components["schemas"]["AuthUserDto"];

export function ProfileMenu({
  user,
  isDark,
  isSigningOut,
  signOutError,
  onToggleTheme,
  onSignOut,
}: {
  user: UserProfile;
  isDark: boolean;
  isSigningOut: boolean;
  signOutError: string | null;
  onToggleTheme: () => void;
  onSignOut: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const displayName = user.nickname?.trim() || user.fullName;

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Open profile menu for ${displayName}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls="profile-menu"
        onClick={() => setIsOpen((open) => !open)}
        className="flex size-11 items-center justify-center rounded-full border-2 border-[var(--border-subtle)] bg-surface shadow-sm transition hover:scale-105 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ProfileAvatar name={displayName} imageUrl={user.avatarUrl} />
      </button>

      {isOpen && (
        <div
          id="profile-menu"
          role="dialog"
          aria-label="Profile menu"
          className="absolute right-0 top-[calc(100%+0.65rem)] z-50 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-surface text-ink shadow-xl"
        >
          <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] p-4">
            <ProfileAvatar
              name={displayName}
              imageUrl={user.avatarUrl}
              size="large"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">
                {displayName}
              </p>
              <p className="truncate text-xs text-ink-secondary">{user.email}</p>
              <p className="mt-0.5 text-[10px] font-semibold capitalize text-ink-muted">
                {user.role}
              </p>
            </div>
          </div>

          <div className="space-y-1 p-2">
            <Link
              href="/settings"
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              Account settings
            </Link>
            <Link
              href="/billing#billing"
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              Billing
            </Link>
            <Link
              href="/leaderboards"
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              Leaderboards
            </Link>
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              aria-label="Dark mode"
              onClick={onToggleTheme}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span>Dark mode</span>
              <span
                aria-hidden="true"
                className={`relative h-6 w-11 rounded-full border border-[var(--border-subtle)] p-0.5 transition-colors ${
                  isDark ? "bg-accent" : "bg-canvas"
                }`}
              >
                <span
                  className={`block size-4 rounded-full bg-surface shadow-sm transition-transform ${
                    isDark ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              disabled={isSigningOut}
              className="flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 disabled:cursor-wait disabled:opacity-60 dark:text-red-300 dark:hover:bg-red-950/30"
            >
              {isSigningOut ? "Signing out..." : "Sign out"}
            </button>
            {signOutError && (
              <p role="alert" className="px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {signOutError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
