"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FlashCardsDeck } from "@/components/learning/FlashCardsDeck";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

function FlashCardsPageContent() {
  const queryClient = useQueryClient();
  const {
    programId: primaryProgramId,
    overview: primaryOverview,
    isLoading: isPrimaryLoading,
    isError: isPrimaryError,
  } = usePrimaryProgram();
  const searchParams = useSearchParams();
  const requestedProgramId = searchParams.get("programId") || null;
  const lessonId = searchParams.get("lessonId");
  const requestedOverview = useQuery({
    queryKey: ["learning", "overview", requestedProgramId],
    enabled: Boolean(requestedProgramId),
    queryFn: async () => {
      if (!requestedProgramId) throw new Error("Program is required");
      const res = await api.GET("/learning/programs/{programId}/overview", {
        params: { path: { programId: requestedProgramId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to load program flash cards");
      }
      return res.data;
    },
  });
  const programId = requestedProgramId ?? primaryProgramId;
  const overview = requestedProgramId
    ? requestedOverview.data ?? null
    : primaryOverview;
  const isLoading = requestedProgramId
    ? requestedOverview.isLoading
    : isPrimaryLoading;
  const isError = requestedProgramId
    ? requestedOverview.isError
    : isPrimaryError;
  const flashcards =
    overview?.flashcards.filter(
      (flashcard) =>
        !lessonId || flashcard.sourceLessonId === lessonId,
    ) ?? [];
  const lessonTitle = overview?.lessons.find(
    (lesson) => lesson.id === lessonId,
  )?.title;

  const reviewFlashcard = useMutation({
    mutationFn: async ({
      flashcardId,
      rating,
    }: {
      flashcardId: string;
      rating: "again" | "hard" | "good" | "easy";
    }) => {
      const res = await api.POST("/learning/flashcards/{flashcardId}/review", {
        params: { path: { flashcardId } },
        body: { rating },
      });
      if (res.error) throw new Error("Failed to save review");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["planner"],
      });
    },
  });

  return (
    <WorkspaceShell title="Flash Cards" xpProgramId={programId || undefined}>
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
        {isLoading && (
          <p className="text-sm text-ink-secondary">Loading flash cards...</p>
        )}
        {isError && (
          <p className="text-sm text-red-700">
            Please{" "}
            <Link href="/login" className="underline font-semibold">
              sign in
            </Link>{" "}
            to access flash cards.
          </p>
        )}
        {overview && (
          <>
            {lessonId && (
              <p role="status" className="mb-4 text-sm text-ink-secondary">
                Flashcards filtered for {lessonTitle ?? "this lesson"}.
              </p>
            )}
            {lessonId && flashcards.length === 0 ? (
              <p role="status" className="text-sm text-ink-secondary">
                No active flashcards from this lesson. Choose and activate
                flashcards in the lesson reader to study them here.
              </p>
            ) : (
              <FlashCardsDeck
                key={`${programId}:${lessonId ?? "all"}`}
                cards={flashcards}
                topics={overview.topics}
                isPending={reviewFlashcard.isPending}
                onRate={(flashcardId, rating) =>
                  reviewFlashcard.mutate({ flashcardId, rating })
                }
              />
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function FlashCardsPage() {
  return (
    <Suspense
      fallback={
        <WorkspaceShell title="Flash Cards">
          <p className="text-sm text-ink-secondary">Loading flash cards...</p>
        </WorkspaceShell>
      }
    >
      <FlashCardsPageContent />
    </Suspense>
  );
}
