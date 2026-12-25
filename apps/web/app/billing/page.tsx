"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

export default function BillingPage() {
  const [selectedPlanId, setSelectedPlanId] = useState("");

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const {
    data: registrations = [],
    isLoading: registrationsLoading,
    isError: registrationsError,
  } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      if (res.error) {
        throw new Error("Unable to load your Program registration.");
      }
      return res.data ?? [];
    },
  });
  const registeredProgram =
    registrations.length === 1 ? registrations[0] : null;
  const hasMultipleRegistrations = registrations.length > 1;

  const {
    data: plans = [],
    isLoading: plansLoading,
    isError: plansError,
  } = useQuery({
    queryKey: ["payments", "plans"],
    enabled: Boolean(user && registeredProgram),
    queryFn: async () => {
      const res = await api.GET("/payments/plans");
      if (res.error || !res.data) {
        throw new Error("Unable to load subscription plans");
      }
      return res.data;
    },
  });

  const registeredPlans = registeredProgram
    ? plans.filter((plan) => plan.programId === registeredProgram.programId)
    : [];
  const activePlanId = registeredPlans.some(
    (plan) => plan.id === selectedPlanId,
  )
    ? selectedPlanId
    : (registeredPlans[0]?.id ?? "");
  const activePlan =
    registeredPlans.find((plan) => plan.id === activePlanId) ??
    registeredPlans[0];

  const { data: subscriptions = [] } = useQuery({
    queryKey: ["payments", "subscriptions"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/payments/subscriptions");
      return res.data ?? [];
    },
  });

  return (
    <WorkspaceShell title="Billing & Subscriptions">
      <div className="space-y-5">
        <section className="relative isolate overflow-hidden rounded-[28px] bg-[#1B2E20] px-5 py-6 text-[#E8FFD7] shadow-sm sm:px-7 sm:py-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-24 h-64 w-64 rounded-full border border-[#93DA97]/15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-14 h-44 w-44 rounded-full border border-[#93DA97]/10"
          />
          <div className="relative grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)] xl:items-end">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#B8D7B5]">
                Billing center
              </p>
              <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                Manage your review subscription
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#D3E5D1]">
                Plans are limited to your registered Program. Choose one, follow
                its payment instructions, then send your receipt for Admin
                review.
              </p>
            </div>
            <ol
              aria-label="Payment steps"
              className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1"
            >
              {[
                "Choose a plan",
                "Pay with the option shown",
                "Send proof in Chat Room",
              ].map((step, index) => (
                <li
                  key={step}
                  className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-[#E8FFD7]"
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#93DA97]/15 text-[10px] font-extrabold text-[#B8D7B5]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {subscriptions.length > 0 && (
          <section
            aria-labelledby="subscriptions-heading"
            className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-accent">
                  Current access
                </p>
                <h2
                  id="subscriptions-heading"
                  className="mt-1 font-display text-lg font-bold text-ink"
                >
                  Your subscriptions
                </h2>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-canvas px-3 py-1 text-xs font-semibold text-ink-secondary">
                {subscriptions.length}{" "}
                {subscriptions.length === 1 ? "subscription" : "subscriptions"}
              </span>
            </div>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {subscriptions.map((sub) => (
                <li
                  key={sub.id}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-surface-soft/40 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                      {sub.programCode}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-ink">
                      {sub.planName}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-surface px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide text-accent">
                    {sub.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div id="billing">
          {userLoading || (Boolean(user) && registrationsLoading) ? (
            <div
              role="status"
              className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary shadow-sm"
            >
              Loading your registered Program...
            </div>
          ) : !user ? (
            <div className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary shadow-sm">
              <p>Sign in to view plans for your registered Program.</p>
              <Link
                href="/login"
                className="mt-3 inline-flex font-bold text-accent underline underline-offset-2"
              >
                Sign in
              </Link>
            </div>
          ) : registrationsError ? (
            <div
              role="alert"
              className="rounded-[24px] border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
            >
              Your registered Program could not be loaded. Please try again
              later.
            </div>
          ) : hasMultipleRegistrations ? (
            <div
              role="alert"
              className="rounded-[24px] border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
            >
              More than one registered Program was found. Contact support before
              selecting a subscription plan.
            </div>
          ) : !registeredProgram ? (
            <div className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary shadow-sm">
              <p>Register for a Program before selecting a subscription plan.</p>
              <Link
                href="/onboarding"
                className="mt-3 inline-flex font-bold text-accent underline underline-offset-2"
              >
                Complete onboarding
              </Link>
            </div>
          ) : plansLoading ? (
            <div
              role="status"
              className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary shadow-sm"
            >
              Loading subscription plans...
            </div>
          ) : plansError ? (
            <div
              role="alert"
              className="rounded-[24px] border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
            >
              Subscription plans could not be loaded. Please try again later.
            </div>
          ) : registeredPlans.length === 0 ? (
            <div className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary shadow-sm">
              No plans are currently available for {registeredProgram.name}.
            </div>
          ) : activePlan ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <section
              aria-labelledby="plan-heading"
              className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-soft text-xs font-extrabold text-accent">
                  01
                </span>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                    Select your review pass
                  </p>
                  <h2
                    id="plan-heading"
                    className="mt-1 font-display text-lg font-bold text-ink"
                  >
                    Choose a plan
                  </h2>
                </div>
              </div>

              <label className="mt-6 block">
                <span className="mb-2 block text-xs font-semibold text-ink-secondary">
                  Select Plan
                </span>
                <select
                  value={activePlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-3 text-sm font-medium text-ink outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20"
                >
                  {registeredPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.programCode} — {p.name} (PHP {p.pricePhp} /{" "}
                      {p.durationType === "seasonal"
                        ? `until Board Exam · ${p.seasonalBoardExamDate}`
                        : `${p.durationDays}d`}
                    </option>
                  ))}
                </select>
              </label>

              <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                  Selected plan
                </p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink">
                      {activePlan.programCode} · {activePlan.name}
                    </p>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {activePlan.durationType === "seasonal"
                        ? `Until Board Exam · ${activePlan.seasonalBoardExamDate}`
                        : `${activePlan.durationDays} days`}
                    </p>
                  </div>
                  <p className="font-display text-2xl font-extrabold tracking-tight text-accent">
                    PHP {activePlan.pricePhp}
                  </p>
                </div>
                {activePlan.description && (
                  <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-sm leading-6 text-ink-secondary">
                    {activePlan.description}
                  </p>
                )}
              </div>
            </section>

            <section
              aria-labelledby="payment-heading"
              className="rounded-[24px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-soft text-xs font-extrabold text-accent">
                  02
                </span>
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                    Payment details
                  </p>
                  <h2
                    id="payment-heading"
                    className="mt-1 font-display text-lg font-bold text-ink"
                  >
                    Complete your payment
                  </h2>
                </div>
              </div>

              <div className="mt-5">
                {activePlan.paymentLink ? (
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5">
                    <p className="text-sm font-bold text-ink">
                      Payment link
                    </p>
                    <p className="mt-1 text-xs leading-5 text-ink-secondary">
                      Continue with the payment option provided for this plan.
                    </p>
                    <a
                      href={activePlan.paymentLink}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      Open payment link
                      <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                ) : activePlan.qrImageUrl ? (
                  <div className="grid gap-4 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 sm:grid-cols-[minmax(150px,0.8fr)_minmax(0,1fr)] sm:items-center sm:p-5">
                    <a
                      href={activePlan.qrImageUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="View QR code"
                      className="mx-auto block rounded-2xl border border-[var(--border-subtle)] bg-white p-3 transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <Image
                        src={activePlan.qrImageUrl}
                        alt={`${activePlan.name} payment QR code`}
                        width={160}
                        height={160}
                        unoptimized
                        className="h-36 w-36 rounded-xl object-contain sm:h-40 sm:w-40"
                      />
                    </a>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink">
                        Scan to pay
                      </p>
                      <p className="mt-1 text-xs leading-5 text-ink-secondary">
                        Use the QR code with your selected plan.
                      </p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <a
                          href={activePlan.qrImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-bold text-accent transition hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          View QR image
                        </a>
                        <a
                          href={
                            activePlan.qrImageDownloadUrl ??
                            activePlan.qrImageUrl
                          }
                          download
                          className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-bold text-accent transition hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Download QR code
                        </a>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p
                    role="alert"
                    className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
                  >
                    Payment instructions are unavailable for this plan.
                  </p>
                )}
              </div>

            </section>
          </div>
          ) : null}
        </div>

        <section
          id="support-chat"
          aria-labelledby="support-chat-heading"
          className="flex flex-col gap-4 rounded-[24px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-soft text-xs font-extrabold text-accent">
              03
            </span>
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                After payment
              </p>
              <h2
                id="support-chat-heading"
                className="mt-1 font-display text-lg font-bold text-ink"
              >
                Submit your payment proof
              </h2>
              <p className="mt-2 text-sm leading-6 text-ink-secondary">
                Send your receipt for Admin review in{" "}
                <Link
                  href="/chat?channel=billing"
                  className="font-semibold text-accent underline underline-offset-2"
                >
                  #billing-support in Chat Room
                </Link>
                .
              </p>
              <p className="mt-2 text-xs leading-5 text-ink-muted">
                Upload PNG, JPEG, or WebP payment proofs (max 5 MB).
              </p>
            </div>
          </div>
          <Link
            href="/chat?channel=billing"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Open billing support
            <span aria-hidden="true">→</span>
          </Link>
        </section>
      </div>
    </WorkspaceShell>
  );
}
