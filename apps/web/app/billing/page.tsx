"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

export default function BillingPage() {
  const [selectedPlanId, setSelectedPlanId] = useState("");

  const { data: user } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const {
    data: plans = [],
    isLoading: plansLoading,
    isError: plansError,
  } = useQuery({
    queryKey: ["payments", "plans"],
    queryFn: async () => {
      const res = await api.GET("/payments/plans");
      if (res.error || !res.data) {
        throw new Error("Unable to load subscription plans");
      }
      return res.data;
    },
  });

  const activePlanId = selectedPlanId || plans[0]?.id || "";
  const activePlan = plans.find((p) => p.id === activePlanId) ?? plans[0];

  const { data: subscriptions = [] } = useQuery({
    queryKey: ["payments", "subscriptions"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/payments/subscriptions");
      return res.data ?? [];
    },
  });

  return (
    <WorkspaceShell
      title="Billing & Subscriptions"
      headerRight={
        <div className="flex items-center gap-3">
          <Link
            href="/chat?channel=billing"
            className="text-xs font-semibold text-accent hover:underline"
          >
            Billing Chat →
          </Link>
          <Link
            href="/"
            className="text-xs font-semibold text-ink-secondary hover:underline"
          >
            ← Programs
          </Link>
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          id="billing"
          className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5"
        >
          <h2 className="font-display text-lg font-bold text-ink">
            Subscription &amp; Payment Options
          </h2>

          {subscriptions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase text-ink-muted">
                Your Subscriptions
              </p>
              {subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface-soft/60 px-4 py-2.5 text-xs flex justify-between"
                >
                  <span className="font-semibold text-ink">
                    {sub.programCode} · {sub.planName}
                  </span>
                  <span className="font-semibold text-accent uppercase">
                    {sub.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {plansLoading ? (
            <p role="status" className="text-sm text-ink-secondary">
              Loading subscription plans...
            </p>
          ) : plansError ? (
            <p role="alert" className="text-sm text-red-700">
              Subscription plans could not be loaded. Please try again later.
            </p>
          ) : activePlan ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-4">
              <label className="block text-xs font-semibold text-ink">
                Select Plan
                <select
                  value={activePlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.programCode} — {p.name} (PHP {p.pricePhp} /{" "}
                      {p.durationType === "seasonal"
                        ? `until Board Exam · ${p.seasonalBoardExamDate}`
                        : `${p.durationDays}d`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="text-xs text-ink-secondary space-y-1">
                  <p className="font-semibold text-ink">
                    PHP {activePlan.pricePhp} ·{" "}
                    {activePlan.durationType === "seasonal"
                      ? `until Board Exam (${activePlan.seasonalBoardExamDate})`
                      : `${activePlan.durationDays} days`}
                  </p>
                  {activePlan.description && <p>{activePlan.description}</p>}
                  {activePlan.paymentLink ? (
                    <a
                      href={activePlan.paymentLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block font-semibold text-accent underline"
                    >
                      Open payment link
                    </a>
                  ) : activePlan.qrImageUrl ? (
                    <div className="space-y-3">
                      <a
                        href={activePlan.qrImageUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="View QR code"
                        className="inline-block"
                      >
                        <img
                          src={activePlan.qrImageUrl}
                          alt={`${activePlan.name} payment QR code`}
                          className="h-36 w-36 rounded-2xl border border-[var(--border-subtle)] bg-white p-2 object-contain"
                        />
                      </a>
                      <div className="flex flex-wrap gap-3">
                        <a
                          href={activePlan.qrImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-accent underline"
                        >
                          View QR image
                        </a>
                        <a
                          href={
                            activePlan.qrImageDownloadUrl ??
                            activePlan.qrImageUrl
                          }
                          download
                          className="font-semibold text-accent underline"
                        >
                          Download QR code
                        </a>
                      </div>
                    </div>
                  ) : (
                    <p role="alert" className="text-red-700">
                      Payment instructions are unavailable for this plan.
                    </p>
                  )}
                  <p>
                    After paying, upload your receipt in{" "}
                    <Link
                      href="/chat?channel=billing"
                      className="font-semibold text-accent underline"
                    >
                      #billing-support in Chat Room
                    </Link>{" "}
                    for Admin review.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">
              No active subscription plans yet.
            </p>
          )}
        </section>

        <section
          id="support-chat"
          className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm flex flex-col justify-between gap-5"
        >
          <div className="space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-accent">
              Moved to Chat Room
            </p>
            <h2 className="font-display text-lg font-bold text-ink">
              Billing &amp; Support Chat
            </h2>
            <p className="text-sm text-ink-secondary">
              Your private Admin billing thread, payment proof uploader, and
              support messages now live in the{" "}
              <span className="font-semibold text-ink">#billing-support</span>{" "}
              channel inside the Chat Room alongside{" "}
              <span className="font-semibold text-ink">#global</span> and
              Direct Messages.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-3">
            <p className="text-xs text-ink-secondary">
              Upload PNG, JPEG, or WebP payment proofs (max 5 MB) and chat
              directly with Admins in one place.
            </p>
            <Link
              href="/chat?channel=billing"
              className="inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover"
            >
              Open #billing-support in Chat Room →
            </Link>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
