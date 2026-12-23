"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { MathText } from "@/components/content/MathText";
import { api } from "@/lib/api";

export function ProgramCatalog({ isSignedIn }: { isSignedIn: boolean }) {
  const queryClient = useQueryClient();

  const {
    data: programs = [],
    isLoading: loadingPrograms,
    isError: programsError,
  } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Failed to load programs");
      return res.data ?? [];
    },
  });

  const { data: registrations = [] } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: isSignedIn,
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      if (res.error) return [];
      return res.data ?? [];
    },
  });

  const registeredIds = new Set(registrations.map((r) => r.programId));

  const toggleMutation = useMutation({
    mutationFn: async ({
      programId,
      registered,
    }: {
      programId: string;
      registered: boolean;
    }) => {
      const res = registered
        ? await api.DELETE("/programs/registrations/{programId}", {
            params: { path: { programId } },
          })
        : await api.POST("/programs/registrations", {
            body: { programId },
          });
      if (res.error) throw new Error("Failed to update registration");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["programs", "registrations"],
      });
    },
  });

  if (loadingPrograms) {
    return (
      <p className="mt-6 text-sm text-ink-secondary">Loading programs...</p>
    );
  }

  if (programsError) {
    return (
      <p className="mt-6 text-sm text-red-700">
        Unable to load programs from the API.
      </p>
    );
  }

  if (programs.length === 0) {
    return (
      <p className="mt-6 text-sm text-ink-secondary">
        No active programs yet.
      </p>
    );
  }

  return (
    <section className="mt-6 space-y-4">
      <h2 className="font-display text-lg font-bold text-ink">Programs</h2>
      {toggleMutation.isError && (
        <p role="alert" className="text-sm text-red-700">
          Unable to update program registration. Please try again.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {programs.map((program) => {
          const isRegistered = registeredIds.has(program.id);
          const rootSubjects = program.subjects.filter(
            (subject) => subject.parentId === null,
          );
          return (
            <div
              key={program.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block rounded-full bg-surface-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                    {program.code}
                  </span>
                  <h3 className="mt-2 font-display text-base font-bold text-ink">
                    {program.name}
                  </h3>
                </div>
                {isSignedIn && (
                  <div className="flex items-center gap-2">
                    {isRegistered && (
                      <Link
                        href={`/learn/${program.id}`}
                        className="rounded-xl bg-surface-soft px-3 py-1.5 text-xs font-semibold text-accent hover:opacity-90"
                      >
                        Open review
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={toggleMutation.isPending}
                      onClick={() =>
                        toggleMutation.mutate({
                          programId: program.id,
                          registered: isRegistered,
                        })
                      }
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        isRegistered
                          ? "border border-[var(--border-subtle)] bg-surface text-ink hover:bg-surface-soft"
                          : "bg-accent text-white hover:bg-accent-hover"
                      }`}
                    >
                      {isRegistered ? "Registered" : "Register"}
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs text-ink-secondary">
                <MathText text={program.description} />
              </p>
              {rootSubjects.length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-[var(--border-subtle)] pt-3">
                  {rootSubjects.map((subject) => (
                    <li
                      key={subject.id}
                      className="text-xs text-ink-secondary flex gap-2"
                    >
                      <span className="font-semibold text-ink">
                        {subject.code}
                      </span>
                      <span>
                        <MathText text={subject.name} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
