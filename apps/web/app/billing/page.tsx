"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_PROOF_IMAGE_SIZE = 5 * 1024 * 1024;

export default function BillingPage() {
  const queryClient = useQueryClient();
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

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

  const { data: thread } = useQuery({
    queryKey: ["payments", "support-chat"],
    enabled: Boolean(user),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.GET("/payments/support-chat");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const sendMessage = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/payments/support-chat/messages", {
        body: { body: messageText },
      });
      if (res.error) throw new Error("Failed to send message");
    },
    onSuccess: () => {
      setMessageText("");
      void queryClient.invalidateQueries({
        queryKey: ["payments", "support-chat"],
      });
    },
  });

  const submitProof = useMutation({
    mutationFn: async () => {
      if (!proofFile || !activePlanId) {
        throw new Error("Select a plan and image file first");
      }
      if (!ALLOWED_TYPES.has(proofFile.type)) {
        throw new Error("Only PNG, JPEG, or WebP images are supported");
      }
      if (proofFile.size < 1 || proofFile.size > MAX_PROOF_IMAGE_SIZE) {
        throw new Error("Payment proofs must be 5 MB or smaller");
      }
      const urlRes = await api.POST("/payments/support-chat/proof-upload-url", {
        body: {
          contentType: proofFile.type as
            "image/png" | "image/jpeg" | "image/webp",
          contentLength: proofFile.size,
        },
      });
      if (urlRes.error || !urlRes.data) {
        throw new Error("Unable to request upload URL");
      }
      const putRes = await fetch(urlRes.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": proofFile.type },
        body: proofFile,
      });
      if (!putRes.ok) {
        throw new Error("Direct upload to storage failed");
      }
      const submitRes = await api.POST("/payments/support-chat/proofs", {
        body: {
          planId: activePlanId,
          objectKey: urlRes.data.objectKey,
          note: proofNote || undefined,
        },
      });
      if (submitRes.error) {
        throw new Error("Failed to submit payment proof");
      }
    },
    onSuccess: () => {
      setProofFile(null);
      setProofNote("");
      setUploadError(null);
      void queryClient.invalidateQueries({
        queryKey: ["payments", "support-chat"],
      });
    },
    onError: (err) => {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    },
  });

  function onSendMessage(e: FormEvent) {
    e.preventDefault();
    if (!messageText.trim()) return;
    sendMessage.mutate();
  }

  return (
    <WorkspaceShell
      title="Billing & Support Chat"
      headerRight={
        <Link
          href="/"
          className="text-xs font-semibold text-accent hover:underline"
        >
          ← Programs
        </Link>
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
                    After paying, upload your receipt in your{" "}
                    <strong>Support Chat</strong> for Admin review.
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
          className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm flex flex-col gap-4"
        >
          <h2 className="font-display text-lg font-bold text-ink">
            Personal Support Chat
          </h2>

          {!user ? (
            <p className="text-sm text-ink-secondary">
              Please{" "}
              <Link
                href="/login"
                className="text-accent font-semibold underline"
              >
                sign in
              </Link>{" "}
              to upload payment proofs and chat with an Admin.
            </p>
          ) : (
            <>
              <div className="flex-1 min-h-56 max-h-80 overflow-y-auto space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
                {thread?.messages.length === 0 && (
                  <p className="text-xs text-ink-muted">
                    No messages yet. Upload your QR payment proof or ask a
                    question below.
                  </p>
                )}
                {thread?.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl p-3 text-xs space-y-2 max-w-[85%] ${
                      m.senderRole === "admin"
                        ? "bg-surface-soft text-ink mr-auto"
                        : "bg-surface border border-[var(--border-subtle)] text-ink ml-auto"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-semibold uppercase">
                        {m.senderRole}
                      </span>
                      {m.proofStatus && (
                        <span className="rounded-full bg-canvas px-2 py-0.5 font-semibold text-accent uppercase">
                          {m.proofStatus}
                        </span>
                      )}
                    </div>
                    <p>{m.body}</p>
                    {m.proofImageUrl && (
                      <a
                        href={m.proofImageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block"
                      >
                        <img
                          src={m.proofImageUrl}
                          alt="Payment proof"
                          className="max-h-36 rounded-xl border border-[var(--border-subtle)] object-contain"
                        />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2.5">
                <p className="text-xs font-semibold text-ink">
                  Submit Payment Proof
                </p>
                {uploadError && (
                  <p role="alert" className="text-xs text-red-700">
                    {uploadError}
                  </p>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-ink-secondary"
                />
                <p className="text-[11px] text-ink-muted">
                  PNG, JPEG, or WebP; maximum 5 MB.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Reference number or note (optional)"
                    value={proofNote}
                    onChange={(e) => setProofNote(e.target.value)}
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={!proofFile || submitProof.isPending}
                    onClick={() => submitProof.mutate()}
                    className="rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {submitProof.isPending ? "Uploading..." : "Send proof"}
                  </button>
                </div>
              </div>

              <form onSubmit={onSendMessage} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Write a message..."
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={!messageText.trim() || sendMessage.isPending}
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </WorkspaceShell>
  );
}
