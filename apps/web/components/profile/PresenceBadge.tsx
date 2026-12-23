"use client";

export type PresenceStatus = "online" | "focus" | "break" | "offline";

export function presenceLabel(status: PresenceStatus): string {
  if (status === "focus") return "Study Focus";
  if (status === "break") return "On Break";
  if (status === "offline") return "Offline";
  return "Online";
}

export function PresenceBadge({
  status,
  showLabel = false,
  className = "",
}: {
  status: PresenceStatus;
  showLabel?: boolean;
  className?: string;
}) {
  const label = presenceLabel(status);

  if (status === "focus") {
    return (
      <span
        title={label}
        aria-label={label}
        className={`inline-flex items-center gap-1 rounded-full ${
          showLabel
            ? "bg-accent/15 px-1.5 py-0.5 text-accent"
            : "h-4 w-4 justify-center bg-accent text-white ring-2 ring-surface"
        } ${className}`}
      >
        <svg
          width={showLabel ? "12" : "10"}
          height={showLabel ? "12" : "10"}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </svg>
        {showLabel && (
          <span className="text-[10px] font-bold leading-none">{label}</span>
        )}
      </span>
    );
  }

  const dotColor =
    status === "online"
      ? "bg-emerald-500"
      : status === "break"
        ? "bg-amber-400"
        : "bg-slate-400";

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex items-center gap-1 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 rounded-full ring-2 ring-surface ${dotColor}`}
      />
      {showLabel && (
        <span className="text-[10px] font-semibold text-ink-muted leading-none">
          {label}
        </span>
      )}
    </span>
  );
}
