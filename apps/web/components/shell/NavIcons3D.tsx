"use client";

import { useId } from "react";

interface NavIcon3DProps {
  size?: number;
  className?: string;
}

export function Overview3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-roof`} x1="4" y1="4" x2="28" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#2F6F4E" />
        </linearGradient>
        <linearGradient id={`${id}-body`} x1="6" y1="12" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ECFDF5" />
          <stop offset="100%" stopColor="#A7D7B8" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.5" rx="9" ry="2.2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="7" y="13" width="18" height="13" rx="4" fill={`url(#${id}-body)`} />
      <rect x="13" y="18" width="6" height="8" rx="2" fill="#2F6F4E" />
      <path d="M16 4L4.5 13.5C3.6 14.3 4.2 15.8 5.4 15.8H26.6C27.8 15.8 28.4 14.3 27.5 13.5L16 4Z" fill={`url(#${id}-roof)`} />
      <path d="M16 6.2L8 12.8" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Lessons3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-cover`} x1="3" y1="6" x2="29" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#1E4D3B" />
        </linearGradient>
        <linearGradient id={`${id}-pageL`} x1="6" y1="8" x2="16" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#D1FAE5" />
        </linearGradient>
        <linearGradient id={`${id}-pageR`} x1="16" y1="8" x2="26" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F0FDF4" />
          <stop offset="100%" stopColor="#A7F3D0" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.5" rx="10.5" ry="2.2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="3.5" y="7" width="25" height="19" rx="3.5" fill={`url(#${id}-cover)`} />
      <path d="M6 9.5C9.5 8.5 13 9 16 11V24C13 22 9.5 21.5 6 22.5V9.5Z" fill={`url(#${id}-pageL)`} />
      <path d="M26 9.5C22.5 8.5 19 9 16 11V24C19 22 22.5 21.5 26 22.5V9.5Z" fill={`url(#${id}-pageR)`} />
      <path d="M19.5 9.6V16L21.5 14.4L23.5 16V9.2" fill="#F59E0B" />
      <path d="M8.5 13H13.5M8.5 16H13" stroke="#5E936C" strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function FlashCards3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-back`} x1="4" y1="6" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id={`${id}-front`} x1="8" y1="8" x2="28" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.5" rx="10" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="4" y="8" width="18" height="14" rx="3.5" transform="rotate(-10 4 8)" fill={`url(#${id}-back)`} />
      <rect x="9" y="10" width="19" height="15" rx="3.5" fill={`url(#${id}-front)`} />
      <rect x="12.5" y="13.5" width="9" height="2" rx="1" fill="#FFFFFF" fillOpacity="0.85" />
      <rect x="12.5" y="17.5" width="12" height="2" rx="1" fill="#FFFFFF" fillOpacity="0.55" />
      <circle cx="23.5" cy="14" r="1.5" fill="#FEF08A" />
    </svg>
  );
}

export function Practice3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-outer`} x1="5" y1="4" x2="27" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="100%" stopColor="#BE123C" />
        </linearGradient>
        <radialGradient id={`${id}-inner`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFE4E6" />
        </radialGradient>
      </defs>
      <ellipse cx="16" cy="27.8" rx="9" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <circle cx="15.5" cy="16" r="11.5" fill={`url(#${id}-outer)`} />
      <circle cx="15.5" cy="16" r="7.5" fill={`url(#${id}-inner)`} />
      <circle cx="15.5" cy="16" r="4" fill="#E11D48" />
      <path d="M16.5 15L26 5.5" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M23.5 5H26.5V8" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function QuestionBank3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-top`} x1="4" y1="6" x2="26" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        <linearGradient id={`${id}-front`} x1="4" y1="10" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.8" rx="10" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <path d="M4 9.5C4 7.8 5.3 6.5 7 6.5H12.2C13 6.5 13.8 6.9 14.3 7.6L15.6 9.5H25C26.7 9.5 28 10.8 28 12.5V15H4V9.5Z" fill={`url(#${id}-top)`} />
      <rect x="4" y="11" width="24" height="15" rx="3.5" fill={`url(#${id}-front)`} />
      <path d="M14 16.5C14 15.2 15 14.3 16.3 14.3C17.6 14.3 18.6 15.1 18.6 16.3C18.6 17.4 17.8 18 16.9 18.5C16.3 18.8 16 19.2 16 19.9" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="16" cy="22.8" r="1.2" fill="#FFFFFF" />
    </svg>
  );
}

export function MockExams3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-ring`} x1="6" y1="7" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
        <radialGradient id={`${id}-face`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EDE9FE" />
        </radialGradient>
      </defs>
      <ellipse cx="16" cy="28" rx="8.5" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="13" y="3.5" width="6" height="3" rx="1.2" fill="#6D28D9" />
      <path d="M23 7.5L25.2 9.7" stroke="#7C3AED" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="17" r="10.5" fill={`url(#${id}-ring)`} />
      <circle cx="16" cy="17" r="7.5" fill={`url(#${id}-face)`} />
      <path d="M16 12.2V17L19.4 19" stroke="#5B21B6" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="17" r="1.4" fill="#7C3AED" />
    </svg>
  );
}

