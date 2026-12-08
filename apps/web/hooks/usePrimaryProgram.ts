"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function usePrimaryProgram() {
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

  const primaryProgram = registrations[0] ?? null;
  const programId = primaryProgram?.programId ?? "";

  const overviewQuery = useQuery({
    queryKey: ["learning", "overview", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/learning/programs/{programId}/overview", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) {
        throw new Error("Sign in to access program learning");
      }
      return res.data;
    },
  });

  return {
    user,
    primaryProgram,
    programId,
    isLoading: userLoading || regsLoading || overviewQuery.isLoading,
    isError: overviewQuery.isError,
    overview: overviewQuery.data ?? null,
  };
}
