"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";
import { ExamXpField } from "./ExamXpField";

type Rewards = components["schemas"]["XpRewardsDto"];
const rewardLabels = {
  lesson: "Perfect Lesson Mastery Check",
  flashcard: "First review of each flashcard",
  checkin: "Daily check-in",
  perCorrect: "Correct answer on best exam attempt",
  questionOfDay: "Question of the Day (correct first try)",
} satisfies Record<keyof Rewards, string>;

function RewardSettings({
  programId,
  rewards,
}: {
  programId: string;
  rewards: Rewards;
}) {
  const client = useQueryClient();
  const [lesson, setLesson] = useState(String(rewards.lesson));
  const save = useMutation({
    mutationFn: async (body: Rewards) => {
      const res = await api.PATCH("/admin/programs/{programId}/xp-rewards", {
        params: { path: { programId } },
        body,
      });
      if (res.error) throw new Error("Unable to save XP rewards.");
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({
          queryKey: ["admin", "leaderboard-management", programId],
        }),
        client.invalidateQueries({ queryKey: ["leaderboards", programId] }),
        client.invalidateQueries({ queryKey: ["season-xp"] }),
      ]);
    },
  });
  return (
    <form
      aria-label="XP rewards"
      className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm"
      onChange={() => {
        if (!save.isPending) save.reset();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        save.mutate({
          lesson: Number(fields.get("lesson")),
          flashcard: Number(fields.get("flashcard")),
          checkin: Number(fields.get("checkin")),
          perCorrect: Number(fields.get("perCorrect")),
          questionOfDay: Number(fields.get("questionOfDay")),
        });
      }}
    >
      <div>
        <h2 className="font-display text-lg font-bold text-ink">XP rewards</h2>
        <p className="mt-1 text-xs text-ink-secondary">
          Saving recalculates scores for this program, including previous
          activity. Set a reward to zero to disable it. Each exam has a separate
          base award below. The Question of the Day reward is earned only when
          its first submitted answer is correct.
        </p>
      </div>
      <fieldset disabled={save.isPending} className="grid gap-4 sm:grid-cols-2">
        {(Object.keys(rewardLabels) as (keyof Rewards)[]).map((key) => (
          <label
            key={key}
            className="flex flex-col justify-between gap-1.5 text-xs font-semibold text-ink"
          >
            {rewardLabels[key]}
            <input
              type="number"
              name={key}
              required
              min={0}
              max={2147483647}
              step={1}
              className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm tabular-nums"
              onChange={
                key === "lesson"
                  ? (event) => setLesson(event.target.value)
                  : undefined
              }
              defaultValue={rewards[key]}
            />
          </label>
        ))}
      </fieldset>
      <p className="rounded-xl bg-surface-soft px-4 py-3 text-xs text-ink-secondary">
        Lesson completion earns <strong>{Number(lesson || 0) / 2} XP</strong>. A
        perfect Lesson Mastery Check brings the total to{" "}
        <strong>{Number(lesson || 0)} XP</strong>, even if the reviewee takes it
        first.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          {save.isPending ? "Saving..." : "Save XP rewards"}
        </button>
        {save.isSuccess && (
          <span role="status" className="text-xs text-ink">
            XP rewards saved.
          </span>
        )}
        {save.isError && (
          <span role="alert" className="text-xs text-red-700">
            Unable to save XP rewards. Please try again.
          </span>
        )}
      </div>
    </form>
  );
}

export default function AdminRewardsPage() {
  const [selected, setSelected] = useState("");
  const me = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => (await api.GET("/auth/me")).data ?? null,
  });
  const admin = me.data?.role === "admin";
  const programs = useQuery({
    queryKey: ["programs"],
    enabled: admin,
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (!res.data) throw new Error("Unable to load programs");
      return res.data;
    },
  });
  const programId =
    programs.data?.find((p) => p.id === selected)?.id ??
    programs.data?.[0]?.id ??
    "";
  const management = useQuery({
    queryKey: ["admin", "leaderboard-management", programId],
    enabled: admin && Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/admin/programs/{programId}/leaderboard-management",
        {
          params: { path: { programId } },
        },
      );
      if (!res.data?.rewards) throw new Error("Unable to load rewards");
      return res.data;
    },
  });
  if (!admin) return null;
  const exams =
    management.data?.exams.filter(
      (exam) =>
        exam.examType === "mock_board" || exam.examType === "evaluation",
    ) ?? [];
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Rewards</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Set how much XP reviewees earn in each program.
          </p>
        </div>
        {programId && (
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-ink-secondary">
            Program
            <select
              className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
              value={programId}
              onChange={(event) => setSelected(event.target.value)}
            >
              {programs.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} - {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {programs.isLoading || management.isLoading ? (
        <p role="status">Loading rewards...</p>
      ) : programs.isError || management.isError ? (
        <p role="alert">
          Unable to load rewards.{" "}
          <button
            className="underline"
            onClick={() =>
              void (programs.isError ? programs : management).refetch()
            }
          >
            Retry
          </button>
        </p>
      ) : !programId ? (
        <p>No programs available.</p>
      ) : (
        management.data && (
          <>
            <RewardSettings
              key={programId}
              programId={programId}
              rewards={management.data.rewards}
            />
            <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
              <h2 className="font-display text-lg font-bold text-ink">
                Exam awards
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Each eligible exam earns its base award once per season. Only
                the best submitted score counts toward the correct-answer bonus.
              </p>
              {exams.length ? (
                <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                  {exams.map((exam) => (
                    <li
                      key={exam.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-4"
                    >
                      <div>
                        <p className="text-xs font-semibold text-ink-secondary">
                          {exam.examType === "mock_board"
                            ? "Mock Board"
                            : "Evaluation"}
                          {!exam.isPublished && " (draft)"}
                        </p>
                        <h3 className="text-sm font-bold text-ink">
                          <MathText text={exam.title} />
                        </h3>
                      </div>
                      <ExamXpField exam={exam} programId={programId} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-secondary">
                  No Mock Board or Evaluation exams yet.
                </p>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
