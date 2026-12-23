"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import {
  REVIEWEE_PORTAL_ID,
  useActivePortalId,
} from "@/lib/active-portal";
import { api } from "@/lib/api";

const ACTIVATION_STATE_KEY = "lisensyado_study_plan_prompt_activations_v1";

interface ActivationState {
  seen: Set<string>;
  pending: Set<string>;
}

function readActivationState(): ActivationState {
  const raw = window.localStorage.getItem(ACTIVATION_STATE_KEY);
  if (!raw) return { seen: new Set(), pending: new Set() };
  try {
    const parsed = JSON.parse(raw) as {
      seen?: unknown;
      pending?: unknown;
    };
    return {
      seen: new Set(
        Array.isArray(parsed.seen)
          ? parsed.seen.filter(
              (value): value is string => typeof value === "string",
            )
          : [],
      ),
      pending: new Set(
        Array.isArray(parsed.pending)
          ? parsed.pending.filter(
              (value): value is string => typeof value === "string",
            )
          : [],
      ),
    };
  } catch {
    return { seen: new Set(), pending: new Set() };
  }
}

function writeActivationState(state: ActivationState): void {
  window.localStorage.setItem(
    ACTIVATION_STATE_KEY,
    JSON.stringify({
      seen: [...state.seen],
      pending: [...state.pending],
    }),
  );
}

function clearPendingActivation(ids: string[]): void {
  if (ids.length === 0) return;
  const state = readActivationState();
  ids.forEach((id) => state.pending.delete(id));
  writeActivationState(state);
}

function isCurrentSubscription(
  subscription: {
    programId: string;
    status: string;
    startsAt: string;
    endsAt: string;
  },
  programId: string,
  now: number,
): boolean {
  return (
    subscription.programId === programId &&
    subscription.status === "active" &&
    Date.parse(subscription.startsAt) <= now &&
    Date.parse(subscription.endsAt) > now
  );
}

function isHiddenRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/onboarding")
  );
}

function subscribeToPageRefresh() {
  return () => {};
}

function wasPageRefreshed(): boolean {
  return performance
    .getEntriesByType("navigation")
    .some(
      (entry) =>
        entry.entryType === "navigation" &&
        (entry as PerformanceNavigationTiming).type === "reload",
    );
}

