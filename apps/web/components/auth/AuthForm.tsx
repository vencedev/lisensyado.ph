"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { OnboardingSelector } from "@/components/courses/OnboardingSelector";
import { SchoolNameInput } from "@/components/auth/SchoolNameInput";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";
import { THEMES } from "@/lib/theme";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
type AuthUser = components["schemas"]["AuthUserDto"];

function isLoginApprovalChallenge(
  value: unknown,
): value is components["schemas"]["LoginApprovalChallengeDto"] {
  return (
    typeof value === "object" &&
    value !== null &&
    "requiresApproval" in value &&
    value.requiresApproval === true &&
    "expiresAt" in value &&
    typeof value.expiresAt === "string"
  );
}

function isAuthUser(value: unknown): value is AuthUser {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "role" in value &&
    typeof value.role === "string"
  );
}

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
  const [nickname, setNickname] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [targetExamDate, setTargetExamDate] = useState("2027-04-20");
  const [showPassword, setShowPassword] = useState(false);
  const [activeStep, setActiveStep] = useState<string>("learn");
  const [error, setError] = useState<string | null>(
    searchParams.get("reason") === "session-ended"
      ? "This device was signed out because you signed in on another device. Please sign in again."
      : searchParams.get("reason") === "session-approved"
        ? "You approved a sign-in and were signed out on this device."
        : searchParams.get("error") === "login-unavailable"
          ? "Sign-in is temporarily unavailable. Please try again later."
          : searchParams.get("error") === "portal-access-unavailable"
            ? "Unable to load your portal access. Please sign in again."
            : searchParams.get("error"),
  );
  const [isWaitingForApproval, setIsWaitingForApproval] = useState(
    mode === "login" && searchParams.get("approval") === "1",
  );
  const [isEnteringEmailCode, setIsEnteringEmailCode] = useState(false);
  const [loginCode, setLoginCode] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");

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

  const finishAuthentication = useCallback(
    async (user: AuthUser) => {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("lisensyado-session-ended");
      }
      await queryClient.cancelQueries();
      queryClient.setQueryData(["auth", "me"], user);
      await queryClient.invalidateQueries({
        queryKey: ["programs", "registrations"],
      });
      const portalAccess = await api.GET("/auth/portal-access");
      if (portalAccess.error || !portalAccess.data) {
        router.replace("/login?error=portal-access-unavailable");
        return;
      }
      queryClient.setQueryData(["auth", "portal-access"], portalAccess.data);
      router.push(
        user.role === "admin" || portalAccess.data.staffRoles.length > 0
          ? "/admin"
          : "/",
      );
    },
    [queryClient, router],
  );
  const approvalStatusQuery = useQuery({
    queryKey: ["auth", "login-approval-status"],
    enabled: isWaitingForApproval,
    queryFn: async () => {
      const res = await api.GET("/auth/login/status");
      if (res.error || !res.data) {
        throw new Error("Unable to check the sign-in request.");
      }
      return res.data;
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data && (isAuthUser(data) || data.status !== "pending")) return false;
      return 3000;
    },
    refetchOnWindowFocus: true,
    retry: false,
  });
  const approvalStatus = approvalStatusQuery.data;
  const approvalOutcome =
    approvalStatus && !isAuthUser(approvalStatus)
      ? approvalStatus.status
      : null;
  const approvalFinished = Boolean(
    approvalOutcome && approvalOutcome !== "pending",
  );

  useEffect(() => {
    const result = approvalStatusQuery.data;
    if (result && isAuthUser(result)) void finishAuthentication(result);
  }, [approvalStatusQuery.data, finishAuthentication]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === "register") {
        if (!selectedProgramId) {
          throw new Error("Please select a program");
        }
        const res = await api.POST("/auth/register", {
          body: {
            email,
            fullName: fullName.trim(),
            nickname: nickname.trim(),
            schoolName: schoolName.trim(),
            password,
          },
        });
        if (res.error || !res.data) throw new Error("Registration failed");
        const onboard = await api.POST("/programs/onboarding", {
          body: { programIds: [selectedProgramId], targetExamDate },
        });
        if (onboard.error) throw new Error("Program setup failed");
        return {
          status: "authenticated" as const,
          user: { ...res.data, targetExamDate },
        };
      }
      const res = await api.POST("/auth/login", {
        body: { email, password },
      });
      if (res.error) {
        if (res.response.status === 401) {
          throw new Error("Invalid email or password");
        }
        if (res.response.status === 503) {
          throw new Error(
            "Sign-in is temporarily unavailable. Please try again later.",
          );
        }
        throw new Error("Unable to sign in. Please try again.");
      }
      if (!res.data) throw new Error("Sign-in failed. Please try again.");
      if (isLoginApprovalChallenge(res.data)) {
        return { status: "approval" as const };
      }
      if (!isAuthUser(res.data)) {
        throw new Error("Sign-in failed. Please try again.");
      }
      return { status: "authenticated" as const, user: res.data };
    },
    onSuccess: (result) => {
      if (result.status === "approval") {
        setIsWaitingForApproval(true);
        setIsEnteringEmailCode(false);
        setLoginCode("");
        setCodeSentTo("");
        setPassword("");
        router.replace("/login?approval=1");
        return;
      }
      finishAuthentication(result.user);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Authentication failed");
    },
  });

  const cancelApprovalMutation = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/auth/login/cancel");
      if (res.error) throw new Error("Unable to cancel the sign-in request.");
    },
    onSuccess: () => {
      setIsWaitingForApproval(false);
      setIsEnteringEmailCode(false);
      setLoginCode("");
      setCodeSentTo("");
      setError(null);
      queryClient.removeQueries({
        queryKey: ["auth", "login-approval-status"],
      });
      router.replace("/login");
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Unable to cancel request");
    },
  });

  const sendEmailCodeMutation = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/auth/login/email-code");
      if (res.error || !res.data) {
        if (res.response.status === 503) {
          throw new Error(
            "Email recovery is temporarily unavailable. Please try again later.",
          );
        }
        if (res.response.status === 429) {
          throw new Error("Please wait before requesting another email code.");
        }
        throw new Error("Unable to send an email recovery code.");
      }
      return res.data;
    },
    onSuccess: (result) => {
      setCodeSentTo(result.email);
      setIsEnteringEmailCode(true);
      setError(null);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Unable to send code.");
    },
  });

  const verifyEmailCodeMutation = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/auth/login/email-code/verify", {
        body: { code: loginCode },
      });
      if (res.error || !res.data) {
        if (res.response.status === 429) {
          throw new Error(
            "Too many incorrect codes. Request a new code and try again.",
          );
        }
        throw new Error("That email code is incorrect or expired.");
      }
      return res.data;
    },
    onSuccess: finishAuthentication,
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Unable to verify code.");
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  function onVerifyEmailCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    verifyEmailCodeMutation.mutate();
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
              <span style={{ color: theme.accentSoft }}>
                calmly structured.
              </span>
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
                    backgroundColor: active
                      ? theme.sidebar
                      : theme.surfaceSoft,
                    borderColor: active ? theme.accent : theme.border,
                    boxShadow: active ? theme.shadow : "none",
                  }}
                  className="flex items-center gap-4 rounded-2xl border p-4 text-left transition cursor-pointer"
                >
                  <span
                    style={{
                      backgroundColor: active
                        ? theme.surfaceSoft
                        : theme.canvas,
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
              {isWaitingForApproval
                ? "Approve sign-in on your other device"
                : mode === "login"
                  ? "Sign in to Lisensyado"
                  : "Create your account"}
            </h2>
            <p className="mt-1 text-sm" style={{ color: theme.textSecondary }}>
              {isWaitingForApproval
                ? "A request is waiting on the device already signed in to your account. It will appear there when that device reconnects. This request expires in 24 hours."
                : mode === "login"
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

            <form
              onSubmit={
                isWaitingForApproval && isEnteringEmailCode
                  ? onVerifyEmailCode
                  : onSubmit
              }
              className="mt-6 space-y-4"
            >
              {isWaitingForApproval ? (
                <div className="space-y-4">
                  <p aria-live="polite" className="text-sm text-ink-secondary">
                    {approvalFinished
                      ? approvalOutcome === "denied"
                        ? "The sign-in request was declined on your other device."
                        : "This sign-in request expired. Please sign in again."
                      : approvalStatusQuery.isError
                        ? "Reconnecting to check for approval..."
                        : "Waiting for approval..."}
                  </p>
                  {isEnteringEmailCode ? (
                    <div>
                      <p className="text-sm text-ink-secondary">
                        Code sent to {codeSentTo}. It expires in 10 minutes.
                      </p>
                      <label
                        htmlFor="loginCode"
                        className="mt-4 block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                      >
                        Email code
                      </label>
                      <input
                        id="loginCode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        disabled={approvalFinished}
                        value={loginCode}
                        onChange={(e) =>
                          setLoginCode(
                            e.target.value.replace(/\D/g, "").slice(0, 6),
                          )
                        }
                        className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm tracking-[0.3em] text-ink outline-none focus:border-accent"
                      />
                      <button
                        type="submit"
                        disabled={
                          approvalFinished ||
                          verifyEmailCodeMutation.isPending ||
                          loginCode.length !== 6
                        }
                        style={{ backgroundColor: theme.accent }}
                        className="mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                      >
                        {verifyEmailCodeMutation.isPending
                          ? "Verifying..."
                          : "Verify email code"}
                      </button>
                      <button
                        type="button"
                        disabled={
                          approvalFinished || sendEmailCodeMutation.isPending
                        }
                        onClick={() => sendEmailCodeMutation.mutate()}
                        className="mt-3 w-full text-center text-xs font-semibold text-ink-secondary underline disabled:opacity-60"
                      >
                        {sendEmailCodeMutation.isPending
                          ? "Sending..."
                          : "Send another code"}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        approvalFinished || sendEmailCodeMutation.isPending
                      }
                      onClick={() => sendEmailCodeMutation.mutate()}
                      className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-bold text-ink-secondary disabled:opacity-60"
                    >
                      {sendEmailCodeMutation.isPending
                        ? "Sending code..."
                        : "Can’t access your other device? Send an email code"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={cancelApprovalMutation.isPending}
                    onClick={() => cancelApprovalMutation.mutate()}
                    className="w-full text-center text-xs font-semibold text-ink-secondary underline disabled:opacity-60"
                  >
                    {cancelApprovalMutation.isPending
                      ? "Cancelling..."
                      : approvalFinished
                        ? "Back to sign in"
                        : "Cancel sign-in request"}
                  </button>
                </div>
              ) : (
                <>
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
                          placeholder="Your name as it appears on school records"
                          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="nickname"
                          className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                        >
                          Nickname
                        </label>
                        <input
                          id="nickname"
                          type="text"
                          autoComplete="nickname"
                          required
                          minLength={1}
                          value={nickname}
                          onChange={(e) => setNickname(e.target.value)}
                          placeholder="What should we call you?"
                          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
                        />
                        <p className="mt-1 text-xs text-ink-muted">
                          Choose the name you want shown in your profile.
                        </p>
                      </div>
                      <div>
                        <label
                          htmlFor="schoolName"
                          className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
                        >
                          School name
                        </label>
                        <SchoolNameInput
                          id="schoolName"
                          describedBy="schoolName-hint"
                          required
                          minLength={2}
                          maxLength={200}
                          value={schoolName}
                          onValueChange={setSchoolName}
                          placeholder="Start typing your college or university"
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
                        />
                        <p
                          id="schoolName-hint"
                          className="mt-1 text-xs text-ink-muted"
                        >
                          Suggestions appear as you type; enter your school if
                          it isn’t listed.
                        </p>
                      </div>
                      <OnboardingSelector
                        selectedProgramId={selectedProgramId}
                        onSelectProgram={setSelectedProgramId}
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
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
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
                </>
              )}

              <button
                type="submit"
                disabled={mutation.isPending}
                style={{ backgroundColor: theme.accent }}
                className={`${isWaitingForApproval ? "hidden" : "w-full"} rounded-xl px-4 py-2.5 text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition hover:opacity-95 disabled:opacity-60 cursor-pointer`}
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

            {!isWaitingForApproval && (
              <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
                <span className="h-px flex-1 bg-[var(--border-subtle)]" />
                <span>or</span>
                <span className="h-px flex-1 bg-[var(--border-subtle)]" />
              </div>
            )}

            {!isWaitingForApproval && (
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
            )}

            {!isWaitingForApproval && (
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
            )}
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
