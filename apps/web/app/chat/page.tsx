"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { MathText } from "@/components/content/MathText";
import { PresenceBadge } from "@/components/profile/PresenceBadge";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function ChatRoomContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const requestedChannel = searchParams.get("channel");
  const requestedRoomId = searchParams.get("roomId");

  const [selectedView, setSelectedView] = useState<
    | { type: "global" }
    | { type: "room"; roomId: string }
    | { type: "billing" }
    | null
  >(() =>
    requestedChannel === "billing"
      ? { type: "billing" }
      : requestedRoomId
        ? { type: "room", roomId: requestedRoomId }
        : { type: "global" },
  );
  const [messageText, setMessageText] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [showDmPicker, setShowDmPicker] = useState(false);
  const [showGroupBuilder, setShowGroupBuilder] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<
    string[]
  >([]);
  const [userSearch, setUserSearch] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [proofError, setProofError] = useState<string | null>(null);
  const [showChannelsMobile, setShowChannelsMobile] = useState(false);
  const messagesFeedRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const {
    data: rooms = [],
    isLoading: roomsLoading,
    isError: roomsError,
  } = useQuery({
    queryKey: ["chat", "rooms"],
    enabled: Boolean(user),
    refetchInterval: 4500,
    queryFn: async () => {
      const res = await api.GET("/chat/rooms");
      if (res.error) throw new Error("Unable to load chat channels");
      return res.data ?? [];
    },
  });

  const globalRoom = rooms.find((r) => r.kind === "global") ?? null;
  const pendingRequests = rooms.filter((r) => r.membershipStatus === "pending");
  const blockedRooms = rooms.filter((r) => r.membershipStatus === "blocked");
  const groupRooms = rooms.filter(
    (r) => r.kind === "group" && r.membershipStatus === "accepted",
  );
  const dmRooms = rooms.filter(
    (r) => r.kind === "dm" && r.membershipStatus === "accepted",
  );

  const activeView:
    | { type: "global" }
    | { type: "room"; roomId: string }
    | { type: "billing" } = selectedView ?? { type: "global" };

  const activeRoom =
    activeView.type === "billing"
      ? null
      : activeView.type === "room"
        ? rooms.find((r) => r.id === activeView.roomId) ?? globalRoom
        : globalRoom;
  const activeChatKeyRef = useRef<string | null>(
    activeView.type === "billing" ? "billing" : (activeRoom?.id ?? null),
  );

  useEffect(() => {
    activeChatKeyRef.current =
      activeView.type === "billing" ? "billing" : (activeRoom?.id ?? null);
  }, [activeView.type, activeRoom?.id]);

  const { data: roomMessages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ["chat", "messages", activeRoom?.id],
    enabled: Boolean(user && activeView.type !== "billing" && activeRoom?.id),
    refetchInterval: 3500,
    queryFn: async () => {
      const res = await api.GET("/chat/rooms/{roomId}/messages", {
        params: { path: { roomId: activeRoom!.id } },
      });
      if (res.error) return [];
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      return res.data ?? [];
    },
  });

  const { data: billingThread, isLoading: billingLoading } = useQuery({
    queryKey: ["payments", "support-chat"],
    enabled: Boolean(user && activeView.type === "billing"),
    refetchInterval: 4000,
    queryFn: async () => {
      const res = await api.GET("/payments/support-chat");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const { data: plans = [] } = useQuery({
    queryKey: ["payments", "plans"],
    enabled: Boolean(user && activeView.type === "billing"),
    queryFn: async () => {
      const res = await api.GET("/payments/plans");
      return res.data ?? [];
    },
  });
  const activePlanId = selectedPlanId || plans[0]?.id || "";

  const { data: directoryUsers = [], isLoading: usersLoading } = useQuery({
    queryKey: ["chat", "users", userSearch],
    enabled: Boolean(user && (showDmPicker || showGroupBuilder)),
    queryFn: async () => {
      const res = await api.GET("/chat/users", {
        params: { query: userSearch.trim() ? { q: userSearch.trim() } : {} },
      });
      if (res.error) return [];
      return res.data ?? [];
    },
  });

  async function scrollMessagesToLatest(shouldScroll: () => boolean = () => true) {
    const feed = messagesFeedRef.current;
    if (!feed) return;
    await Promise.allSettled(
      Array.from(feed.querySelectorAll("img"), (image) => image.decode()),
    );
    if (shouldScroll() && messagesFeedRef.current === feed) {
      feed.scrollTop = feed.scrollHeight;
    }
  }

  useEffect(() => {
    if (activeView.type === "billing" ? billingLoading : messagesLoading) return;
    const feed = messagesFeedRef.current;
    if (!feed) return;
    let cancelled = false;
    void scrollMessagesToLatest(() => !cancelled);
    return () => {
      cancelled = true;
    };
  }, [
    selectedView,
    activeRoom?.id,
    messagesLoading,
    billingLoading,
    activeView.type,
  ]);

  const openDmMutation = useMutation({
    mutationFn: async (targetUserId: string) => {
      const res = await api.POST("/chat/dm", {
        body: { targetUserId },
      });
      if (res.error || !res.data) {
        throw new Error("Could not open direct message");
      }
      return res.data;
    },
    onSuccess: (room) => {
      setShowDmPicker(false);
      setUserSearch("");
      setSelectedView({ type: "room", roomId: room.id });
      setShowChannelsMobile(false);
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
    },
  });

  const createGroupMutation = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/chat/groups", {
        body: {
          name: groupName.trim(),
          memberUserIds: selectedGroupMemberIds,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Could not create group chat");
      }
      return res.data;
    },
    onSuccess: (room) => {
      setShowGroupBuilder(false);
      setGroupName("");
      setSelectedGroupMemberIds([]);
      setUserSearch("");
      setSelectedView({ type: "room", roomId: room.id });
      setShowChannelsMobile(false);
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
    },
  });

  const respondRequestMutation = useMutation({
    mutationFn: async ({
      roomId,
      decision,
    }: {
      roomId: string;
      decision: "accept" | "decline";
    }) => {
      const res = await api.POST("/chat/rooms/{roomId}/request-decision", {
        params: { path: { roomId } },
        body: { decision },
      });
      if (res.error) throw new Error("Failed to respond to request");
      return { roomId, decision };
    },
    onSuccess: ({ roomId, decision }) => {
      if (decision === "decline" && activeRoom?.id === roomId) {
        setSelectedView({ type: "global" });
      }
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
    },
  });

  const deleteRoomMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const res = await api.DELETE("/chat/rooms/{roomId}", {
        params: { path: { roomId } },
      });
      if (res.error) throw new Error("Failed to delete chat");
      return roomId;
    },
    onSuccess: (roomId) => {
      if (activeRoom?.id === roomId) {
        setSelectedView({ type: "global" });
      }
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
    },
  });

  const blockRoomMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const res = await api.POST("/chat/rooms/{roomId}/block", {
        params: { path: { roomId } },
      });
      if (res.error) throw new Error("Failed to block chat");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
    },
  });

  const unblockRoomMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const res = await api.POST("/chat/rooms/{roomId}/unblock", {
        params: { path: { roomId } },
      });
      if (res.error) throw new Error("Failed to unblock chat");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
    },
  });

  const sendRoomMessageMutation = useMutation({
    mutationFn: async () => {
      if (!activeRoom) throw new Error("Select a channel first");
      const roomId = activeRoom.id;
      const trimmed = messageText.trim();
      if (!trimmed && !imageFile) {
        throw new Error("Write a message or attach an image");
      }

      let imageObjectKey: string | undefined;
      if (imageFile) {
        if (!ALLOWED_IMAGE_TYPES.has(imageFile.type)) {
          throw new Error("Only PNG, JPEG, or WebP images are allowed");
        }
        if (imageFile.size < 1 || imageFile.size > MAX_IMAGE_BYTES) {
          throw new Error("Images must be 5 MB or smaller");
        }
        const urlRes = await api.POST("/chat/rooms/{roomId}/image-upload-url", {
          params: { path: { roomId } },
          body: {
            contentType: imageFile.type as
              | "image/png"
              | "image/jpeg"
              | "image/webp",
            contentLength: imageFile.size,
          },
        });
        if (urlRes.error || !urlRes.data) {
          throw new Error("Unable to prepare image upload");
        }
        const putRes = await fetch(urlRes.data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": imageFile.type },
          body: imageFile,
        });
        if (!putRes.ok) {
          throw new Error("Direct upload to storage failed");
        }
        imageObjectKey = urlRes.data.objectKey;
      }

      const sendRes = await api.POST("/chat/rooms/{roomId}/messages", {
        params: { path: { roomId } },
        body: {
          body: trimmed || undefined,
          imageObjectKey,
        },
      });
      if (sendRes.error) {
        throw new Error(
          "Message could not be sent (approval may still be pending)",
        );
      }
      return roomId;
    },
    onSuccess: async (roomId) => {
      setMessageText("");
      setImageFile(null);
      setImageError(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await queryClient.invalidateQueries({
        queryKey: ["chat", "messages", roomId],
      });
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread-count"] });
      if (activeChatKeyRef.current === roomId) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        await scrollMessagesToLatest(
          () => activeChatKeyRef.current === roomId,
        );
      }
    },
    onError: (err) => {
      setImageError(err instanceof Error ? err.message : "Failed to send");
    },
  });

  const sendBillingMessageMutation = useMutation({
    mutationFn: async () => {
      const trimmed = messageText.trim();
      if (!trimmed) return;
      const res = await api.POST("/payments/support-chat/messages", {
        body: { body: trimmed },
      });
      if (res.error) throw new Error("Failed to send billing message");
      return "billing";
    },
    onSuccess: async (chatKey) => {
      setMessageText("");
      if (!chatKey) return;
      await queryClient.invalidateQueries({
        queryKey: ["payments", "support-chat"],
      });
      if (activeChatKeyRef.current === chatKey) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        await scrollMessagesToLatest(
          () => activeChatKeyRef.current === chatKey,
        );
      }
    },
  });

  const submitProofMutation = useMutation({
    mutationFn: async () => {
      if (!proofFile || !activePlanId) {
        throw new Error("Select a plan and image file first");
      }
      if (!ALLOWED_IMAGE_TYPES.has(proofFile.type)) {
        throw new Error("Only PNG, JPEG, or WebP images are supported");
      }
      if (proofFile.size < 1 || proofFile.size > MAX_IMAGE_BYTES) {
        throw new Error("Payment proofs must be 5 MB or smaller");
      }
      const urlRes = await api.POST("/payments/support-chat/proof-upload-url", {
        body: {
          contentType: proofFile.type as
            | "image/png"
            | "image/jpeg"
            | "image/webp",
          contentLength: proofFile.size,
        },
      });
      if (urlRes.error || !urlRes.data) {
        throw new Error("Unable to request upload URL");
      }
      const putRes = await fetch(urlRes.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": proofFile.type },
        body: proofFile,
      });
      if (!putRes.ok) {
        throw new Error("Direct upload to storage failed");
      }
      const submitRes = await api.POST("/payments/support-chat/proofs", {
        body: {
          planId: activePlanId,
          objectKey: urlRes.data.objectKey,
          note: proofNote || undefined,
        },
      });
      if (submitRes.error) {
        throw new Error("Failed to submit payment proof");
      }
    },
    onSuccess: () => {
      setProofFile(null);
      setProofNote("");
      setProofError(null);
      void queryClient.invalidateQueries({
        queryKey: ["payments", "support-chat"],
      });
    },
    onError: (err) => {
      setProofError(err instanceof Error ? err.message : "Upload failed");
    },
  });

  function handleSelectChatImage(file: File | null) {
    setImageError(null);
    if (!file) {
      setImageFile(null);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setImageError("Only PNG, JPEG, or WebP images are allowed.");
      setImageFile(null);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError(
        `Image is ${formatBytes(file.size)}. Maximum allowed size is 5 MB.`,
      );
      setImageFile(null);
      return;
    }
    setImageFile(file);
  }

  function handleComposerSubmit(e: FormEvent) {
    e.preventDefault();
    if (activeView.type === "billing") {
      if (!messageText.trim()) return;
      sendBillingMessageMutation.mutate();
      return;
    }
    if (!activeRoom?.canSend) return;
    if (!messageText.trim() && !imageFile) return;
    sendRoomMessageMutation.mutate();
  }

  if (userLoading) {
    return (
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
        Loading chat room...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
        Please{" "}
        <Link href="/login" className="font-semibold text-accent underline">
          sign in
        </Link>{" "}
        to join global chat, send direct messages, or message billing support.
      </div>
    );
  }

  const canSendCurrentRoom =
    activeView.type === "billing" ? true : Boolean(activeRoom?.canSend);

  return (
    <div className="flex h-[calc(100dvh-190px)] min-h-0 flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm md:h-[calc(100vh-190px)] md:min-h-[540px] md:flex-row">
      {/* Discord-style Channels, Groups & DMs Sidebar */}
      <aside
        className={`${
          showChannelsMobile ? "flex" : "hidden md:flex"
        } w-full shrink-0 flex-col border-b border-[var(--border-subtle)] bg-surface-soft/50 md:w-72 md:border-b-0 md:border-r`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div>
            <p className="text-sm font-extrabold text-ink">
              Lisensyado Community
            </p>
            <p className="text-[11px] text-ink-muted">
              Channels, Groups &amp; DMs
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowChannelsMobile(false)}
            className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs font-semibold text-ink md:hidden"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {/* Incoming Message Requests */}
          {pendingRequests.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-700">
                Message Requests ({pendingRequests.length})
              </p>
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-amber-500/30 bg-surface p-2.5 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedView({ type: "room", roomId: req.id });
                      setShowChannelsMobile(false);
                    }}
                    className="w-full text-left cursor-pointer"
                  >
                    <p className="truncate text-xs font-bold text-ink">
                      {req.kind === "group" ? `# ${req.name}` : req.name}
                    </p>
                    <p className="text-[10px] text-ink-muted">
                      {req.kind === "group"
                        ? `Group invite${req.invitedByName ? ` from ${req.invitedByName}` : ""}`
                        : "Direct message request"}
                    </p>
                  </button>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={respondRequestMutation.isPending}
                      onClick={() =>
                        respondRequestMutation.mutate({
                          roomId: req.id,
                          decision: "accept",
                        })
                      }
                      className="flex-1 rounded-lg bg-accent px-2 py-1 text-[11px] font-bold text-white cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={respondRequestMutation.isPending}
                      onClick={() =>
                        respondRequestMutation.mutate({
                          roomId: req.id,
                          decision: "decline",
                        })
                      }
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-semibold text-ink-secondary cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Text Channels */}
          <div className="space-y-1">
            <p className="px-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
              Text Channels
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedView(
                  globalRoom
                    ? { type: "room", roomId: globalRoom.id }
                    : { type: "global" },
                );
                setShowChannelsMobile(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                activeView.type === "global" ||
                (activeView.type === "room" &&
                  globalRoom !== null &&
                  activeRoom?.id === globalRoom.id)
                  ? "bg-accent text-white shadow-sm"
                  : "text-ink-secondary hover:bg-surface hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <span className="font-mono text-sm opacity-80">#</span>
                <span className="truncate">global</span>
              </span>
              {globalRoom && globalRoom.unreadCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {globalRoom.unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedView({ type: "billing" });
                setShowChannelsMobile(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                activeView.type === "billing"
                  ? "bg-accent text-white shadow-sm"
                  : "text-ink-secondary hover:bg-surface hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <span className="font-mono text-sm opacity-80">#</span>
                <span className="truncate">billing-support</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  activeView.type === "billing"
                    ? "bg-white/20 text-white"
                    : "bg-surface text-accent"
                }`}
              >
                Private
              </span>
            </button>
          </div>

          {/* Group Chats */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                Group Chats
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowGroupBuilder((v) => !v);
                  setShowDmPicker(false);
                }}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-accent hover:bg-surface cursor-pointer"
              >
                {showGroupBuilder ? "Cancel" : "+ New Group"}
              </button>
            </div>

            {showGroupBuilder && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-2.5 space-y-2">
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search members to invite..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {usersLoading ? (
                    <p className="px-2 py-1 text-[11px] text-ink-muted">
                      Searching...
                    </p>
                  ) : (
                    directoryUsers.map((u) => {
                      const checked = selectedGroupMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2 rounded-xl px-2 py-1 text-xs hover:bg-surface-soft cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedGroupMemberIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== u.id)
                                  : [...prev, u.id],
                              )
                            }
                            className="accent-[#3E5F44]"
                          />
                          <span className="truncate font-semibold text-ink">
                            {u.displayName}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
                <button
                  type="button"
                  disabled={
                    groupName.trim().length < 2 ||
                    selectedGroupMemberIds.length === 0 ||
                    createGroupMutation.isPending
                  }
                  onClick={() => createGroupMutation.mutate()}
                  className="w-full rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {createGroupMutation.isPending
                    ? "Creating..."
                    : `Create Group (${selectedGroupMemberIds.length})`}
                </button>
              </div>
            )}

            {groupRooms.map((room) => {
              const isSelected =
                activeView.type === "room" && activeRoom?.id === room.id;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    setSelectedView({ type: "room", roomId: room.id });
                    setShowChannelsMobile(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                    isSelected
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-secondary hover:bg-surface hover:text-ink"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="font-mono text-sm opacity-80">#</span>
                    <span className="truncate">{room.name}</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {!room.canSend && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                        Pending
                      </span>
                    )}
                    {room.unreadCount > 0 && (
                      <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {room.unreadCount}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Direct Messages */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                Direct Messages
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowDmPicker((v) => !v);
                  setShowGroupBuilder(false);
                }}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-accent hover:bg-surface cursor-pointer"
                title="Start a direct message"
              >
                {showDmPicker ? "Cancel" : "+ New DM"}
              </button>
            </div>

            {showDmPicker && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-2.5 space-y-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user name..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-2.5 py-1.5 text-xs text-ink"
                />
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {usersLoading ? (
                    <p className="px-2 py-1 text-[11px] text-ink-muted">
                      Searching...
                    </p>
                  ) : directoryUsers.length === 0 ? (
                    <p className="px-2 py-1 text-[11px] text-ink-muted">
                      No matching users.
                    </p>
                  ) : (
                    directoryUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        disabled={openDmMutation.isPending}
                        onClick={() => openDmMutation.mutate(u.id)}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-surface-soft cursor-pointer"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[10px] font-bold text-accent">
                          {initialsOf(u.displayName)}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                          {u.displayName}
                        </span>
                        <PresenceBadge status={u.presenceStatus} />
                        {u.role === "admin" && (
                          <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                            Admin
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {roomsLoading ? (
              <p className="px-2 text-xs text-ink-muted">Loading chats...</p>
            ) : dmRooms.length === 0 ? (
              <p className="px-2 text-[11px] text-ink-muted">
                No direct messages yet. Click + New DM to send a request.
              </p>
            ) : (
              dmRooms.map((room) => {
                const isSelected =
                  activeView.type === "room" && activeRoom?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setSelectedView({ type: "room", roomId: room.id });
                      setShowChannelsMobile(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition cursor-pointer ${
                      isSelected
                        ? "bg-accent text-white shadow-sm"
                        : "text-ink-secondary hover:bg-surface hover:text-ink"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-accent/15 text-accent"
                      }`}
                    >
                      {initialsOf(room.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-semibold">
                          {room.name}
                        </p>
                        {room.partner && (
                          <PresenceBadge status={room.partner.presenceStatus} />
                        )}
                      </div>
                      <p
                        className={`truncate text-[10px] ${
                          isSelected ? "text-white/75" : "text-ink-muted"
                        }`}
                      >
                        {!room.canSend
                          ? "Pending request approval"
                          : room.lastMessagePreview || "Approved"}
                      </p>
                    </div>
                    {room.unreadCount > 0 && (
                      <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {room.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {blockedRooms.length > 0 && (
            <div className="space-y-1.5">
              <p className="px-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                Blocked ({blockedRooms.length})
              </p>
              {blockedRooms.map((room) => {
                const isSelected =
                  activeView.type === "room" && activeRoom?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => {
                      setSelectedView({ type: "room", roomId: room.id });
                      setShowChannelsMobile(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                      isSelected
                        ? "bg-red-700 text-white"
                        : "text-ink-muted hover:bg-surface hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{room.name}</span>
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                      Blocked
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Message Stream */}
      <section
        className={`${
          showChannelsMobile ? "hidden md:flex" : "flex"
        } min-h-0 min-w-0 flex-1 flex-col bg-canvas/40`}
      >
        {/* Channel Header */}
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-surface px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowChannelsMobile(true)}
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-ink md:hidden"
            >
              Channels
            </button>
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 truncate text-sm font-extrabold text-ink">
                <span className="truncate">
                  {activeView.type === "billing"
                    ? "# billing-support"
                    : activeRoom?.kind === "dm"
                      ? `@ ${activeRoom.name}`
                      : `# ${activeRoom?.name ?? "global"}`}
                </span>
                {activeView.type !== "billing" &&
                  activeRoom?.kind === "dm" &&
                  activeRoom.partner && (
                    <PresenceBadge
                      status={activeRoom.partner.presenceStatus}
                      showLabel
                    />
                  )}
              </h2>
              <p className="truncate text-[11px] text-ink-muted">
                {activeView.type === "billing"
                  ? "Private support chat with Admins for subscription payments & receipts"
                  : activeRoom?.kind === "dm"
                    ? "Direct message · Requires approval before messaging · Images up to 5 MB"
                    : activeRoom?.kind === "group"
                      ? "Group chat · Members must approve invite · Images up to 5 MB"
                      : "Global room for all LisensyadoPH reviewees & admins · Images up to 5 MB"}
              </p>
            </div>
          </div>

          {activeView.type === "billing" ? (
            <Link
              href="/billing"
              className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-accent hover:underline"
            >
              View Plans &amp; QR →
            </Link>
          ) : (
            activeRoom &&
            activeRoom.kind !== "global" && (
              <div className="flex shrink-0 items-center gap-2">
                {activeRoom.membershipStatus === "blocked" ? (
                  <button
                    type="button"
                    disabled={unblockRoomMutation.isPending}
                    onClick={() => unblockRoomMutation.mutate(activeRoom.id)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-accent hover:border-accent cursor-pointer"
                  >
                    Unblock
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={blockRoomMutation.isPending}
                    onClick={() => blockRoomMutation.mutate(activeRoom.id)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-amber-700 hover:border-amber-600 cursor-pointer"
                  >
                    Block
                  </button>
                )}
                <button
                  type="button"
                  disabled={deleteRoomMutation.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Delete chat "${activeRoom.name}" from your list?`,
                      )
                    ) {
                      deleteRoomMutation.mutate(activeRoom.id);
                    }
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-red-700 hover:border-red-600 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            )
          )}
        </header>

        {/* Approval & Blocked Banners */}
        {activeView.type !== "billing" && activeRoom?.isBlocked && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-800">
            <span>
              {activeRoom.membershipStatus === "blocked"
                ? "You blocked this chat. Unblock to send or receive messages again."
                : "This chat has been blocked. Messaging is disabled."}
            </span>
          </div>
        )}

        {activeView.type !== "billing" &&
          activeRoom?.membershipStatus === "pending" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
              <p className="font-semibold text-ink">
                {activeRoom.kind === "group"
                  ? `You were invited to group "${activeRoom.name}". Approve to start messaging.`
                  : `${activeRoom.name} wants to message you directly. Approve to start chatting.`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={respondRequestMutation.isPending}
                  onClick={() =>
                    respondRequestMutation.mutate({
                      roomId: activeRoom.id,
                      decision: "accept",
                    })
                  }
                  className="rounded-xl bg-accent px-3 py-1.5 font-bold text-white cursor-pointer"
                >
                  Approve Request
                </button>
                <button
                  type="button"
                  disabled={respondRequestMutation.isPending}
                  onClick={() =>
                    respondRequestMutation.mutate({
                      roomId: activeRoom.id,
                      decision: "decline",
                    })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 font-semibold text-ink-secondary cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

        {activeView.type !== "billing" &&
          activeRoom &&
          activeRoom.membershipStatus === "accepted" &&
          !activeRoom.isBlocked &&
          !activeRoom.canSend && (
            <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-ink">
              Waiting for approval — messaging unlocks once{" "}
              {activeRoom.kind === "dm"
                ? activeRoom.name
                : "at least one invited member"}{" "}
              approves the message request.
            </div>
          )}

        {/* Messages Feed */}
        <div ref={messagesFeedRef} className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeView.type === "billing" ? (
            <>
              {(!billingThread || billingThread.messages.length === 0) && (
                <p className="text-xs text-ink-muted">
                  No billing messages yet. Upload your QR payment proof or ask
                  an Admin below.
                </p>
              )}
              {billingThread?.messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-2xl p-3.5 text-xs space-y-2 ${
                    m.senderRole === "admin"
                      ? "mr-auto bg-surface-soft text-ink"
                      : "ml-auto border border-[var(--border-subtle)] bg-surface text-ink"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span className="font-bold uppercase">{m.senderRole}</span>
                    {m.proofStatus && (
                      <span className="rounded-full bg-canvas px-2 py-0.5 font-semibold uppercase text-accent">
                        {m.proofStatus}
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-ink">
                    <MathText text={m.body} />
                  </div>
                  {m.proofImageUrl && (
                    <a
                      href={m.proofImageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block"
                    >
                      <img
                        src={m.proofImageUrl}
                        alt="Payment proof"
                        className="max-h-52 rounded-xl border border-[var(--border-subtle)] object-contain"
                      />
                    </a>
                  )}
                </div>
              ))}
            </>
          ) : roomsError ? (
            <div
              role="alert"
              className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-ink"
            >
              Unable to connect to the chat channel service. Make sure the API
              server is restarted and latest database migrations have been
              applied.
            </div>
          ) : messagesLoading || !activeRoom ? (
            <p className="text-xs text-ink-muted">Loading messages...</p>
          ) : roomMessages.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No messages yet. Say hello or share a study question!
            </p>
          ) : (
            roomMessages.map((msg) => {
              const isOwnMessage = msg.senderUserId === user.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 rounded-2xl px-2 py-1.5 hover:bg-surface/60 ${
                    isOwnMessage ? "flex-row-reverse" : ""
                  }`}
                >
                  {msg.senderAvatarUrl ? (
                    <img
                      src={msg.senderAvatarUrl}
                      alt={msg.senderName}
                      className="h-9 w-9 shrink-0 rounded-full border border-[var(--border-subtle)] object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-extrabold text-accent">
                      {initialsOf(msg.senderName)}
                    </span>
                  )}
                  <div
                    className={`min-w-0 flex-1 space-y-1 ${
                      isOwnMessage ? "text-right" : ""
                    }`}
                  >
                    <div
                      className={`flex flex-wrap items-center gap-2 ${
                        isOwnMessage ? "justify-end" : ""
                      }`}
                    >
                      <span className="text-xs font-bold text-ink">
                        {msg.senderName}
                      </span>
                      <PresenceBadge status={msg.senderPresenceStatus} />
                      {msg.senderRole === "admin" && (
                        <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
                          Admin
                        </span>
                      )}
                      <span className="text-[10px] text-ink-muted">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>
                    {msg.body && (
                      <div className="text-sm text-ink break-words">
                        <MathText text={msg.body} />
                      </div>
                    )}
                    {msg.imageUrl && (
                      <div className="pt-1">
                        <a
                          href={msg.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block"
                        >
                          <img
                            src={msg.imageUrl}
                            alt="Chat attachment"
                            className="max-h-64 rounded-2xl border border-[var(--border-subtle)] object-contain"
                          />
                        </a>
                        {msg.imageSizeBytes !== null && (
                          <p className="mt-1 text-[10px] text-ink-muted">
                            Image · {formatBytes(msg.imageSizeBytes)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Billing Payment Proof Uploader (only in #billing-support) */}
        {activeView.type === "billing" && (
          <div className="border-t border-[var(--border-subtle)] bg-surface-soft/40 px-4 py-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">Submit Payment Proof</p>
              <p className="text-[11px] text-ink-muted">
                PNG, JPEG, or WebP · max 5 MB
              </p>
            </div>
            {proofError && (
              <p role="alert" className="text-xs text-red-700">
                {proofError}
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                aria-label="Select plan for proof"
                value={activePlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.programCode} · {p.name} (PHP {p.pricePhp})
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                className="text-xs text-ink-secondary file:mr-2 file:rounded-lg file:border-0 file:bg-accent/15 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-accent"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Reference note (optional)"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
                <button
                  type="button"
                  disabled={!proofFile || !activePlanId || submitProofMutation.isPending}
                  onClick={() => submitProofMutation.mutate()}
                  className="shrink-0 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {submitProofMutation.isPending ? "Uploading..." : "Send proof"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleComposerSubmit}
          className="border-t border-[var(--border-subtle)] bg-surface p-3.5 space-y-2"
        >
          {imageError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {imageError}
            </p>
          )}
          {imageFile && activeView.type !== "billing" && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs">
              <span className="truncate font-semibold text-ink">
                Attached: {imageFile.name} ({formatBytes(imageFile.size)})
              </span>
              <button
                type="button"
                onClick={() => {
                  setImageFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="ml-2 font-bold text-red-700 hover:underline cursor-pointer"
              >
                Remove
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            {activeView.type !== "billing" && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) =>
                    handleSelectChatImage(e.target.files?.[0] ?? null)
                  }
                  className="hidden"
                  aria-label="Attach chat image"
                />
                <button
                  type="button"
                  disabled={!canSendCurrentRoom}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach image (PNG, JPEG, WebP up to 5 MB)"
                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-accent disabled:opacity-50 cursor-pointer"
                >
                  + Image
                </button>
              </>
            )}
            <input
              type="text"
              disabled={!canSendCurrentRoom}
              placeholder={
                !canSendCurrentRoom
                  ? "Approve message request to start chatting..."
                  : activeView.type === "billing"
                    ? "Message #billing-support..."
                    : activeRoom?.kind === "dm"
                      ? `Message @${activeRoom.name}...`
                      : `Message #${activeRoom?.name ?? "global"}...`
              }
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2 text-sm text-ink disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={
                !canSendCurrentRoom ||
                (activeView.type === "billing"
                  ? !messageText.trim() || sendBillingMessageMutation.isPending
                  : (!messageText.trim() && !imageFile) ||
                    sendRoomMessageMutation.isPending)
              }
              className="shrink-0 rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              {sendRoomMessageMutation.isPending ||
              sendBillingMessageMutation.isPending
                ? "Sending..."
                : "Send"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function ChatRoomPage() {
  return (
    <WorkspaceShell title="Chat Room">
      <Suspense
        fallback={
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
            Loading chat room...
          </div>
        }
      >
        <ChatRoomContent />
      </Suspense>
    </WorkspaceShell>
  );
}
