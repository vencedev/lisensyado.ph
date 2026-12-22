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

  const [step, setStep] = useState<"program" | "planner" | "readiness">("program");
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [targetExamDate, setTargetExamDate] = useState("2027-04-20");
  const [dailyMinutes, setDailyMinutes] = useState("90");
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["programs", "registrations"] }),
      ]);
      setStep("planner");
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Failed to save setup");
    },
  });

  const plannerSetupMutation = useMutation({
    mutationFn: async () => {
      const pid = selectedProgramId ?? registrations[0]?.programId;
      if (!pid) throw new Error("Program not found");
      const res = await api.POST("/planner/programs/{programId}/setup", {
        params: { path: { programId: pid } },
        body: {
          dailyMinutes: Number(dailyMinutes) || 90,
          studyMethod: "chop_suey",
          studyTechnique: "pomodoro",
          pomodoroFocusMinutes: 25,
          pomodoroShortBreakMinutes: 5,
          pomodoroLongBreakMinutes: 15,
          pomodoroCyclesBeforeLongBreak: 4,
        },
      });
      if (res.error) throw new Error("Failed to save planner setup");
    },
    onSuccess: () => {
      setStep("readiness");
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Failed to save planner setup");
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
              Choose your licensure program and target exam schedule.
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
                Optional · Step 1 of 2
              </p>
              <h2 className="mt-1 text-lg font-extrabold text-ink">
                Set Up Your Study Planner
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Choose a daily study target to generate an initial 7-day schedule. You can skip and resume anytime at /planner.
              </p>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-ink">Daily study target (minutes)</span>
              <input
                type="number"
                min={30}
                max={600}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <button
              type="button"
              disabled={plannerSetupMutation.isPending}
              onClick={() => {
                setError(null);
                plannerSetupMutation.mutate();
              }}
              style={{ backgroundColor: theme.accent }}
              className="w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            >
              {plannerSetupMutation.isPending
                ? "Generating schedule..."
                : "Save & generate schedule"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep("readiness");
              }}
              className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink-secondary cursor-pointer"
            >
              Skip for now
            </button>
          </div>
        )}

        {step === "readiness" && (
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Optional · Step 2 of 2
              </p>
              <h2 className="mt-1 text-lg font-extrabold text-ink">
                Take a Readiness Check
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Take a baseline diagnostic exam to identify subjects that need review first. Optional and resumable anytime at /readiness.
              </p>
            </div>
            <Link
              href="/readiness?returnTo=/"
              style={{ backgroundColor: theme.accent }}
              className="block w-full rounded-xl px-4 py-2.5 text-center text-sm font-bold text-white"
            >
              Open Readiness Check
            </Link>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink-secondary cursor-pointer"
            >
              Skip & go to Dashboard
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
