"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

export function ExamXpField({
  exam,
  programId,
  disabled,
}: {
  exam: components["schemas"]["AdminExamClassificationDto"];
  programId: string;
  disabled?: boolean;
}) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: async (xpAward: number) => {
      const res = await api.PATCH("/admin/exams/{examId}/xp-award", {
        params: { path: { examId: exam.id } },
        body: { xpAward },
      });
      if (res.error) throw new Error("Failed to update exam XP award");
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({
          queryKey: ["admin", "leaderboard-management", programId],
        }),
        client.invalidateQueries({ queryKey: ["leaderboards"] }),
        client.invalidateQueries({ queryKey: ["season-xp"] }),
      ]),
  });
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(Number(new FormData(event.currentTarget).get("award")));
      }}
    >
      <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
        XP award
        <input
          aria-label={`XP award for ${exam.title}`}
          name="award"
          type="number"
          min={0}
          max={2147483647}
          step={1}
          required
          defaultValue={exam.xpAward}
          disabled={disabled || save.isPending}
          onChange={() => save.reset()}
          className="w-28 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-50"
        />
      </label>
      <button
        type="submit"
        disabled={disabled || save.isPending}
        className="rounded-xl bg-accent px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50"
      >
        {save.isPending ? "Saving..." : "Save XP award"}
      </button>
      {save.isSuccess && (
        <span role="status" className="text-xs text-ink">
          Award saved.
        </span>
      )}
      {save.isError && (
        <span role="alert" className="text-xs text-red-700">
          Unable to update this award.
        </span>
      )}
    </form>
  );
}
