"use client";

import { useQuery } from "@tanstack/react-query";
import { usePreviewProgramId } from "@/lib/active-portal";
import { api } from "@/lib/api";

export function usePrimaryProgram() {
  const previewProgramId = usePreviewProgramId();

  const userQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) {
        if (res.response.status === 401) return null;
        throw new Error("Unable to load your account.");
      }
      return res.data ?? null;
    },
  });
  const user = userQuery.data;

  const portalAccessQuery = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load your role assignments.");
      return res.data ?? null;
    },
  });
  const portalAccess = portalAccessQuery.data;

  const isStaffOrAdmin =
    user?.role === "admin" || (portalAccess?.staffRoles.length ?? 0) > 0;

  const registrationsQuery = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      if (res.error) {
        throw new Error("Unable to load your program registrations.");
      }
      return res.data ?? [];
    },
  });
  const registrations = registrationsQuery.data ?? [];

  const programsQuery = useQuery({
    queryKey: ["programs", "catalog"],
    enabled: Boolean(user && isStaffOrAdmin && registrations.length === 0),
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Unable to load available programs.");
      return res.data ?? [];
    },
  });
  const allPrograms = programsQuery.data ?? [];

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
      userQuery.isLoading ||
      portalAccessQuery.isLoading ||
      registrationsQuery.isLoading ||
      (isStaffOrAdmin && registrations.length === 0 && programsQuery.isLoading) ||
      overviewQuery.isLoading,
    isProgramError:
      userQuery.isError ||
      portalAccessQuery.isError ||
      registrationsQuery.isError ||
      programsQuery.isError,
    isError: overviewQuery.isError,
    overview: overviewQuery.data ?? null,
  };
}
