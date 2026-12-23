"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AwardIcon } from "pulsoicon-react";
import { useState, type FormEvent } from "react";
import { useEffect } from "react";
import Link from "next/link";
import { OnboardingSelector } from "@/components/courses/OnboardingSelector";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const theme = THEMES.light;

  const [step, setStep] = useState<"program" | "planner">("program");
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [targetExamDate, setTargetExamDate] = useState("2027-04-20");
  const [error, setError] = useState<string | null>(null);

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const { data: registrations = [], isLoading: regsLoading } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user && user.role !== "admin"),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      return res.data ?? [];
    },
  });

  useEffect(() => {
    if (userLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role === "admin") {
      router.replace("/admin/payments");
      return;
    }
    if (!regsLoading && registrations.length > 0 && user.targetExamDate && step === "program") {
      router.replace("/");
    }
  }, [userLoading, regsLoading, user, registrations.length, step, router]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProgramId) {
        throw new Error("Please select a program");
      }
      const res = await api.POST("/programs/onboarding", {
        body: { programIds: [selectedProgramId], targetExamDate },
      });
      if (res.error) throw new Error("Failed to save program registration");
    },
    onSuccess: async () => {
      setStep("planner");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["programs", "registrations"] }),
      ]);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Failed to save setup");
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    submitMutation.mutate();
  }

  if (userLoading || !user || user.role === "admin") {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-ink-secondary">Loading...</p>
      </main>
    );
  }

  return (
    <main
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        backgroundColor: theme.canvas,
        backgroundImage:
          "radial-gradient(rgba(62, 95, 68, 0.11) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
        color: theme.textPrimary,
      }}
      className="min-h-screen flex items-center justify-center p-5"
    >
      <div
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        }}
        className="w-full max-w-lg rounded-[28px] border p-7 sm:p-9 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="h-9 w-9 rounded-xl text-white flex items-center justify-center"
            style={{ backgroundColor: theme.accent }}
          >
            <AwardIcon size={18} />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-ink">
              Complete Your Registration
            </h1>
            <p className="text-xs text-ink-secondary">
              {step === "program"
                ? "Choose your licensure program and target exam schedule."
                : "Your program is set. Choose what you would like to do next."}
            </p>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 border border-red-200"
          >
            {error}
          </p>
        )}

        {step === "program" && (
          <form onSubmit={onSubmit} className="space-y-5">
            <OnboardingSelector
              selectedProgramId={selectedProgramId}
              onSelectProgram={setSelectedProgramId}
              targetExamDate={targetExamDate}
              onChangeExamDate={setTargetExamDate}
            />
            <button
              type="submit"
              disabled={submitMutation.isPending}
              style={{ backgroundColor: theme.accent }}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {submitMutation.isPending ? "Saving..." : "Continue"}
            </button>
          </form>
        )}

        {step === "planner" && (
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Optional next step
              </p>
              <h2 className="mt-1 text-lg font-extrabold text-ink">
                Your Study Planner
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Your planner starts with these settings. You can change them
                anytime in the Study Planner.
              </p>
            </div>
            <dl className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-canvas p-4">
              <div>
                <dt className="text-xs font-bold text-ink-secondary">
                  Study Method
                </dt>
                <dd className="mt-1 text-sm font-bold text-ink">Chop suey</dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-ink-secondary">
                  Study Technique
                </dt>
                <dd className="mt-1 text-sm font-bold text-ink">Pomodoro</dd>
              </div>
            </dl>
            <Link
              href="/planner"
              style={{ backgroundColor: theme.accent }}
              className="block w-full rounded-xl px-4 py-2.5 text-center text-sm font-bold text-white"
            >
              Go to Study Planner
            </Link>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink-secondary cursor-pointer"
            >
              Skip for now
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
