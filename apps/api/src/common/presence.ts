export const PRESENCE_MODES = ['online', 'focus', 'break', 'offline'] as const;

export type PresenceMode = (typeof PRESENCE_MODES)[number];

const PRESENCE_TTL_MS = 2 * 60 * 1000;

export function resolveEffectivePresenceStatus(
  mode: string | null | undefined,
  lastActiveAt: Date | null | undefined,
  nowMs = Date.now(),
): PresenceMode {
  if (mode === 'offline' || !lastActiveAt) {
    return 'offline';
  }
  if (nowMs - lastActiveAt.getTime() > PRESENCE_TTL_MS) {
    return 'offline';
  }
  if (mode === 'focus' || mode === 'break') {
    return mode;
  }
  return 'online';
}