export function Progress3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-b1`} x1="6" y1="16" x2="11" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={`${id}-b2`} x1="13" y1="11" x2="19" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        <linearGradient id={`${id}-b3`} x1="21" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCD34D" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.8" rx="10.5" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="5.5" y="16" width="5.5" height="10" rx="2" fill={`url(#${id}-b1)`} />
      <rect x="13.2" y="11" width="5.5" height="15" rx="2" fill={`url(#${id}-b2)`} />
      <rect x="21" y="5.5" width="5.5" height="20.5" rx="2" fill={`url(#${id}-b3)`} />
      <path d="M6.5 11.5L13 7.5L17.5 9.2L24.5 4.2" stroke="#10B981" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Planner3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-hdr`} x1="4" y1="6" x2="28" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id={`${id}-body`} x1="4" y1="11" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFEDD5" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.8" rx="10" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="4.5" y="7" width="23" height="19.5" rx="4" fill={`url(#${id}-body)`} />
      <path d="M4.5 11C4.5 8.8 6.3 7 8.5 7H23.5C25.7 7 27.5 8.8 27.5 11V13H4.5V11Z" fill={`url(#${id}-hdr)`} />
      <rect x="9.5" y="4.5" width="2.8" height="5" rx="1.4" fill="#9A3412" />
      <rect x="19.7" y="4.5" width="2.8" height="5" rx="1.4" fill="#9A3412" />
      <rect x="8.5" y="16" width="4" height="3.2" rx="1" fill="#FDBA74" />
      <rect x="14" y="16" width="4" height="3.2" rx="1" fill="#10B981" />
      <rect x="19.5" y="16" width="4" height="3.2" rx="1" fill="#FDBA74" />
      <rect x="8.5" y="20.8" width="4" height="3.2" rx="1" fill="#FDBA74" />
      <rect x="14" y="20.8" width="4" height="3.2" rx="1" fill="#FED7AA" />
    </svg>
  );
}

export function Leaderboards3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-cup`} x1="8" y1="5" x2="24" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={`${id}-base`} x1="10" y1="22" x2="22" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#78350F" />
          <stop offset="100%" stopColor="#451A03" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.8" rx="8.5" ry="1.8" fill="#0F172A" fillOpacity="0.18" />
      <path d="M9.5 8H6.5C6.5 12.2 8.2 14.3 10.7 14.8" stroke="#D97706" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M22.5 8H25.5C25.5 12.2 23.8 14.3 21.3 14.8" stroke="#D97706" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M9.5 5.5H22.5V12.5C22.5 16.4 19.6 19.3 16 19.3C12.4 19.3 9.5 16.4 9.5 12.5V5.5Z" fill={`url(#${id}-cup)`} />
      <rect x="14" y="18.8" width="4" height="4.2" rx="1" fill="#D97706" />
      <rect x="10.5" y="22.5" width="11" height="4" rx="1.6" fill={`url(#${id}-base)`} />
      <path d="M12.5 8V13" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Billing3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-card`} x1="3" y1="8" x2="29" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2DD4BF" />
          <stop offset="100%" stopColor="#0F766E" />
        </linearGradient>
        <linearGradient id={`${id}-chip`} x1="7" y1="15" x2="13" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#CA8A04" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.5" rx="10.5" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="3.5" y="8" width="25" height="17" rx="3.8" fill={`url(#${id}-card)`} />
      <rect x="3.5" y="11.5" width="25" height="3.2" fill="#134E4A" fillOpacity="0.6" />
      <rect x="7" y="17" width="6" height="4.5" rx="1.2" fill={`url(#${id}-chip)`} />
      <rect x="16" y="18.2" width="8.5" height="2.2" rx="1.1" fill="#CCFBF1" fillOpacity="0.85" />
    </svg>
  );
}

export function Studio3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-pen`} x1="11" y1="6" x2="26" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F472B6" />
          <stop offset="100%" stopColor="#BE185D" />
        </linearGradient>
        <linearGradient id={`${id}-pad`} x1="4" y1="8" x2="22" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDF2F8" />
          <stop offset="100%" stopColor="#FBCFE8" />
        </linearGradient>
      </defs>
      <ellipse cx="15" cy="27.8" rx="9.5" ry="2" fill="#0F172A" fillOpacity="0.18" />
      <rect x="4.5" y="7" width="18" height="19" rx="3.5" fill={`url(#${id}-pad)`} />
      <path d="M8.5 12H16.5M8.5 16H14.5" stroke="#DB2777" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13 21.5L23.5 11C24.6 9.9 26.4 9.9 27.5 11C28.6 12.1 28.6 13.9 27.5 15L17 25.5L12 26.5L13 21.5Z" fill={`url(#${id}-pen)`} />
      <path d="M12 26.5L14.5 26L12.5 24L12 26.5Z" fill="#FEF08A" />
    </svg>
  );
}

export function Admin3DIcon({ size = 22, className = "" }: NavIcon3DProps) {
  const id = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-shield`} x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="55%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={`${id}-star`} x1="12" y1="10" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="100%" stopColor="#EAB308" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="28" rx="8" ry="1.8" fill="#0F172A" fillOpacity="0.22" />
      <path d="M16 4L6 8.2V15.5C6 21.6 10.2 26.6 16 28C21.8 26.6 26 21.6 26 15.5V8.2L16 4Z" fill={`url(#${id}-shield)`} />
      <path d="M16 10L17.9 13.8L22 14.4L19 17.3L19.7 21.4L16 19.4L12.3 21.4L13 17.3L10 14.4L14.1 13.8L16 10Z" fill={`url(#${id}-star)`} />
    </svg>
  );
}
