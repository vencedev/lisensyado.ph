"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import { sanitizeInternalReturnTo } from "@/lib/root-projection";

function ReadinessPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = sanitizeInternalReturnTo(searchParams.get("returnTo"), "/");
  const { primaryProgram, isLoading: progLoading } = usePrimaryProgram();
  const programId = primaryProgram?.programId;

  const statusQuery = useQuery({
    queryKey: ["exams", "readiness-status", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/exams/programs/{programId}/readiness-status",
        {
          params: { path: { programId: programId! } },
        },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to load readiness check status");
      }
      return res.data;
    },
  });

  const startCheck = useMutation({
    mutationFn: async (examId: string) => {
      const res = await api.POST("/exams/{examId}/attempts", {
        params: { path: { examId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to start readiness check");
      }
      return res.data;
    },
    onSuccess: (attempt) => {
      router.push(`/exams/${attempt.id}`);
    },
  });

  const status = statusQuery.data;

  return (
    <WorkspaceShell title="Readiness Check">
      <div className="mx-auto max-w-3xl space-y-6">
        {(progLoading || statusQuery.isLoading) && (
          <div className="h-44 animate-pulse rounded-[24px] bg-[#E8FFD7]/60 dark:bg-[#19281D]" />
        )}

        {statusQuery.isError && (
          <div
            role="alert"
            className="rounded-[24px] border border-red-200 bg-red-50 p-6 text-sm text-red-700"
          >
            Unable to load Readiness Check status right now. Your learning access is unaffected.
            <div className="mt-4">
              <Link
                href={returnTo}
                className="font-semibold underline"
              >
                Return to dashboard
              </Link>
            </div>
          </div>
        )}

        {status && (
          <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm space-y-5 dark:border-[#273B2B] dark:bg-[#142017]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  {primaryProgram?.code ?? "Program"} · Optional Diagnostic
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  Readiness Check
                </h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  status.completed
                    ? "bg-[#E8FFD7] text-[#264D2D] dark:bg-[#1E3B25] dark:text-[#93DA97]"
                    : "bg-[#EEF5EA] text-[#5E7463] dark:bg-[#1F2F23] dark:text-[#9BB59E]"
                }`}
              >
                {status.completed ? "Completed" : "Not completed"}
              </span>
            </div>

            <p className="text-sm text-[#5E7463] dark:text-[#9BB59E]">
              A Readiness Check is a baseline diagnostic exam to identify stronger and weaker subjects. It never locks or gates your lessons, and retakes are always optional.
            </p>

            {status.completed && status.latestSubmittedAttemptId && (
              <div className="rounded-2xl border border-[#DCEAD5] bg-[#F7FCF4] p-4 flex flex-wrap items-center justify-between gap-3 dark:border-[#273B2B] dark:bg-[#19281D]">
                <div>
                  <p className="text-xs font-bold text-[#3E5F44] dark:text-[#93DA97]">
                    Latest submitted result
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                    {status.latestScore ?? 0} / {status.latestTotalItems ?? 0}
                    {status.latestAccuracyPct !== null
                      ? ` (${status.latestAccuracyPct}%)`
                      : ""}
                  </p>
                  <p className="text-[11px] text-[#5E7463] dark:text-[#9BB59E]">
                    {status.submittedAttemptCount} submitted attempt
                    {status.submittedAttemptCount === 1 ? "" : "s"}
                    {status.latestSubmittedAt
                      ? ` · ${new Date(status.latestSubmittedAt).toLocaleDateString()}`
                      : ""}
                  </p>
                </div>
                <Link
                  href={`/exams/${status.latestSubmittedAttemptId}`}
                  className="rounded-xl border border-[#DCEAD5] bg-white px-4 py-2 text-xs font-bold text-[#1E3524] hover:bg-[#E8FFD7] dark:border-[#273B2B] dark:bg-[#142017] dark:text-[#E8FFD7]"
                >
                  View diagnostic report
                </Link>
              </div>
            )}

            {status.availability === "available" && status.exam ? (
              <div className="rounded-2xl border border-[#DCEAD5] bg-[#F7FCF4] p-5 space-y-3 dark:border-[#273B2B] dark:bg-[#19281D]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#3E5F44] dark:text-[#93DA97]">
                    {status.exam.durationMinutes} min ·{" "}
                    {status.exam.isFreePreview ? "Free Preview" : "Subscription"}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                  <MathText text={status.exam.title} />
                </h3>
                <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  <MathText text={status.exam.description} />
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={startCheck.isPending}
                    onClick={() => startCheck.mutate(status.exam!.id)}
                    className="rounded-xl bg-[#3E5F44] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#2F4A34] disabled:opacity-60 cursor-pointer dark:bg-[#93DA97] dark:text-[#142017]"
                  >
                    {startCheck.isPending
                      ? "Starting..."
                      : status.completed
                        ? "Retake Readiness Check"
                        : "Start Readiness Check"}
                  </button>
                  <Link
                    href={returnTo}
                    className="text-xs font-semibold text-[#5E7463] hover:underline dark:text-[#9BB59E]"
                  >
                    Skip for now
                  </Link>
                </div>
                {startCheck.isError && (
                  <p role="alert" className="text-xs text-red-700">
                    Could not start the Readiness Check. Please try again.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 space-y-3 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                <p className="font-bold">
                  {status.availability === "locked"
                    ? "Readiness Check locked"
                    : "Readiness Check unavailable"}
                </p>
                <p className="text-xs">{status.availabilityReason}</p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {status.availability === "locked" && (
                    <Link
                      href="/billing"
                      className="rounded-xl bg-[#3E5F44] px-4 py-2 text-xs font-bold text-white"
                    >
                      View subscription options
                    </Link>
                  )}
                  <Link
                    href={returnTo}
                    className="rounded-xl border border-amber-300 px-4 py-2 text-xs font-bold"
                  >
                    Continue studying
                  </Link>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function ReadinessPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceShell title="Readiness Check">
          <div className="h-44 animate-pulse rounded-[24px] bg-[#E8FFD7]/60 dark:bg-[#19281D]" />
        </WorkspaceShell>
      }
    >
      <ReadinessPageInner />
    </Suspense>
  );
}
