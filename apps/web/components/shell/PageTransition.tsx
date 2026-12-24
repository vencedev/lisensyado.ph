"use client";

import gsap from "gsap";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LisensyadoLoading } from "./LisensyadoLoading";

/**
 * Sleek top progress bar that starts immediately on internal link clicks
 * and completes smoothly when the Next.js route finishes changing.
 */
export function RouteTransitionBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const prevRouteRef = useRef(routeKey);
  const transitionStartedAtRef = useRef(0);
  const trickleTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const startBar = () => {
      clearTimers();
      transitionStartedAtRef.current = Date.now();
      setVisible(true);
      setProgress(24);
      trickleTimerRef.current = window.setInterval(() => {
        setProgress((prev) => {
          if (prev >= 86) return prev;
          return prev + Math.max(2, Math.round((86 - prev) * 0.22));
        });
      }, 140);
    };

    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;

      const targetUrl = new URL(href, window.location.origin);
      const nextKey = `${targetUrl.pathname}?${targetUrl.searchParams.toString()}`;
      if (nextKey === prevRouteRef.current) return;

      startBar();
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, []);

  useEffect(() => {
    if (prevRouteRef.current === routeKey) return;
    prevRouteRef.current = routeKey;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    clearTimers();
    if (transitionStartedAtRef.current === 0) {
      transitionStartedAtRef.current = Date.now();
    }
    const remainingVisibleTime = Math.max(
      0,
      620 - (Date.now() - transitionStartedAtRef.current),
    );
    const finishId = window.setTimeout(() => {
      setVisible(true);
      setProgress(100);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
        transitionStartedAtRef.current = 0;
      }, Math.max(260, remainingVisibleTime));
    }, 0);

    return () => {
      window.clearTimeout(finishId);
    };
  }, [routeKey]);

  if (!visible && progress === 0) {
    return null;
  }

  return (
    <>
      <LisensyadoLoading overlay />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[120] h-[3px] overflow-hidden"
      >
        <div
          className="h-full rounded-r-full transition-[width,opacity] duration-200 ease-out"
          style={{
            width: `${progress}%`,
            opacity: visible ? 1 : 0,
            background:
              "linear-gradient(90deg, #3E5F44 0%, #5E936C 55%, #93DA97 100%)",
            boxShadow: "0 0 12px rgba(94, 147, 108, 0.75)",
          }}
        />
      </div>
    </>
  );
}

/**
 * Smooth GPU-accelerated page content entrance on route switches inside WorkspaceShell.
 */
export function PageContentTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.opacity = "1";
      el.style.transform = "none";
      return;
    }

    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { opacity: 0, y: 14, scale: 0.992 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.38,
        ease: "power3.out",
        clearProps: "transform,opacity",
      },
    );
  }, [pathname]);

  return (
    <div ref={containerRef} key={pathname} className="flex-1">
      {children}
    </div>
  );
}
