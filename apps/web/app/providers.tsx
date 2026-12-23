"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useState, type ReactNode } from "react";
import { FloatingPomodoroTimer } from "@/components/learning/FloatingPomodoroTimer";
import { RouteTransitionBar } from "@/components/shell/PageTransition";
import { StudyPlanPrompt } from "@/components/shell/StudyPlanPrompt";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Suspense fallback={null}>
        <RouteTransitionBar />
        <FloatingPomodoroTimer />
        <StudyPlanPrompt />
      </Suspense>
    </QueryClientProvider>
  );
}
