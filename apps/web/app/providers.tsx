"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { FloatingPomodoroTimer } from "@/components/learning/FloatingPomodoroTimer";
import { LisensyadoLoading } from "@/components/shell/LisensyadoLoading";
import { RouteTransitionBar } from "@/components/shell/PageTransition";
import { StudyPlanPrompt } from "@/components/shell/StudyPlanPrompt";

export function Providers({ children }: { children: ReactNode }) {
  const [showInitialLoader, setShowInitialLoader] = useState(true);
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

  useEffect(() => {
    const timeout = window.setTimeout(() => setShowInitialLoader(false), 950);
    return () => window.clearTimeout(timeout);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {showInitialLoader && <LisensyadoLoading overlay />}
      <Suspense fallback={null}>
        <RouteTransitionBar />
        <FloatingPomodoroTimer />
        <StudyPlanPrompt />
      </Suspense>
    </QueryClientProvider>
  );
}
