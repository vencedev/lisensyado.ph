"use client";

import { useSyncExternalStore } from "react";

export const ACTIVE_PORTAL_KEY = "lisensyado-active-portal";
export const REVIEWEE_PORTAL_ID = "reviewee";
export const PREVIEW_PROGRAM_KEY = "lisensyado-preview-program";

function subscribeToKey(eventName: string) {
  return (onStoreChange: () => void) => {
    if (typeof window === "undefined") return () => {};
    window.addEventListener("storage", onStoreChange);
    window.addEventListener(eventName, onStoreChange);
    return () => {
      window.removeEventListener("storage", onStoreChange);
      window.removeEventListener(eventName, onStoreChange);
    };
  };
}

function getStorageSnapshot(key: string) {
  return () =>
    typeof window === "undefined"
      ? ""
      : (window.localStorage.getItem(key) ?? "");
}

function getServerSnapshot() {
  return "";
}

const subscribeToActivePortal = subscribeToKey("lisensyado:portal-changed");
const getActivePortalSnapshot = getStorageSnapshot(ACTIVE_PORTAL_KEY);

export function useActivePortalId() {
  return useSyncExternalStore(
    subscribeToActivePortal,
    getActivePortalSnapshot,
    getServerSnapshot,
  );
}

export function storeActivePortal(portalId: string) {
  window.localStorage.setItem(ACTIVE_PORTAL_KEY, portalId);
  window.dispatchEvent(new Event("lisensyado:portal-changed"));
}

const subscribeToPreviewProgram = subscribeToKey(
  "lisensyado:preview-program-changed",
);
const getPreviewProgramSnapshot = getStorageSnapshot(PREVIEW_PROGRAM_KEY);

export function usePreviewProgramId() {
  return useSyncExternalStore(
    subscribeToPreviewProgram,
    getPreviewProgramSnapshot,
    getServerSnapshot,
  );
}

export function storePreviewProgramId(programId: string) {
  window.localStorage.setItem(PREVIEW_PROGRAM_KEY, programId);
  window.dispatchEvent(new Event("lisensyado:preview-program-changed"));
}
