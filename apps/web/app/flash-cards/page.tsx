"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FlashCardsDeck } from "@/components/learning/FlashCardsDeck";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function FlashCardsPage() {
  const queryClient = useQueryClient();
  const { programId, overview, isLoading, isError } = usePrimaryProgram();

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
    },
  });

  return (
    <WorkspaceShell title="Flash Cards">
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
          <FlashCardsDeck
            cards={overview.flashcards}
            isPending={reviewFlashcard.isPending}
            onRate={(flashcardId, rating) =>
              reviewFlashcard.mutate({ flashcardId, rating })
            }
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
