"use client";

import { useQuery } from "@tanstack/react-query";
import { usePreviewProgramId } from "@/lib/active-portal";
import { api } from "@/lib/api";

export function usePrimaryProgram() {
  const previewProgramId = usePreviewProgramId();

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const { data: portalAccess } = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const isStaffOrAdmin =
    user?.role === "admin" || (portalAccess?.staffRoles.length ?? 0) > 0;

  const { data: registrations = [], isLoading: regsLoading } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      return res.data ?? [];
    },
  });

  const { data: allPrograms = [], isLoading: programsLoading } = useQuery({
    queryKey: ["programs", "catalog"],
    enabled: Boolean(user && isStaffOrAdmin && registrations.length === 0),
    queryFn: async () => {
      const res = await api.GET("/programs");
      return res.data ?? [];
    },
  });

  const registeredProgram = registrations[0] ?? null;
  const activePrograms = allPrograms;
  const staffScopedIds = new Set(
    (portalAccess?.staffRoles ?? []).flatMap((role) =>
      role.programScope === "selected" ? role.programIds : [],
    ),
  );
  const previewCandidate =
    activePrograms.find((program) => program.id === previewProgramId) ??
    (staffScopedIds.size > 0
      ? activePrograms.find((program) => staffScopedIds.has(program.id))
      : undefined) ??
    activePrograms[0] ??
    null;

  const primaryProgram =
    registeredProgram ??
    (isStaffOrAdmin && previewCandidate
      ? {
          programId: previewCandidate.id,
          code: previewCandidate.code,
          name: previewCandidate.name,
        }
      : null);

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
    availablePrograms: activePrograms,
    isPreviewMode: Boolean(isStaffOrAdmin && !registeredProgram),
    isLoading:
      userLoading ||
      regsLoading ||
      (isStaffOrAdmin && registrations.length === 0 && programsLoading) ||
      overviewQuery.isLoading,
    isError: overviewQuery.isError,
    overview: overviewQuery.data ?? null,
  };
}
