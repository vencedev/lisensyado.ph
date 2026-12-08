"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";
import type { ThemeTokens } from "@/lib/theme";

export function CalendarLeaf({
  unit,
  label,
  value,
  theme,
}: {
  unit: string;
  label: string;
  value: string;
  theme: ThemeTokens;
}) {
  const leafRef = useRef<HTMLDivElement>(null);
  const topTextRef = useRef<HTMLSpanElement>(null);
  const bottomTextRef = useRef<HTMLSpanElement>(null);
  const flapFrontRef = useRef<HTMLDivElement>(null);
  const flapFrontTextRef = useRef<HTMLSpanElement>(null);
  const flapBackRef = useRef<HTMLDivElement>(null);
  const flapBackTextRef = useRef<HTMLSpanElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const prevValueRef = useRef<string | null>(null);
  const flipTlRef = useRef<gsap.core.Timeline | null>(null);

  useEffect(() => {
    if (
      !topTextRef.current ||
      !bottomTextRef.current ||
      !flapFrontTextRef.current ||
      !flapBackTextRef.current
    )
      return;

    if (prevValueRef.current === null) {
      prevValueRef.current = value;
      topTextRef.current.textContent = value;
      bottomTextRef.current.textContent = value;
      flapFrontTextRef.current.textContent = value;
      flapBackTextRef.current.textContent = value;
      return;
    }

    if (prevValueRef.current === value) return;
    const oldVal = prevValueRef.current;
    prevValueRef.current = value;

    if (flipTlRef.current) flipTlRef.current.kill();
    topTextRef.current.textContent = value;
    bottomTextRef.current.textContent = oldVal;
    flapFrontTextRef.current.textContent = oldVal;
    flapBackTextRef.current.textContent = value;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bottomTextRef.current.textContent = value;
      flapFrontTextRef.current.textContent = value;
      return;
    }

    gsap.set(flapFrontRef.current, { rotationX: 0, force3D: true });
    gsap.set(flapBackRef.current, { rotationX: 90, force3D: true });
    gsap.set(shadeRef.current, { opacity: 0 });

    const tl = gsap.timeline({
      onComplete: () => {
        if (bottomTextRef.current) bottomTextRef.current.textContent = value;
        if (flapFrontTextRef.current)
          flapFrontTextRef.current.textContent = value;
        gsap.set(flapFrontRef.current, { rotationX: 0 });
        gsap.set(flapBackRef.current, { rotationX: 90 });
        gsap.set(shadeRef.current, { opacity: 0 });
      },
    });
    flipTlRef.current = tl;

    tl.to(
      flapFrontRef.current,
      { rotationX: -90, duration: 0.22, ease: "power2.in", force3D: true },
      0,
    )
      .to(
        shadeRef.current,
        { opacity: 1, duration: 0.22, ease: "power2.in" },
        0,
      )
      .to(
        flapBackRef.current,
        { rotationX: 0, duration: 0.24, ease: "power2.out", force3D: true },
        0.2,
      );
  }, [value]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={leafRef}
        data-unit={unit}
        className="relative w-full h-[74px] sm:h-[88px] rounded-[13px] sm:rounded-[16px] overflow-hidden select-none"
        style={{
          backgroundColor: theme.leafBg,
          border: `1px solid ${theme.border}`,
          boxShadow:
            "0 12px 24px -10px rgba(24, 28, 50, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.25)",
          transformStyle: "preserve-3d",
        }}
      >
        <div
          className="absolute top-0 left-0 right-0 h-3 z-10 flex items-center justify-between px-3.5"
          style={{
            background: "linear-gradient(90deg, #3E5F44 0%, #5E936C 100%)",
          }}
        >
          <span className="w-[5px] h-[5px] rounded-full bg-white/85 shadow-sm" />
          <span className="w-[5px] h-[5px] rounded-full bg-white/85 shadow-sm" />
        </div>

        <div
          className="absolute top-0 left-0 w-full h-1/2 overflow-hidden flex justify-center items-end z-[1]"
          style={{
            backgroundColor: theme.leafBg,
            borderBottom: "1px solid rgba(94, 147, 108, 0.22)",
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
        >
          <span
            ref={topTextRef}
            className="text-[26px] sm:text-[35px] font-extrabold leading-[74px] sm:leading-[88px] h-[74px] sm:h-[88px] tracking-tight tabular-nums translate-y-1/2"
            style={{ color: theme.textPrimary }}
          />
        </div>

        <div
          className="absolute bottom-0 left-0 w-full h-1/2 overflow-hidden flex justify-center items-start z-[1]"
          style={{
            backgroundColor: theme.leafBg,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
        >
          <span
            ref={bottomTextRef}
            className="text-[26px] sm:text-[35px] font-extrabold leading-[74px] sm:leading-[88px] h-[74px] sm:h-[88px] tracking-tight tabular-nums -translate-y-1/2"
            style={{ color: theme.textPrimary }}
          />
        </div>

        <div
          ref={flapFrontRef}
          className="absolute top-0 left-0 w-full h-1/2 overflow-hidden flex justify-center items-end z-[3] origin-bottom will-change-transform"
          style={{
            backgroundColor: theme.leafBg,
            borderBottom: "1px solid rgba(94, 147, 108, 0.25)",
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
        >
          <span
            ref={flapFrontTextRef}
            className="text-[26px] sm:text-[35px] font-extrabold leading-[74px] sm:leading-[88px] h-[74px] sm:h-[88px] tracking-tight tabular-nums translate-y-1/2"
            style={{ color: theme.textPrimary }}
          />
          <div
            ref={shadeRef}
            className="absolute inset-0 opacity-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(180deg, rgba(15, 18, 35, 0) 0%, rgba(15, 18, 35, 0.28) 100%)",
            }}
          />
        </div>

        <div
          ref={flapBackRef}
          className="absolute bottom-0 left-0 w-full h-1/2 overflow-hidden flex justify-center items-start z-[4] origin-top will-change-transform"
          style={{
            backgroundColor: theme.leafBg,
            transform: "rotateX(90deg)",
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
        >
          <span
            ref={flapBackTextRef}
            className="text-[26px] sm:text-[35px] font-extrabold leading-[74px] sm:leading-[88px] h-[74px] sm:h-[88px] tracking-tight tabular-nums -translate-y-1/2"
            style={{ color: theme.textPrimary }}
          />
        </div>

        <div className="absolute top-1/2 left-0 right-0 h-[1.5px] bg-black/15 -translate-y-1/2 z-[5] pointer-events-none" />
      </div>
      <span
        className="text-[11px] font-bold tracking-wider uppercase"
        style={{ color: theme.textMuted }}
      >
        {label}
      </span>
    </div>
  );
}
