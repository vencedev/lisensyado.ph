"use client";

import Image from "next/image";
import { useId, useState, type ReactNode } from "react";

export function LessonMaterialPreview({
  material,
  children,
  className,
  triggerClassName,
}: {
  material: {
    title: string;
    type: "pdf" | "image";
    url: string;
  };
  children: ReactNode;
  className: string;
  triggerClassName: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const previewId = useId();

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        type="button"
        aria-label={`${isOpen ? "Hide" : "View"} module ${material.title}`}
        aria-expanded={isOpen}
        aria-controls={previewId}
        onClick={() => setIsOpen((open) => !open)}
        className={`flex w-full items-center justify-between gap-3 text-left ${triggerClassName}`}
      >
        <span className="min-w-0 flex-1 truncate font-semibold text-ink">
          {children}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-accent">
          {isOpen ? "Hide module" : "View module"}
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`transition-transform duration-200 motion-reduce:transition-none ${
              isOpen ? "rotate-180" : ""
            }`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      {isOpen && (
        <section
          id={previewId}
          aria-label={`${material.type.toUpperCase()} preview for ${material.title}`}
          className="mt-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-surface"
        >
          {material.type === "pdf" ? (
            <iframe
              title={`${material.title} PDF preview`}
              src={`${material.url}#toolbar=0&navpanes=0`}
              referrerPolicy="no-referrer"
              className="block h-[min(70dvh,720px)] min-h-[320px] w-full border-0 bg-white"
            />
          ) : (
            <div className="relative h-[min(70dvh,720px)] min-h-[320px] bg-canvas">
              <Image
                src={material.url}
                alt={material.title}
                fill
                unoptimized
                sizes="96vw"
                className="object-contain"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
