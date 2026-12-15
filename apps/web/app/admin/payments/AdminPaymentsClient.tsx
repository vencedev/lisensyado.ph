"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export default function AdminPaymentsClient() {
  const queryClient = useQueryClient();
  const { data: portalAccess } = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load portal access");
      return res.data;
    },
  });
  const capabilities = portalAccess?.capabilities ?? [];
  const canReview = capabilities.includes("payments.review_proofs");

  const {
    data: proofs = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["payments", "admin", "proofs"],
    enabled: Boolean(portalAccess),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.GET("/payments/admin/proofs");
      if (res.error) throw new Error("Unable to load Payment Proofs");
      return res.data ?? [];
    },
  });

  const reviewProof = useMutation({
    mutationFn: async ({
      proofId,
      decision,
    }: {
      proofId: string;
      decision: "approve" | "reject";
    }) => {
      const res = await api.POST("/payments/admin/proofs/{proofId}/decision", {
        params: { path: { proofId } },
        body: { decision },
      });
      if (res.error) throw new Error("Decision failed");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["payments", "admin", "proofs"],
      });
    },
  });

  return (
    <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4">
      <h1 className="font-display text-lg font-bold text-ink">
        Payment Proof Queue
      </h1>
      {isLoading ? (
        <p className="text-xs text-ink-secondary">Loading payment proofs...</p>
      ) : isError ? (
        <p role="alert" className="text-xs text-red-700">
          Payment Proofs could not be loaded. Refresh and try again.
        </p>
      ) : proofs.length === 0 ? (
        <p className="text-xs text-ink-secondary">No payment proofs yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {proofs.map((proof) => (
            <div
              key={proof.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-3 text-xs"
            >
              <div className="flex justify-between">
                <span className="font-semibold text-ink">
                  {proof.userName} ({proof.userEmail})
                </span>
                <span className="font-semibold uppercase text-accent">
                  {proof.status}
                </span>
              </div>
              <p className="text-ink-secondary">
                {proof.planName} · PHP {proof.pricePhp}
              </p>
              {proof.imageUrl && (
                <a href={proof.imageUrl} target="_blank" rel="noreferrer">
                  <img
                    src={proof.imageUrl}
                    alt="Submitted receipt"
                    className="max-h-44 rounded-xl border border-[var(--border-subtle)] object-contain"
                  />
                </a>
              )}
              {canReview && proof.status === "pending" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={reviewProof.isPending}
                    onClick={() =>
                      reviewProof.mutate({
                        proofId: proof.id,
                        decision: "approve",
                      })
                    }
                    className="rounded-xl bg-accent px-3 py-1.5 font-semibold text-white cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={reviewProof.isPending}
                    onClick={() =>
                      reviewProof.mutate({
                        proofId: proof.id,
                        decision: "reject",
                      })
                    }
                    className="rounded-xl border border-red-300 px-3 py-1.5 font-semibold text-red-700 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              )}
              {reviewProof.isError && (
                <p role="alert" className="text-xs text-red-700">
                  {reviewProof.error.message}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
