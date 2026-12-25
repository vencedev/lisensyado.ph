"use client";

import gsap from "gsap";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { components } from "@/lib/api.types";

type AdminOverviewReportData = components["schemas"]["AdminOverviewReportDto"];
type AdminPaymentsReport = components["schemas"]["AdminPaymentsReportDto"];
type AdminProgramReport = components["schemas"]["AdminProgramReportDto"];

function formatPhp(amount: number): string {
  return `₱${amount.toLocaleString("en-PH")}`;
}

function formatCompactPhp(amount: number): string {
  if (amount >= 1_000_000) return `₱${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `₱${(amount / 1_000).toFixed(1)}k`;
  return `₱${amount}`;
}

function computeNiceMax(values: number[], minFloor = 4): number {
  const peak = Math.max(0, ...values);
  if (peak <= minFloor) return minFloor;
  const magnitude = Math.pow(10, Math.floor(Math.log10(peak)));
  const normalized = peak / magnitude;
  const step =
    normalized <= 1.5 ? 1.5 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Math.ceil(step * magnitude);
}

function RevenueBarChart({
  data,
}: {
  data: AdminPaymentsReport["monthlyRevenue"];
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const maxRevenue = useMemo(
    () => computeNiceMax(data.map((item) => item.revenuePhp), 1000),
    [data],
  );
  const gridTicks = [0, 0.33, 0.66, 1].map((ratio) =>
    Math.round(maxRevenue * ratio),
  );
  const width = 560;
  const height = 210;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const slotWidth = data.length > 0 ? plotWidth / data.length : plotWidth;
  const barWidth = Math.min(40, Math.max(18, slotWidth * 0.52));

  const activeItem =
    hoveredIndex !== null ? (data[hoveredIndex] ?? null) : null;

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Monthly Revenue
          </h2>
          <p className="text-sm text-ink-secondary">
            Approved subscriptions over the last 6 months
          </p>
        </div>
        <p className="text-xs font-medium text-ink-secondary">
          {activeItem
            ? `${activeItem.label}: ${formatPhp(activeItem.revenuePhp)} · ${activeItem.subscriptionsCount} sub${activeItem.subscriptionsCount === 1 ? "" : "s"}`
            : "Focus a bar for monthly detail"}
        </p>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Monthly revenue bar chart for the last 6 months"
          className="h-52 w-full min-w-[360px]"
        >
          {gridTicks.map((tick, idx) => {
            const y = padTop + plotHeight - (tick / maxRevenue) * plotHeight;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeWidth={1}
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[var(--ink-muted)] text-[10px]"
                >
                  {formatCompactPhp(tick)}
                </text>
              </g>
            );
          })}

          {data.map((item, index) => {
            const barHeight =
              maxRevenue > 0
                ? Math.max(
                    item.revenuePhp > 0 ? 4 : 0,
                    (item.revenuePhp / maxRevenue) * plotHeight,
                  )
                : 0;
            const x = padLeft + index * slotWidth + (slotWidth - barWidth) / 2;
            const y = padTop + plotHeight - barHeight;
            const isHovered = hoveredIndex === index;

            return (
              <g
                key={item.month}
                tabIndex={0}
                role="button"
                aria-label={`${item.label}: ${formatPhp(item.revenuePhp)}, ${item.subscriptionsCount} subscriptions`}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(index)}
                onBlur={() => setHoveredIndex(null)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={x}
                  y={padTop}
                  width={barWidth}
                  height={plotHeight}
                  rx={6}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={6}
                  fill={isHovered ? "var(--accent-hover)" : "var(--accent)"}
                  className="transition-colors duration-150"
                />
                {item.revenuePhp > 0 && (
                  <text
                    x={x + barWidth / 2}
                    y={Math.max(12, y - 6)}
                    textAnchor="middle"
                    className="fill-[var(--ink-secondary)] text-[10px] font-semibold"
                  >
                    {formatCompactPhp(item.revenuePhp)}
                  </text>
                )}
                <text
                  x={x + barWidth / 2}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-[var(--ink-muted)] text-[11px] font-medium"
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function ActivityImpactChart({
  data,
}: {
  data: AdminOverviewReportData["activityTrend"];
}) {
  const [series, setSeries] = useState<
    "all" | "lessonCompletions" | "examAttempts" | "newReviewees"
  >("all");
  const maxVal = useMemo(() => {
    const values = data.flatMap((d) => {
      if (series === "lessonCompletions") return [d.lessonCompletions];
      if (series === "examAttempts") return [d.examAttempts];
      if (series === "newReviewees") return [d.newReviewees];
      return [d.lessonCompletions, d.examAttempts, d.newReviewees];
    });
    return computeNiceMax(values, 4);
  }, [data, series]);

  const width = 560;
  const height = 210;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const ticks = [0, 0.5, 1].map((r) => Math.round(maxVal * r));

  const buildPolyline = (
    extractor: (row: AdminOverviewReportData["activityTrend"][number]) => number,
  ) =>
    data
      .map((row, idx) => {
        const x =
          data.length > 1
            ? padLeft + (idx / (data.length - 1)) * plotWidth
            : padLeft + plotWidth / 2;
        const y =
          padTop + plotHeight - (extractor(row) / maxVal) * plotHeight;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Learning &amp; Exam Activity
          </h2>
          <p className="text-sm text-ink-secondary">
            Monthly lesson completions, submitted exams, and new reviewees
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter activity series">
          {(
            [
              ["all", "All"],
              ["lessonCompletions", "Lessons"],
              ["examAttempts", "Exams"],
              ["newReviewees", "Reviewees"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSeries(key)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                series === key
                  ? "bg-accent text-white"
                  : "border border-[var(--border-subtle)] bg-canvas text-ink-secondary hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Learning and exam activity trend over the last 6 months"
          className="h-52 w-full min-w-[360px]"
        >
          {ticks.map((tick, idx) => {
            const y = padTop + plotHeight - (tick / maxVal) * plotHeight;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeWidth={1}
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[var(--ink-muted)] text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {(series === "all" || series === "lessonCompletions") && (
            <>
              <polyline
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolyline((r) => r.lessonCompletions)}
              />
              {data.map((row, idx) => {
                const x =
                  data.length > 1
                    ? padLeft + (idx / (data.length - 1)) * plotWidth
                    : padLeft + plotWidth / 2;
                const y =
                  padTop +
                  plotHeight -
                  (row.lessonCompletions / maxVal) * plotHeight;
                return (
                  <circle
                    key={`l-${row.month}`}
                    cx={x}
                    cy={y}
                    r={3.5}
                    fill="var(--accent)"
                  >
                    <title>{`${row.label}: ${row.lessonCompletions} lessons completed`}</title>
                  </circle>
                );
              })}
            </>
          )}

          {(series === "all" || series === "examAttempts") && (
            <>
              <polyline
                fill="none"
                stroke="#5E936C"
                strokeWidth={2.25}
                strokeDasharray="5 3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolyline((r) => r.examAttempts)}
              />
              {data.map((row, idx) => {
                const x =
                  data.length > 1
                    ? padLeft + (idx / (data.length - 1)) * plotWidth
                    : padLeft + plotWidth / 2;
                const y =
                  padTop +
                  plotHeight -
                  (row.examAttempts / maxVal) * plotHeight;
                return (
                  <circle
                    key={`e-${row.month}`}
                    cx={x}
                    cy={y}
                    r={3.25}
                    fill="#5E936C"
                  >
                    <title>{`${row.label}: ${row.examAttempts} exam attempts`}</title>
                  </circle>
                );
              })}
            </>
          )}

          {(series === "all" || series === "newReviewees") && (
            <>
              <polyline
                fill="none"
                stroke="#93DA97"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={buildPolyline((r) => r.newReviewees)}
              />
              {data.map((row, idx) => {
                const x =
                  data.length > 1
                    ? padLeft + (idx / (data.length - 1)) * plotWidth
                    : padLeft + plotWidth / 2;
                const y =
                  padTop +
                  plotHeight -
                  (row.newReviewees / maxVal) * plotHeight;
                return (
                  <circle
                    key={`u-${row.month}`}
                    cx={x}
                    cy={y}
                    r={3}
                    fill="#93DA97"
                  >
                    <title>{`${row.label}: ${row.newReviewees} new reviewees`}</title>
                  </circle>
                );
              })}
            </>
          )}

          {data.map((row, idx) => {
            const x =
              data.length > 1
                ? padLeft + (idx / (data.length - 1)) * plotWidth
                : padLeft + plotWidth / 2;
            return (
              <text
                key={`x-${row.month}`}
                x={x}
                y={height - 8}
                textAnchor="middle"
                className="fill-[var(--ink-muted)] text-[11px] font-medium"
              >
                {row.label}
              </text>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-accent" />
          Lessons completed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#5E936C]" />
          Exam attempts
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-[#93DA97]" />
          New reviewees
        </span>
      </div>
    </div>
  );
}

function PaymentProofBreakdownCard({
  payments,
}: {
  payments: AdminPaymentsReport;
}) {
  const totalCount =
    payments.approvedCount + payments.pendingCount + payments.rejectedCount;
  const approvedPct =
    totalCount > 0 ? Math.round((payments.approvedCount / totalCount) * 100) : 0;
  const pendingPct =
    totalCount > 0 ? Math.round((payments.pendingCount / totalCount) * 100) : 0;
  const rejectedPct =
    totalCount > 0 ? Math.max(0, 100 - approvedPct - pendingPct) : 0;

  // SVG Donut ring
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const approvedLen = totalCount > 0 ? (payments.approvedCount / totalCount) * circumference : 0;
  const pendingLen = totalCount > 0 ? (payments.pendingCount / totalCount) * circumference : 0;
  const rejectedLen = totalCount > 0 ? (payments.rejectedCount / totalCount) * circumference : 0;

  return (
    <div className="flex h-full min-w-0 flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Payment Proofs
          </h2>
          <p className="text-sm text-ink-secondary">
            Verification queue &amp; conversion
          </p>
        </div>
        <Link
          href="/admin/payments"
          className="text-xs font-bold text-accent hover:underline"
        >
          Open queue →
        </Link>
      </div>

      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
          <svg viewBox="0 0 108 108" className="h-28 w-28 -rotate-90">
            <circle
              cx="54"
              cy="54"
              r={radius}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="12"
            />
            {approvedLen > 0 && (
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="12"
                strokeDasharray={`${approvedLen} ${circumference}`}
                strokeDashoffset={0}
              />
            )}
            {pendingLen > 0 && (
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="#D97706"
                strokeWidth="12"
                strokeDasharray={`${pendingLen} ${circumference}`}
                strokeDashoffset={-approvedLen}
              />
            )}
            {rejectedLen > 0 && (
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke="#DC2626"
                strokeWidth="12"
                strokeDasharray={`${rejectedLen} ${circumference}`}
                strokeDashoffset={-(approvedLen + pendingLen)}
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display text-lg font-extrabold text-ink">
              {totalCount}
            </span>
            <span className="text-[10px] font-medium text-ink-muted">
              proofs
            </span>
          </div>
        </div>

        <div className="w-full space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              Approved ({approvedPct}%)
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {payments.approvedCount} · {formatPhp(payments.approvedPhp)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
              Pending ({pendingPct}%)
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {payments.pendingCount} · {formatPhp(payments.pendingPhp)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
              Rejected ({rejectedPct}%)
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {payments.rejectedCount} · {formatPhp(payments.rejectedPhp)}
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-xs text-ink-secondary">
        Active subscriptions:{" "}
        <span className="font-bold text-ink tabular-nums">
          {payments.activeSubscriptions}
        </span>{" "}
        · Total collected:{" "}
        <span className="font-bold text-ink tabular-nums">
          {formatPhp(payments.totalRevenuePhp)}
        </span>
      </div>
    </div>
  );
}

function ProgramProgressComparison({
  programs,
  showPayments,
  showExams,
}: {
  programs: AdminProgramReport[];
  showPayments: boolean;
  showExams: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-ink">
            Program Progress &amp; Readiness
          </h2>
          <p className="text-xs text-ink-secondary">
            Cohort completion, mock exam averages, and revenue per program
          </p>
        </div>
        <span className="text-xs text-ink-muted">
          {programs.length} program{programs.length === 1 ? "" : "s"}
        </span>
      </div>

      {programs.length === 0 ? (
        <p className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-4 text-xs text-ink-secondary">
          No programs created yet. Add a program in Review Materials to track
          cohort progress.
        </p>
      ) : (
        <div
          aria-label="Program progress and readiness by program"
          className="max-w-full overflow-x-auto rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          role="region"
          tabIndex={0}
        >
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] font-semibold text-ink-muted">
                <th className="py-2.5 pr-4">Program</th>
                <th className="px-3 py-2.5 text-right">Reviewees</th>
                {showPayments && (
                  <th className="px-3 py-2.5 text-right">Active Subs</th>
                )}
                <th className="px-3 py-2.5">Lesson Completion</th>
                {showExams && (
                  <th className="px-3 py-2.5 text-right">Exam Avg</th>
                )}
                <th className="px-3 py-2.5">Readiness Index</th>
                {showPayments && (
                  <th className="py-2.5 pl-3 text-right">Revenue</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {programs.map((program) => (
                <tr key={program.programId} className="align-middle">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-soft px-2 py-0.5 font-display text-[11px] font-bold text-accent">
                        {program.code}
                      </span>
                      <div>
                        <p className="font-semibold text-ink">{program.name}</p>
                        <p className="text-[11px] text-ink-muted">
                          {program.subjectsCount} subjects ·{" "}
                          {program.lessonsTotal} lessons · {program.examsTotal}{" "}
                          exams
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold text-ink tabular-nums">
                    {program.enrolledReviewees}
                  </td>
                  {showPayments && (
                    <td className="px-3 py-3 text-right text-ink-secondary tabular-nums">
                      {program.activeSubscribers}
                    </td>
                  )}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-canvas">
                        <div
                          className="h-full rounded-full bg-[#5E936C]"
                          style={{ width: `${program.avgLessonCompletionPct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-semibold text-ink tabular-nums">
                        {program.avgLessonCompletionPct}%
                      </span>
                    </div>
                  </td>
                  {showExams && (
                    <td className="px-3 py-3 text-right font-semibold text-ink tabular-nums">
                      {program.averageExamScorePct !== null
                        ? `${program.averageExamScorePct}%`
                        : "—"}
                      <span className="block text-[10px] font-normal text-ink-muted">
                        {program.examAttemptsCount} attempt
                        {program.examAttemptsCount === 1 ? "" : "s"}
                      </span>
                    </td>
                  )}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-canvas">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${program.readinessIndexPct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-bold text-accent tabular-nums">
                        {program.readinessIndexPct}%
                      </span>
                    </div>
                  </td>
                  {showPayments && (
                    <td className="py-3 pl-3 text-right font-bold text-ink tabular-nums">
                      {formatPhp(program.revenuePhp)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminOverviewReport({
  report,
  workspaces,
}: {
  report: AdminOverviewReportData;
  workspaces: { href: string; label: string; description: string }[];
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from(".report-reveal", {
        y: 10,
        opacity: 0,
        duration: 0.35,
        stagger: 0.05,
        ease: "power2.out",
        clearProps: "transform,opacity",
      });
    }, el);
    return () => ctx.revert();
  }, []);

  const { scope, summary, programs, payments, support, activityTrend } = report;
  const { visibleSections } = scope;

  const keyFinding =
    payments && summary.pendingPaymentProofs > 0
      ? `${summary.pendingPaymentProofs} payment proof${summary.pendingPaymentProofs === 1 ? "" : "s"} (${formatPhp(summary.pendingPaymentValuePhp)}) awaiting verification.`
      : support && support.awaitingReplyCount > 0
        ? `${support.awaitingReplyCount} support thread${support.awaitingReplyCount === 1 ? "" : "s"} awaiting a staff reply.`
        : visibleSections.programs
          ? `${summary.activeRevieweesLast7Days} active reviewee${summary.activeRevieweesLast7Days === 1 ? "" : "s"} checked in over the last 7 days across ${summary.activePrograms} ${scope.programScope === "selected" ? "assigned" : "active"} program${summary.activePrograms === 1 ? "" : "s"}.`
          : `Role overview tailored to your ${scope.portalName} capabilities.`;

  const firstWorkspace = workspaces[0];

  return (
    <div ref={rootRef} className="min-w-0 space-y-4 sm:space-y-5">
      <header className="report-reveal flex flex-col items-start justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:flex-row sm:p-6">
        <div className="min-w-0 max-w-3xl">
          <p className="text-xs font-bold uppercase tracking-wide text-accent">
            {scope.portalName} portal ·{" "}
            {scope.isFullAdmin ? "Impact Report" : "Role Report"}
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold text-ink">
            Overview
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
            {keyFinding}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          {payments && summary.pendingPaymentProofs > 0 && (
            <Link
              href="/admin/payments"
              className="flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:bg-accent-hover"
            >
              Review {summary.pendingPaymentProofs} pending payment
              {summary.pendingPaymentProofs === 1 ? "" : "s"}
            </Link>
          )}
          {support && support.awaitingReplyCount > 0 && (
            <Link
              href="/admin/messages"
              className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-accent"
            >
              Reply to {support.awaitingReplyCount} thread
              {support.awaitingReplyCount === 1 ? "" : "s"}
            </Link>
          )}
          {visibleSections.programs && (
            <Link
              href="/admin/content"
              className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-accent"
            >
              Manage materials
            </Link>
          )}
          {!visibleSections.programs && !payments && !support && firstWorkspace && (
            <Link
              href={firstWorkspace.href}
              className="flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:bg-accent-hover"
            >
              Open {firstWorkspace.label} →
            </Link>
          )}
        </div>
      </header>

      <section
        aria-label="Key impact metrics"
        className="report-reveal grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4"
      >
        {(visibleSections.users || visibleSections.programs) && (
          <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-[11px]">
              {visibleSections.users ? "Total Reviewees" : "Program Reviewees"}
            </p>
            <p className="mt-2 break-words font-display text-2xl font-extrabold text-ink tabular-nums sm:text-3xl">
              {summary.totalReviewees.toLocaleString("en-PH")}
            </p>
            <p className="mt-1.5 text-xs leading-5 text-ink-secondary">
              {visibleSections.users
                ? `+${summary.newRevieweesLast30Days} in last 30d · ${summary.activeRevieweesLast7Days} active 7d`
                : `${summary.activeRevieweesLast7Days} active in last 7d`}
            </p>
          </div>
        )}

        {visibleSections.programs && (
          <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-[11px]">
              Study &amp; Exam Impact
            </p>
            <p className="mt-2 break-words font-display text-2xl font-extrabold text-ink tabular-nums sm:text-3xl">
              {summary.totalLessonsCompleted.toLocaleString("en-PH")}
            </p>
            <p className="mt-1.5 text-xs leading-5 text-ink-secondary">
              lessons completed
              {visibleSections.exams
                ? ` · ${summary.totalExamAttemptsSubmitted} exams${
                    summary.averageExamScorePct !== null
                      ? ` (${summary.averageExamScorePct}% avg)`
                      : ""
                  }`
                : ""}
            </p>
          </div>
        )}

        {payments && (
          <>
            <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-[11px]">
                Collected Revenue
              </p>
              <p className="mt-2 break-words font-display text-2xl font-extrabold text-ink tabular-nums sm:text-3xl">
                {formatPhp(summary.totalRevenuePhp)}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-ink-secondary">
                {summary.activeSubscriptions} active subscription
                {summary.activeSubscriptions === 1 ? "" : "s"}
              </p>
            </div>

            <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-[11px]">
                Pending Payments
              </p>
              <p className="mt-2 break-words font-display text-2xl font-extrabold text-ink tabular-nums sm:text-3xl">
                {summary.pendingPaymentProofs}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-ink-secondary">
                {formatPhp(summary.pendingPaymentValuePhp)} awaiting verification
              </p>
            </div>
          </>
        )}

        {support && !payments && (
          <div className="min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-[11px]">
              Support Queue
            </p>
            <p className="mt-2 break-words font-display text-2xl font-extrabold text-ink tabular-nums sm:text-3xl">
              {support.awaitingReplyCount}
            </p>
            <p className="mt-1.5 text-xs leading-5 text-ink-secondary">
              awaiting reply · {support.totalThreads} total thread
              {support.totalThreads === 1 ? "" : "s"}
            </p>
          </div>
        )}
      </section>

      {payments && (
        <section className="report-reveal grid min-w-0 gap-4 xl:grid-cols-12">
          <div className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-6 xl:col-span-7">
            <RevenueBarChart data={payments.monthlyRevenue} />
          </div>
          <div className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-6 xl:col-span-5">
            <PaymentProofBreakdownCard payments={payments} />
          </div>
        </section>
      )}

      {visibleSections.programs && (
        <section className="report-reveal grid min-w-0 gap-4 xl:grid-cols-12">
          <div className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-6 xl:col-span-5">
            <ActivityImpactChart data={activityTrend} />
          </div>
          <div className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-6 xl:col-span-7">
            <ProgramProgressComparison
              programs={programs}
              showPayments={Boolean(payments)}
              showExams={visibleSections.exams}
            />
          </div>
        </section>
      )}

      {support && (
        <section className="report-reveal min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Support Chat Activity
              </h2>
              <p className="text-sm text-ink-secondary">
                {support.messagesLast7Days} message
                {support.messagesLast7Days === 1 ? "" : "s"} exchanged in the
                last 7 days across {support.totalThreads} thread
                {support.totalThreads === 1 ? "" : "s"}
              </p>
            </div>
            <Link
              href="/admin/messages"
              className="text-xs font-bold text-accent hover:underline"
            >
              Open Support Chats →
            </Link>
          </div>
        </section>
      )}

      <section
        aria-label={`${scope.portalName} workspaces`}
        className="report-reveal min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Quick Workspaces
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Jump directly to operational tools
          </p>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 xl:grid-cols-3">
          {scope.isFullAdmin && (
            <Link
              href="/admin/roles"
              className="group min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 transition hover:border-accent hover:shadow-sm"
            >
              <span className="block font-display text-sm font-bold text-ink">
                Roles &amp; Access
              </span>
              <span className="mt-1.5 block text-xs leading-5 text-ink-secondary">
                Manage staff roles and capabilities.
              </span>
              <span className="mt-3 block text-xs font-bold text-accent">
                Open workspace →
              </span>
            </Link>
          )}
          {workspaces.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group min-w-0 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 transition hover:border-accent hover:shadow-sm"
            >
              <span className="block font-display text-sm font-bold text-ink">
                {item.label}
              </span>
              <span className="mt-1.5 block text-xs leading-5 text-ink-secondary">
                {item.description}
              </span>
              <span className="mt-3 block text-xs font-bold text-accent">
                Open workspace →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
