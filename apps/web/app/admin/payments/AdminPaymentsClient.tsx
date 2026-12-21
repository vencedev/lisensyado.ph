"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

const PLAN_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
type SubscriptionPlan = components["schemas"]["SubscriptionPlanDto"];

function getApiErrorMessage(result: unknown, fallback: string): string {
  if (typeof result === "object" && result !== null) {
    const error = "error" in result ? result.error : result;
    const response =
      "response" in result && result.response instanceof Response
        ? result.response
        : null;
    if (typeof error === "object" && error !== null && "message" in error) {
      if (typeof error.message === "string" && error.message.trim()) {
        return error.message;
      }
      if (
        Array.isArray(error.message) &&
        error.message.every((item) => typeof item === "string")
      ) {
        return error.message.join(" ");
      }
    }
    if (response) {
      return `${fallback} (HTTP ${response.status})`;
    }
  }
  return fallback;
}

export default function AdminPaymentsClient() {
  const queryClient = useQueryClient();
  const planFormRef = useRef<HTMLFormElement>(null);
  const createPlanButtonRef = useRef<HTMLButtonElement>(null);
  const closePlanDialogRef = useRef<HTMLButtonElement>(null);
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [planForm, setPlanForm] = useState({
    programId: "",
    name: "",
    description: "",
    pricePhp: "",
    durationDays: "",
    paymentLink: "",
  });
  const [paymentMethod, setPaymentMethod] = useState<"link" | "image">("link");
  const [durationType, setDurationType] = useState<"fixed" | "seasonal">(
    "fixed",
  );
  const [paymentImage, setPaymentImage] = useState<File | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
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
  const canViewProofs =
    canReview || capabilities.includes("payments.view_proofs");
  const canManagePlans = capabilities.includes("payments.manage_plans");

  const {
    data: proofs = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["payments", "admin", "proofs"],
    enabled: Boolean(portalAccess) && canViewProofs,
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

  const programsQuery = useQuery({
    queryKey: ["programs"],
    enabled: canManagePlans,
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error || !res.data) throw new Error("Unable to load Programs");
      return res.data;
    },
  });
  const selectedProgramId =
    planForm.programId || programsQuery.data?.[0]?.id || "";
  const boardExamDateQuery = useQuery({
    queryKey: ["admin", "payments", "board-exam-date", selectedProgramId],
    enabled:
      isCreatePlanOpen &&
      durationType === "seasonal" &&
      Boolean(selectedProgramId),
    queryFn: async () => {
      const res = await api.GET(
        "/admin/payments/programs/{programId}/board-exam-date",
        { params: { path: { programId: selectedProgramId } } },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to load the Board Exam date");
      }
      return res.data.boardExamDate;
    },
  });

  const plansQuery = useQuery({
    queryKey: ["payments", "plans"],
    enabled: canManagePlans,
    queryFn: async () => {
      const res = await api.GET("/payments/plans");
      if (res.error || !res.data) {
        throw new Error("Unable to load subscription plans");
      }
      return res.data;
    },
  });

  const savePlan = useMutation({
    mutationFn: async () => {
      const programId = planForm.programId || programsQuery.data?.[0]?.id;
      if (!programId) throw new Error("Select a Program");

      let imageObjectKey: string | undefined;
      if (paymentMethod === "image") {
        if (!paymentImage && (!editingPlan || !editingPlan.qrImageUrl)) {
          throw new Error("Choose a payment image");
        }
        if (paymentImage) {
          const contentType = PLAN_IMAGE_TYPES.find(
            (type) => type === paymentImage.type,
          );
          if (!contentType) {
            throw new Error("Choose a PNG, JPEG, or WebP payment image");
          }
          if (paymentImage.size < 1) {
            throw new Error("Choose a non-empty payment image");
          }

          const uploadUrlRes = await api.POST(
            "/payments/admin/plans/image-upload-url",
            {
              body: {
                contentType,
                contentLength: paymentImage.size,
              },
            },
          );
          if (uploadUrlRes.error || !uploadUrlRes.data) {
            throw new Error("Unable to prepare the payment image upload");
          }
          const uploadRes = await fetch(uploadUrlRes.data.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": contentType },
            body: paymentImage,
          });
          if (!uploadRes.ok) throw new Error("Payment image upload failed");
          imageObjectKey = uploadUrlRes.data.objectKey;
        }
      }

      const details = {
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        pricePhp: Number(planForm.pricePhp),
        durationType,
        ...(durationType === "fixed"
          ? { durationDays: Number(planForm.durationDays) }
          : {}),
      };
      const res = editingPlan
        ? await api.PATCH("/admin/payments/plans/{planId}", {
            params: { path: { planId: editingPlan.id } },
            body: {
              ...details,
              programId,
              paymentMethod,
              ...(paymentMethod === "link"
                ? { paymentLink: planForm.paymentLink.trim() }
                : imageObjectKey
                  ? { imageObjectKey }
                  : {}),
            },
          })
        : await api.POST("/admin/payments/plans", {
            body: {
              programId,
              ...details,
              ...(paymentMethod === "link"
                ? { paymentLink: planForm.paymentLink.trim() }
                : { imageObjectKey }),
            },
          });
      if (!res.response.ok || !res.data) {
        throw new Error(
          getApiErrorMessage(
            res,
            `Unable to ${editingPlan ? "update" : "create"} the subscription plan`,
          ),
        );
      }
      return res.data;
    },
    onSuccess: (plan) => {
      setPlanNotice(`${plan.name} ${editingPlan ? "updated" : "created"}.`);
      setPlanForm({
        programId: "",
        name: "",
        description: "",
        pricePhp: "",
        durationDays: "",
        paymentLink: "",
      });
      setPaymentMethod("link");
      setDurationType("fixed");
      setPaymentImage(null);
      setEditingPlan(null);
      setWizardStep(1);
      planFormRef.current?.reset();
      setIsCreatePlanOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["payments", "plans"] });
    },
  });

  const deletePlan = useMutation({
    mutationFn: async (planId: string) => {
      const res = await api.DELETE("/admin/payments/plans/{planId}", {
        params: { path: { planId } },
      });
      if (!res.response.ok) {
        throw new Error(
          getApiErrorMessage(
            res,
            "Unable to delete the subscription plan",
          ),
        );
      }
    },
    onSuccess: () => {
      setPlanNotice("Subscription plan deleted.");
      void queryClient.invalidateQueries({ queryKey: ["payments", "plans"] });
    },
  });

  useEffect(() => {
    if (!isCreatePlanOpen) return;
    const createPlanButton = createPlanButtonRef.current;
    closePlanDialogRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savePlan.isPending) {
        setIsCreatePlanOpen(false);
        setEditingPlan(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      createPlanButton?.focus();
    };
  }, [savePlan.isPending, isCreatePlanOpen]);

  function submitPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPlanNotice(null);
    if (wizardStep < 3) {
      if (
        wizardStep === 2 &&
        durationType === "seasonal" &&
        !boardExamDateQuery.data
      ) {
        return;
      }
      setWizardStep((step) => (step === 1 ? 2 : 3));
      return;
    }
    savePlan.mutate();
  }

  function openEditPlan(plan: SubscriptionPlan) {
    setEditingPlan(plan);
    setPlanNotice(null);
    setWizardStep(1);
    setPlanForm({
      programId: plan.programId,
      name: plan.name,
      description: plan.description,
      pricePhp: String(plan.pricePhp),
      durationDays: plan.durationDays === null ? "" : String(plan.durationDays),
      paymentLink: plan.paymentLink ?? "",
    });
    setPaymentMethod(plan.paymentLink ? "link" : "image");
    setDurationType(plan.durationType);
    setPaymentImage(null);
    setIsCreatePlanOpen(true);
  }

  return (
    <div className="space-y-6">
      {canManagePlans && (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-lg font-bold text-ink">
                Subscription Plans
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Create a Program plan with a payment link or QR image. Payment
                Proofs still require Admin review.
              </p>
            </div>
            <button
              ref={createPlanButtonRef}
              type="button"
              onClick={() => {
                setPlanNotice(null);
                setEditingPlan(null);
                setPlanForm({
                  programId: "",
                  name: "",
                  description: "",
                  pricePhp: "",
                  durationDays: "",
                  paymentLink: "",
                });
                setPaymentMethod("link");
                setDurationType("fixed");
                setPaymentImage(null);
                setWizardStep(1);
                setIsCreatePlanOpen(true);
              }}
              className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white"
            >
              Create a Subscription
            </button>
          </div>
          {planNotice && (
            <p role="status" className="mt-4 text-sm text-green-700">
              {planNotice}
            </p>
          )}
          {deletePlan.isError && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {deletePlan.error.message}
            </p>
          )}

          {isCreatePlanOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-subscription-title"
              onClick={(event) => {
                if (
                  event.target === event.currentTarget &&
                  !savePlan.isPending
                ) {
                  setIsCreatePlanOpen(false);
                  setEditingPlan(null);
                }
              }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
            >
              <section className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2
                      id="create-subscription-title"
                      className="font-display text-xl font-bold text-ink"
                    >
                      {editingPlan
                        ? "Edit Subscription Plan"
                        : "Create a Subscription"}
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      Step {wizardStep} of 3 ·{" "}
                      {wizardStep === 1
                        ? "Plan details"
                        : wizardStep === 2
                          ? "Duration and payment"
                          : "Review"}
                    </p>
                  </div>
                  <button
                    ref={closePlanDialogRef}
                    type="button"
                    disabled={savePlan.isPending}
                    onClick={() => {
                      setIsCreatePlanOpen(false);
                      setEditingPlan(null);
                    }}
                    aria-label="Close subscription form"
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm text-ink-secondary hover:bg-canvas disabled:opacity-50"
                  >
                    ✕
                  </button>
                </div>
                <form
                  ref={planFormRef}
                  onSubmit={submitPlan}
                  className="space-y-5"
                >
                  {wizardStep === 1 && (
                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="space-y-1 text-xs font-semibold text-ink">
                        Program
                        <select
                          required
                          disabled={Boolean(editingPlan)}
                          value={selectedProgramId}
                          onChange={(event) =>
                            setPlanForm({
                              ...planForm,
                              programId: event.currentTarget.value,
                            })
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        >
                          {programsQuery.data?.map((program) => (
                            <option key={program.id} value={program.id}>
                              {program.code} · {program.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 text-xs font-semibold text-ink">
                        Plan name
                        <input
                          required
                          minLength={2}
                          maxLength={80}
                          value={planForm.name}
                          onChange={(event) =>
                            setPlanForm({
                              ...planForm,
                              name: event.currentTarget.value,
                            })
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-semibold text-ink md:col-span-2">
                        Description
                        <textarea
                          required
                          maxLength={500}
                          value={planForm.description}
                          onChange={(event) =>
                            setPlanForm({
                              ...planForm,
                              description: event.currentTarget.value,
                            })
                          }
                          rows={3}
                          className="w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-semibold text-ink">
                        Price (PHP)
                        <input
                          required
                          type="number"
                          min={0}
                          step={1}
                          value={planForm.pricePhp}
                          onChange={(event) =>
                            setPlanForm({
                              ...planForm,
                              pricePhp: event.currentTarget.value,
                            })
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        />
                      </label>
                      {programsQuery.isError && (
                        <p role="alert" className="text-sm text-red-700">
                          Programs could not be loaded.
                        </p>
                      )}
                      {programsQuery.data?.length === 0 && (
                        <p role="alert" className="text-sm text-red-700">
                          Create a Program before adding a subscription plan.
                        </p>
                      )}
                    </div>
                  )}

                  {wizardStep === 2 && (
                    <div className="grid gap-4 md:grid-cols-2">
                      <label className="space-y-1 text-xs font-semibold text-ink">
                        Plan duration
                        <select
                          value={durationType}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            if (value === "fixed" || value === "seasonal") {
                              setDurationType(value);
                            }
                          }}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        >
                          <option value="fixed">Fixed duration</option>
                          <option value="seasonal">Until the Board Exam</option>
                        </select>
                      </label>
                      {durationType === "fixed" ? (
                        <label className="space-y-1 text-xs font-semibold text-ink">
                          Duration (days)
                          <input
                            required
                            type="number"
                            min={1}
                            step={1}
                            value={planForm.durationDays}
                            onChange={(event) =>
                              setPlanForm({
                                ...planForm,
                                durationDays: event.currentTarget.value,
                              })
                            }
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                          />
                        </label>
                      ) : (
                        <div
                          className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 text-sm text-ink-secondary md:col-span-2"
                          aria-live="polite"
                        >
                          {boardExamDateQuery.isLoading ? (
                            "Loading the current Board Exam date..."
                          ) : boardExamDateQuery.isError ? (
                            <span role="alert" className="text-red-700">
                              The Board Exam date could not be loaded. Try again
                              or choose a fixed duration.
                            </span>
                          ) : boardExamDateQuery.data ? (
                            <>
                              This plan will end at the end of{" "}
                              <strong className="text-ink">
                                {new Date(
                                  `${boardExamDateQuery.data}T00:00:00`,
                                ).toLocaleDateString()}
                              </strong>{" "}
                              (the current Program Board Exam date).
                            </>
                          ) : (
                            <span role="alert" className="text-red-700">
                              No current Board Exam date is set for this
                              Program. Set one before creating a seasonal plan.
                            </span>
                          )}
                        </div>
                      )}

                      <label className="space-y-1 text-xs font-semibold text-ink">
                        Payment method
                        <select
                          value={paymentMethod}
                          onChange={(event) => {
                            const method = event.currentTarget.value;
                            if (method === "link" || method === "image") {
                              setPaymentMethod(method);
                            }
                            setPaymentImage(null);
                            setPlanNotice(null);
                          }}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                        >
                          <option value="link">Payment link</option>
                          <option value="image">QR payment image</option>
                        </select>
                      </label>
                      {paymentMethod === "link" ? (
                        <label className="space-y-1 text-xs font-semibold text-ink">
                          HTTPS payment link
                          <input
                            required
                            type="url"
                            value={planForm.paymentLink}
                            onChange={(event) =>
                              setPlanForm({
                                ...planForm,
                                paymentLink: event.currentTarget.value,
                              })
                            }
                            placeholder="https://..."
                            className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm"
                          />
                        </label>
                      ) : (
                        <label className="space-y-1 text-xs font-semibold text-ink">
                          Payment image (PNG, JPEG, or WebP)
                          <input
                            required={!editingPlan || !editingPlan.qrImageUrl}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(event) =>
                              setPaymentImage(
                                event.currentTarget.files?.[0] ?? null,
                              )
                            }
                            className="block w-full text-sm text-ink-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-canvas file:px-3 file:py-2"
                          />
                        </label>
                      )}
                    </div>
                  )}

                  {wizardStep === 3 && (
                    <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
                      <h3 className="font-semibold text-ink">Plan preview</h3>
                      <dl className="grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Program
                          </dt>
                          <dd className="text-ink">
                            {
                              programsQuery.data?.find(
                                (program) => program.id === selectedProgramId,
                              )?.name
                            }
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Plan name
                          </dt>
                          <dd className="text-ink">{planForm.name}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Price
                          </dt>
                          <dd className="text-ink">PHP {planForm.pricePhp}</dd>
                        </div>
                        <div>
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Duration
                          </dt>
                          <dd className="text-ink">
                            {durationType === "fixed"
                              ? `${planForm.durationDays} days`
                              : `Until Board Exam · ${boardExamDateQuery.data}`}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Description
                          </dt>
                          <dd className="whitespace-pre-wrap text-ink">
                            {planForm.description}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs font-semibold text-ink-secondary">
                            Payment
                          </dt>
                          <dd className="break-all text-ink">
                            {paymentMethod === "link"
                              ? planForm.paymentLink
                              : (paymentImage?.name ??
                                (editingPlan?.qrImageUrl
                                  ? "Current QR image (unchanged)"
                                  : "No image selected"))}
                          </dd>
                        </div>
                      </dl>
                      {savePlan.isError && (
                        <p role="alert" className="text-sm text-red-700">
                          {savePlan.error.message}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        if (wizardStep === 1) {
                          setIsCreatePlanOpen(false);
                        } else {
                          setWizardStep((step) => (step === 3 ? 2 : 1));
                        }
                      }}
                      disabled={savePlan.isPending}
                      className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-semibold text-ink disabled:opacity-50"
                    >
                      {wizardStep === 1 ? "Cancel" : "Back"}
                    </button>
                    {wizardStep < 3 ? (
                      <button
                        type="submit"
                        disabled={
                          savePlan.isPending ||
                          programsQuery.isLoading ||
                          programsQuery.isError ||
                          programsQuery.data?.length === 0 ||
                          (wizardStep === 2 &&
                            durationType === "seasonal" &&
                            (boardExamDateQuery.isLoading ||
                              boardExamDateQuery.isError ||
                              !boardExamDateQuery.data))
                        }
                        className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                      >
                        Continue
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={savePlan.isPending}
                        className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {savePlan.isPending
                          ? editingPlan
                            ? "Saving changes..."
                            : "Creating plan..."
                          : editingPlan
                            ? "Save changes"
                            : "Create plan"}
                      </button>
                    )}
                  </div>
                </form>
              </section>
            </div>
          )}

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
            <h2 className="font-semibold text-ink">Active plans</h2>
            {plansQuery.isLoading ? (
              <p className="mt-2 text-sm text-ink-secondary">
                Loading subscription plans...
              </p>
            ) : plansQuery.isError ? (
              <p role="alert" className="mt-2 text-sm text-red-700">
                Subscription plans could not be loaded.
              </p>
            ) : plansQuery.data?.length ? (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                {plansQuery.data.map((plan) => (
                  <li
                    key={plan.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {plan.programCode} · {plan.name} · PHP {plan.pricePhp} ·{" "}
                        {plan.durationType === "seasonal"
                          ? `Until Board Exam · ${plan.seasonalBoardExamDate}`
                          : `${plan.durationDays} days`}
                      </p>
                      {plan.description && (
                        <p className="mt-1 text-xs text-ink-secondary">
                          {plan.description}
                        </p>
                      )}
                    </div>
                    {plan.paymentLink ? (
                      <a
                        href={plan.paymentLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Open payment link
                      </a>
                    ) : plan.qrImageUrl ? (
                      <img
                        src={plan.qrImageUrl}
                        alt={`${plan.name} payment QR`}
                        className="h-16 w-16 rounded-lg border border-[var(--border-subtle)] bg-white object-contain p-1"
                      />
                    ) : (
                      <span className="text-xs text-red-700">
                        Payment instructions missing
                      </span>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditPlan(plan)}
                        disabled={savePlan.isPending || deletePlan.isPending}
                        className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete "${plan.name}" from active subscription offers? Existing subscriptions and payment records will be preserved.`,
                            )
                          ) {
                            deletePlan.mutate(plan.id);
                          }
                        }}
                        disabled={savePlan.isPending || deletePlan.isPending}
                        className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        {deletePlan.isPending ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-secondary">
                No active subscription plans yet.
              </p>
            )}
          </div>
        </section>
      )}

      {canViewProofs && (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
          <h1 className="font-display text-lg font-bold text-ink">
            Payment Proof Queue
          </h1>
          {isLoading ? (
            <p className="text-xs text-ink-secondary">
              Loading payment proofs...
            </p>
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
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-xs"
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
                        className="cursor-pointer rounded-xl bg-accent px-3 py-1.5 font-semibold text-white"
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
                        className="cursor-pointer rounded-xl border border-red-300 px-3 py-1.5 font-semibold text-red-700"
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
        </section>
      )}
    </div>
  );
}
