"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRightIcon,
  AwardIcon,
  BookOpenIcon,
  EyeIcon,
  EyeOffIcon,
  LayersIcon,
  LockIcon,
  MailIcon,
  SparklesIcon,
} from "pulsoicon-react";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { OnboardingSelector } from "@/components/courses/OnboardingSelector";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

const STUDY_STEPS = [
  {
    key: "learn",
    step: "01",
    title: "Learn",
    desc: "Structured board concepts & equations",
    Icon: BookOpenIcon,
  },
  {
    key: "solve",
    step: "02",
    title: "Solve",
    desc: "Timed drills & formal mock exams",
    Icon: LayersIcon,
  },
  {
    key: "master",
    step: "03",
    title: "Master",
    desc: "Track readiness per licensure program",
    Icon: SparklesIcon,
  },
] as const;

function AuthFormInner({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const pageRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const theme = THEMES.light;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [targetExamDate, setTargetExamDate] = useState("2027-04-20");
  const [showPassword, setShowPassword] = useState(false);
  const [activeStep, setActiveStep] = useState<string>("learn");
  const [error, setError] = useState<string | null>(searchParams.get("error"));

  useEffect(() => {
    const scope = pageRef.current;
    if (!scope) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(".auth-hero-item, .auth-card-shell", {
        opacity: 1,
        y: 0,
        scale: 1,
      });
    });
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        ".auth-hero-item",
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.45, stagger: 0.08, ease: "power3.out" },
      );
      gsap.fromTo(
        ".auth-card-shell",
        { opacity: 0, y: 20, scale: 0.97 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.5,
          ease: "back.out(1.2)",
          clearProps: "transform",
        },
      );
    });
    return () => mm.revert();
  }, []);

  function onCardMove(e: MouseEvent<HTMLDivElement>) {
    if (!cardRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(cardRef.current, {
      rotateY: nx * 3.5,
      rotateX: -ny * 3,
      transformPerspective: 950,
      duration: 0.35,
      ease: "power2.out",
      overwrite: "auto",
    });
  }

  function onCardLeave() {
    if (!cardRef.current) return;
    gsap.to(cardRef.current, {
      rotateY: 0,
      rotateX: 0,
      duration: 0.45,
      ease: "power3.out",
      overwrite: "auto",
    });
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === "register") {
        if (selectedProgramIds.length === 0) {
          throw new Error("Please select at least one program");
        }
        const res = await api.POST("/auth/register", {
          body: { email, fullName, password },
        });
        if (res.error || !res.data) throw new Error("Registration failed");
        const onboard = await api.POST("/programs/onboarding", {
          body: { programIds: selectedProgramIds, targetExamDate },
        });
        if (onboard.error) throw new Error("Program setup failed");
        return { ...res.data, targetExamDate };
      }
      const res = await api.POST("/auth/login", {
        body: { email, password },
      });
      if (res.error) throw new Error("Invalid email or password");
      return res.data;
    },
    onSuccess: async (user) => {
      queryClient.setQueryData(["auth", "me"], user);
      await queryClient.invalidateQueries({
        queryKey: ["programs", "registrations"],
      });
      router.push(user?.role === "admin" ? "/admin/payments" : "/");
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Authentication failed");
    },
  });

  function toggleProgram(id: string) {
    setSelectedProgramIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <main
      ref={pageRef}
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        backgroundColor: theme.canvas,
        backgroundImage:
          "radial-gradient(rgba(62, 95, 68, 0.11) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
        color: theme.textPrimary,
      }}
      className="min-h-screen w-full flex items-center justify-center p-5 sm:p-8"
    >
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
        {/* Left Botanical Hero */}
        <section className="space-y-6">
          <div className="auth-hero-item inline-flex items-center gap-2.5 rounded-full bg-surface px-4 py-1.5 border border-[var(--border-subtle)] shadow-sm">
            <span
              className="h-6 w-6 rounded-lg text-white flex items-center justify-center"
              style={{ backgroundColor: theme.accent }}
            >
              <AwardIcon size={14} />
            </span>
            <span className="text-xs font-bold tracking-tight">
              LisensyadoPH
            </span>
          </div>

          <div className="auth-hero-item space-y-3">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Licensure review,{" "}
              <span style={{ color: theme.accentSoft }}>calmly structured.</span>
            </h1>
            <p
              className="text-sm sm:text-base max-w-md"
              style={{ color: theme.textSecondary }}
            >
              Self-paced board exam lessons, worked drills, spaced-repetition
              flashcards, and timed mock exams across your registered programs.
            </p>
          </div>

          <div className="auth-hero-item grid gap-3">
            {STUDY_STEPS.map(({ key, step, title, desc, Icon }) => {
              const active = activeStep === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveStep(key)}
                  style={{
                    backgroundColor: active ? theme.sidebar : "rgba(255,255,255,0.65)",
                    borderColor: active ? theme.accent : theme.border,
                    boxShadow: active ? theme.shadow : "none",
                  }}
                  className="flex items-center gap-4 rounded-2xl border p-4 text-left transition cursor-pointer"
                >
                  <span
                    style={{
                      backgroundColor: active ? theme.surfaceSoft : theme.canvas,
                      color: theme.accent,
                    }}
                    className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center"
                  >
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      {step} · {title}
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-ink-secondary">
                      {desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right 3D-Tilt Auth Card */}
        <div onMouseMove={onCardMove} onMouseLeave={onCardLeave}>
          <div
            ref={cardRef}
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
              boxShadow: theme.shadow,
            }}
            className="auth-card-shell rounded-[28px] border p-7 sm:p-9"
          >
            <h2 className="text-2xl font-extrabold tracking-tight">
              {mode === "login"
                ? "Sign in to Lisensyado"
                : "Create your account"}
            </h2>
            <p className="mt-1 text-sm" style={{ color: theme.textSecondary }}>
              {mode === "login"
                ? "Continue your licensure review."
                : "Start your self-paced licensure review."}
            </p>

            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 border border-red-200"
              >
                {error}
              </p>
            )}

            <form onSubmit={onSubmit} className="mt-6 space-y-4">
              {mode === "register" && (
                <>
                  <div>
                    <label
                      htmlFor="fullName"
                      className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                    >
                      Full name
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
                    />
                  </div>
                  <OnboardingSelector
                    selectedProgramIds={selectedProgramIds}
                    onToggleProgram={toggleProgram}
                    targetExamDate={targetExamDate}
                    onChangeExamDate={setTargetExamDate}
                  />
                </>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                >
                  Email
                </label>
                <div className="relative mt-1.5">
                  <MailIcon
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                  />
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas pl-10 pr-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <LockIcon
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                  />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "register" ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas pl-10 pr-10 py-2.5 text-sm text-ink outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOffIcon size={16} />
                    ) : (
                      <EyeIcon size={16} />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={mutation.isPending}
                style={{ backgroundColor: theme.accent }}
                className="w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <span>
                  {mutation.isPending
                    ? "Please wait..."
                    : mode === "login"
                      ? "Sign in"
                      : "Create account"}
                </span>
                <ArrowRightIcon size={16} />
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--border-subtle)]" />
            </div>

            <a
              href={`${API_URL}/auth/google`}
              style={{
                backgroundColor: theme.surfaceSoft,
                color: theme.textPrimary,
                borderColor: theme.border,
              }}
              className="flex w-full items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-bold transition hover:opacity-90"
            >
              Continue with Google
            </a>

            <p className="mt-6 text-center text-sm text-ink-secondary">
              {mode === "login" ? (
                <>
                  New here?{" "}
                  <Link
                    href="/register"
                    className="font-bold underline"
                    style={{ color: theme.accent }}
                  >
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <Link
                    href="/login"
                    className="font-bold underline"
                    style={{ color: theme.accent }}
                  >
                    Sign in
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  return (
    <Suspense fallback={null}>
      <AuthFormInner mode={mode} />
    </Suspense>
  );
}