export function StudyPlanPrompt() {
  const pathname = usePathname() ?? "";
  const { user, primaryProgram } = usePrimaryProgram();
  const queryClient = useQueryClient();
  const activePortalId = useActivePortalId();
  const wasRefreshed = useSyncExternalStore(
    subscribeToPageRefresh,
    wasPageRefreshed,
    () => false,
  );
  const [isDismissed, setIsDismissed] = useState(false);
  const createPlanLinkRef = useRef<HTMLAnchorElement>(null);

  const portalAccessQuery = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error || !res.data) {
        throw new Error("Unable to verify your portal access.");
      }
      return res.data;
    },
  });
  const portalAccess = portalAccessQuery.data;
  const isRevieweePortal =
    user?.role === "reviewee" &&
    portalAccess !== undefined &&
    (portalAccess.staffRoles.length === 0 ||
      activePortalId === REVIEWEE_PORTAL_ID);
  const programId = primaryProgram?.programId;
  const canCheckPrompt =
    !isDismissed &&
    !isHiddenRoute(pathname) &&
    isRevieweePortal &&
    Boolean(programId);

  const subscriptionsQuery = useQuery({
    queryKey: ["payments", "subscriptions", "study-plan-prompt", programId],
    enabled: canCheckPrompt,
    queryFn: async () => {
      const res = await api.GET("/payments/subscriptions");
      if (res.error || !res.data) {
        throw new Error("Unable to check your subscription status.");
      }
      const now = Date.now();
      const currentSubscriptions = res.data.filter((subscription) =>
        programId
          ? isCurrentSubscription(subscription, programId, now)
          : false,
      );
      const activationState = readActivationState();
      const pendingActivationIds: string[] = [];
      for (const subscription of currentSubscriptions) {
        const id = `${subscription.programId}:${subscription.id}`;
        if (!activationState.seen.has(id)) {
          activationState.seen.add(id);
          activationState.pending.add(id);
        }
        if (activationState.pending.has(id)) pendingActivationIds.push(id);
      }
      writeActivationState(activationState);
      return {
        subscriptions: res.data,
        pendingActivationIds,
      };
    },
    refetchInterval: (query) => {
      const now = query.state.dataUpdatedAt;
      const hasCurrentSubscription = Boolean(
        programId &&
          query.state.data?.subscriptions.some((subscription) =>
            isCurrentSubscription(subscription, programId, now),
          ),
      );
      return hasCurrentSubscription ? false : 15_000;
    },
    refetchIntervalInBackground: false,
  });

  const now = subscriptionsQuery.dataUpdatedAt;
  const hasActiveSubscription = Boolean(
    programId &&
      subscriptionsQuery.data?.subscriptions.some((subscription) =>
        isCurrentSubscription(subscription, programId, now),
      ),
  );
  const hasNewActiveSubscription =
    (subscriptionsQuery.data?.pendingActivationIds.length ?? 0) > 0;

  useEffect(() => {
    if (hasNewActiveSubscription) {
      void queryClient.invalidateQueries({
        queryKey: ["payments", "subscriptions"],
      });
    }
  }, [hasNewActiveSubscription, queryClient]);

  const plannerQuery = useQuery({
    queryKey: ["planner", programId, "study-plan-prompt"],
    enabled: canCheckPrompt && hasActiveSubscription,
    refetchOnMount: "always",
    queryFn: async () => {
      if (!programId) throw new Error("Program not found");
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to check your Study Plan status.");
      }
      return res.data;
    },
  });

  const statusError =
    subscriptionsQuery.isError ||
    (hasActiveSubscription && plannerQuery.isError);

  function remindLater() {
    clearPendingActivation(
      subscriptionsQuery.data?.pendingActivationIds ?? [],
    );
    setIsDismissed(true);
  }

  const isOpen =
    !isDismissed &&
    !isHiddenRoute(pathname) &&
    isRevieweePortal &&
    (wasRefreshed || hasNewActiveSubscription) &&
    hasActiveSubscription &&
    !subscriptionsQuery.isFetching &&
    !plannerQuery.isFetching &&
    plannerQuery.data?.setupCompleted === false;

  useEffect(() => {
    if (plannerQuery.data?.setupCompleted === true) {
      clearPendingActivation(
        subscriptionsQuery.data?.pendingActivationIds ?? [],
      );
    }
  }, [
    plannerQuery.data?.setupCompleted,
    subscriptionsQuery.data?.pendingActivationIds,
  ]);

  useEffect(() => {
    if (isOpen) createPlanLinkRef.current?.focus();
  }, [isOpen]);

  if (
    isDismissed ||
    isHiddenRoute(pathname) ||
    user?.role !== "reviewee"
  ) {
    return null;
  }

  if (statusError) {
    return (
      <p
        role="alert"
        className="fixed bottom-4 right-4 z-[60] max-w-sm rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-lg"
      >
        Unable to check your subscription and Study Plan status. Please try
        again or visit the{" "}
        <Link href="/planner" className="font-bold underline">
          Study Planner
        </Link>
        .
      </p>
    );
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-plan-prompt-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <section className="w-full max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-ink shadow-2xl sm:p-8">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
            Subscription active
          </p>
          <h2
            id="study-plan-prompt-title"
            className="mt-2 font-display text-2xl font-bold"
          >
            Create your Study Plan
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Your {primaryProgram?.name ?? "program"} subscription is active.
            Create a Study Plan to build your personalized schedule. You can
            adjust your study method and technique during setup.
          </p>
        </div>
        <div className="space-y-3">
          <Link
            ref={createPlanLinkRef}
            href="/planner"
            onClick={remindLater}
            className="block w-full rounded-xl bg-accent px-4 py-3 text-center text-sm font-bold text-white hover:bg-accent-hover"
          >
            Create Study Plan
          </Link>
          <button
            type="button"
            onClick={remindLater}
            className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-semibold text-ink-secondary hover:bg-canvas"
          >
            Remind me later
          </button>
        </div>
      </section>
    </div>
  );
}
