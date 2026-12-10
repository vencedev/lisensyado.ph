"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

type ProfileForm = {
  fullName: string;
  nickname: string;
  targetExamDate: string;
};

const PROFILE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024;

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProfileForm>({
    fullName: "",
    nickname: "",
    targetExamDate: "",
  });
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const initializedForUser = useRef<string | null>(null);

  const {
    data: user,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  useEffect(() => {
    if (!isLoading && !isError && !user) router.replace("/login");
  }, [isError, isLoading, router, user]);

  useEffect(() => {
    if (!user || initializedForUser.current === user.id) return;
    initializedForUser.current = user.id;
    setForm({
      fullName: user.fullName,
      nickname: user.nickname ?? "",
      targetExamDate: user.targetExamDate ?? "",
    });
  }, [user]);

  const saveProfile = useMutation({
    mutationFn: async (values: ProfileForm) => {
      const res = await api.PATCH("/users/me/profile", {
        body: {
          fullName: values.fullName,
          nickname: values.nickname.trim() || null,
          targetExamDate: values.targetExamDate,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to save profile settings. Please try again.");
      }
      return res.data;
    },
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(["auth", "me"], updatedUser);
      setForm({
        fullName: updatedUser.fullName,
        nickname: updatedUser.nickname ?? "",
        targetExamDate: updatedUser.targetExamDate ?? "",
      });
      setFeedback({ kind: "success", message: "Profile settings saved." });
    },
    onError: (error) => {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Unable to save profile settings.",
      });
    },
  });

  async function changeProfileImage(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !user) return;

    const contentType = PROFILE_IMAGE_TYPES.find((type) => type === file.type);
    if (!contentType) {
      setFeedback({
        kind: "error",
        message: "Choose a PNG, JPEG, or WebP image.",
      });
      input.value = "";
      return;
    }
    if (file.size < 1 || file.size > MAX_PROFILE_IMAGE_SIZE) {
      setFeedback({
        kind: "error",
        message: "Profile images must be 5 MB or smaller.",
      });
      input.value = "";
      return;
    }

    setFeedback(null);
    try {
      const urlRes = await api.POST("/users/me/avatar-upload-url", {
        body: { contentType, size: file.size },
      });
      if (urlRes.error || !urlRes.data) {
        throw new Error("Unable to prepare the profile image upload.");
      }

      const uploadRes = await fetch(urlRes.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (!uploadRes.ok) {
        throw new Error("Profile image upload failed. Please try again.");
      }

      const avatarRes = await api.PATCH("/users/me/avatar", {
        body: { objectKey: urlRes.data.objectKey },
      });
      if (avatarRes.error || !avatarRes.data) {
        throw new Error("Unable to save the profile image.");
      }

      queryClient.setQueryData(["auth", "me"], avatarRes.data);
      setFeedback({ kind: "success", message: "Profile photo updated." });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Profile image upload failed. Please try again.",
      });
    } finally {
      input.value = "";
    }
  }

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    saveProfile.mutate(form);
  }

  if (isLoading || !user) {
    return (
      <WorkspaceShell
        title="Account Settings"
        headerRight={
          <Link
            href="/"
            className="text-xs font-semibold text-accent hover:underline"
          >
            Back to overview
          </Link>
        }
      >
        <p className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-sm text-ink-secondary">
          {isError ? "Unable to load your profile." : "Loading profile..."}
        </p>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="Account Settings"
      headerRight={
        <Link
          href="/"
          className="text-xs font-semibold text-accent hover:underline"
        >
          Back to overview
        </Link>
      }
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <ProfileAvatar
              name={user.nickname?.trim() || user.fullName}
              imageUrl={user.avatarUrl}
              size="large"
            />
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold text-ink">
                Profile photo
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Use a PNG, JPEG, or WebP image up to 5 MB.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
              Change photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Choose profile photo"
                className="sr-only"
                onChange={changeProfileImage}
              />
            </label>
          </div>
        </section>

        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7">
          <div className="mb-5">
            <h2 className="font-display text-lg font-bold text-ink">
              Personal information
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Update your account name, nickname, and exam schedule.
            </p>
          </div>

          <form onSubmit={submitProfile} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-ink">
                Account name <span aria-hidden="true">*</span>
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
                value={form.fullName}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    fullName: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-ink">Nickname</span>
              <input
                type="text"
                maxLength={40}
                autoComplete="nickname"
                value={form.nickname}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    nickname: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-ink">Email</span>
              <input
                type="email"
                value={user.email}
                readOnly
                aria-describedby="email-readonly-note"
                className="w-full cursor-not-allowed rounded-xl border border-[var(--border-subtle)] bg-surface-soft px-3.5 py-2.5 text-sm text-ink-secondary"
              />
              <span
                id="email-readonly-note"
                className="block text-xs text-ink-muted"
              >
                Email address cannot be changed here.
              </span>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-ink">
                Target exam date <span aria-hidden="true">*</span>
              </span>
              <input
                type="date"
                required
                value={form.targetExamDate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    targetExamDate: event.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </label>

            {feedback && (
              <p
                role={feedback.kind === "error" ? "alert" : "status"}
                className={`rounded-xl px-3.5 py-2.5 text-sm ${
                  feedback.kind === "error"
                    ? "bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200"
                    : "bg-surface-soft text-ink"
                }`}
              >
                {feedback.message}
              </p>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={saveProfile.isPending}
                className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
              >
                {saveProfile.isPending ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </WorkspaceShell>
  );
}
