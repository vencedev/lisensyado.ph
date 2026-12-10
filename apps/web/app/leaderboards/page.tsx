"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type LeaderboardEntry = components["schemas"]["LeaderboardEntryDto"];
type BoardKey = "averageExamScore" | "readiness" | "examActivity";

const BOARDS: Array<{ key: BoardKey; label: string }> = [
  { key: "averageExamScore", label: "Average Score" },
  { key: "readiness", label: "Readiness" },
  { key: "examActivity", label: "Exam Activity" },
];

function formatMetric(board: BoardKey, value: number): string {
  return board === "examActivity"
    ? `${value} completed`
    : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)}%`;
}

function LeaderboardRows({
  entries,
  board,
}: {
  entries: LeaderboardEntry[];
  board: BoardKey;
}) {
  if (entries.length === 0) {
    return (
      <p className="rounded-2xl bg-canvas p-5 text-sm text-ink-secondary">
        {board === "averageExamScore"
          ? "No eligible completed exam attempts have been recorded this season."
          : board === "readiness"
            ? "Complete lessons, review flashcards, or submit an eligible exam to build your season readiness."
            : "No eligible completed exam attempts have been recorded this season."}
      </p>
    );
  }

  return (
    <ol className="space-y-2">
      {entries.map((entry, index) => (
        <li
          key={`${entry.rank}-${entry.displayName}-${index}`}
          className={`flex items-center gap-3 rounded-2xl border px-4 py-3 motion-safe:transition-colors ${
            entry.isCurrentUser
              ? "border-accent/40 bg-accent/10"
              : "border-[var(--border-subtle)] bg-canvas"
          }`}
        >
          <span className="relative size-10 shrink-0">
            <ProfileAvatar
              name={entry.displayName}
              imageUrl={entry.avatarUrl}
            />
            <span className="absolute -bottom-1 -right-1 grid min-h-4 min-w-4 place-items-center rounded-full border border-surface bg-surface px-1 text-[9px] font-bold leading-none text-accent shadow-sm">
              {entry.rank}
            </span>
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
            {entry.displayName}
            {entry.isCurrentUser && (
              <span className="ml-2 text-xs font-medium text-ink-secondary">
                You
              </span>
            )}
          </span>
          <span className="text-right text-sm font-bold text-ink">
            {formatMetric(board, entry.value)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function LeaderboardsPage() {
  const [selectedBoard, setSelectedBoard] =
    useState<BoardKey>("averageExamScore");

  const registrations = useQuery({
    queryKey: ["programs", "registrations"],
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      if (res.error) throw new Error("Unable to load your Programs");
      return res.data ?? [];
    },
  });
  const primaryProgram = registrations.data?.[0] ?? null;
  const programId = primaryProgram?.programId ?? "";
  const leaderboards = useQuery({
    queryKey: ["leaderboards", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/progress/programs/{programId}/leaderboards/current",
        { params: { path: { programId } } },
      );
      if (res.error) throw new Error("Unable to load the leaderboard");
      return res.data;
    },
  });

  const selectedBoardInfo = BOARDS.find(
    (board) => board.key === selectedBoard,
  )!;
  const entries = leaderboards.data?.[selectedBoard] ?? [];

  return (
    <WorkspaceShell title="Program Leaderboards">
      <div className="space-y-5">
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
                Your Program, your season
              </p>
              <h1 className="mt-2 font-display text-2xl font-extrabold text-ink">
                Leaderboards
              </h1>
              <p className="mt-1 max-w-xl text-sm text-ink-secondary">
                Compare your season progress with Reviewees registered in the
                same Program.
              </p>
              {primaryProgram && (
                <p className="mt-2 text-xs font-semibold text-ink-secondary">
                  {primaryProgram.code} · {primaryProgram.name}
                </p>
              )}
            </div>
          </div>
          {leaderboards.data?.currentSeason && (
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-canvas px-4 py-3 text-xs text-ink-secondary">
              <span>
                Board exam:{" "}
                <time dateTime={leaderboards.data.currentSeason.boardExamDate}>
                  {new Date(
                    `${leaderboards.data.currentSeason.boardExamDate}T12:00:00`,
                  ).toLocaleDateString()}
                </time>
              </span>
            </div>
          )}
        </section>

        {registrations.isLoading ? (
          <div
            aria-label="Loading Programs"
            className="h-40 animate-pulse rounded-3xl bg-surface motion-reduce:animate-none"
          />
        ) : registrations.isError ? (
          <section className="rounded-3xl border border-red-300 bg-surface p-5 text-sm text-red-700">
            <p role="alert">Your registered Programs could not be loaded.</p>
            <button
              type="button"
              onClick={() => void registrations.refetch()}
              className="mt-3 rounded-xl border border-current px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Try again
            </button>
          </section>
        ) : registrations.data?.length === 0 ? (
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
            <p>You need to register for a Program before viewing its board.</p>
            <Link
              href="/onboarding"
              className="mt-3 inline-flex rounded-xl bg-accent px-4 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Choose a Program
            </Link>
          </section>
        ) : (
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7">
            {leaderboards.isLoading ? (
              <div
                aria-label="Loading leaderboard"
                className="h-64 animate-pulse rounded-2xl bg-canvas motion-reduce:animate-none"
              />
            ) : leaderboards.isError ? (
              <div className="text-sm text-red-700">
                <p role="alert">
                  The leaderboard could not be loaded. You may no longer be
                  registered in this Program.
                </p>
                <button
                  type="button"
                  onClick={() => void leaderboards.refetch()}
                  className="mt-3 rounded-xl border border-current px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Try again
                </button>
              </div>
            ) : (
              <>
                <div
                  role="tablist"
                  aria-label="Leaderboard metric"
                  className="flex flex-wrap gap-2"
                >
                  {BOARDS.map((board) => (
                    <button
                      key={board.key}
                      id={`tab-${board.key}`}
                      type="button"
                      role="tab"
                      aria-selected={selectedBoard === board.key}
                      aria-controls="leaderboard-panel"
                      onClick={() => setSelectedBoard(board.key)}
                      onKeyDown={(event) => {
                        const currentIndex = BOARDS.findIndex(
                          (item) => item.key === selectedBoard,
                        );
                        const nextIndex =
                          event.key === "ArrowRight"
                            ? (currentIndex + 1) % BOARDS.length
                            : event.key === "ArrowLeft"
                              ? (currentIndex - 1 + BOARDS.length) %
                                BOARDS.length
                              : event.key === "Home"
                                ? 0
                                : event.key === "End"
                                  ? BOARDS.length - 1
                                  : -1;
                        if (nextIndex >= 0) {
                          event.preventDefault();
                          const nextBoard = BOARDS[nextIndex];
                          setSelectedBoard(nextBoard.key);
                          document
                            .getElementById(`tab-${nextBoard.key}`)
                            ?.focus();
                        }
                      }}
                      className={`rounded-xl px-4 py-2.5 text-sm font-bold motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        selectedBoard === board.key
                          ? "bg-accent text-white"
                          : "bg-canvas text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {board.label}
                    </button>
                  ))}
                </div>

                <div
                  id="leaderboard-panel"
                  role="tabpanel"
                  aria-labelledby={`tab-${selectedBoard}`}
                  tabIndex={0}
                  className="mt-5"
                >
                  {leaderboards.data?.currentSeason ? (
                    <>
                      <div className="mb-4">
                        <h2 className="text-lg font-bold text-ink">
                          {selectedBoardInfo.label}
                        </h2>
                        <p className="text-xs text-ink-secondary">
                          {selectedBoard === "averageExamScore"
                            ? "Average percentage across submitted Mock Board and Evaluation attempts this season."
                            : selectedBoard === "readiness"
                              ? "Season-only lessons, flashcard reviews, and eligible exam scores."
                              : "Submitted Mock Board and Evaluation attempts this season."}
                        </p>
                      </div>
                      <LeaderboardRows
                        entries={entries}
                        board={selectedBoard}
                      />
                    </>
                  ) : (
                    <div className="rounded-2xl bg-canvas p-5">
                      <h2 className="font-bold text-ink">
                        No active exam season
                      </h2>
                      <p className="mt-1 text-sm text-ink-secondary">
                        An Admin needs to schedule a board exam for this Program
                        before seasonal rankings can appear.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}
