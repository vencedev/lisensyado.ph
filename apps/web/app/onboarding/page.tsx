"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AwardIcon } from "pulsoicon-react";
import { useEffect, useState, type FormEvent } from "react";
import { OnboardingSelector } from "@/components/courses/OnboardingSelector";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const theme = THEMES.light;

  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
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
    if (!regsLoading && registrations.length > 0 && user.targetExamDate) {
      router.replace("/");
    }
  }, [userLoading, regsLoading, user, registrations.length, router]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (selectedProgramIds.length === 0) {
        throw new Error("Please select at least one program");
      }
      const res = await api.POST("/programs/onboarding", {
        body: { programIds: selectedProgramIds, targetExamDate },
      });
      if (res.error) throw new Error("Failed to save program registration");
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["auth", "me"] }),
        queryClient.invalidateQueries({ queryKey: ["programs", "registrations"] }),
      ]);
      router.replace("/");
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Failed to save setup");
    },
  });

  function toggleProgram(id: string) {
    setSelectedProgramIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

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
              Choose your licensure program(s) and target exam schedule.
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

        <form onSubmit={onSubmit} className="space-y-5">
          <OnboardingSelector
            selectedProgramIds={selectedProgramIds}
            onToggleProgram={toggleProgram}
            targetExamDate={targetExamDate}
            onChangeExamDate={setTargetExamDate}
          />
          <button
            type="submit"
            disabled={submitMutation.isPending}
            style={{ backgroundColor: theme.accent }}
            className="w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
          >
            {submitMutation.isPending ? "Saving..." : "Continue to Dashboard"}
          </button>
        </form>
      </div>
    </main>
  );
}
