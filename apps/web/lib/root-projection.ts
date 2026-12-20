export interface TopicTreeLike {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description?: string;
  sortOrder?: number;
  children?: TopicTreeLike[];
}

export interface RootTopicSummary {
  id: string;
  code: string;
  name: string;
}

export interface RootProjectionIndex {
  roots: RootTopicSummary[];
  bySubjectId: Map<string, RootTopicSummary>;
  byUniqueCode: Map<string, RootTopicSummary>;
}

export const UNMAPPED_TOPIC_LABEL = "Topic unavailable";

/**
 * Mirrors Courses root-projection rules on the client:
 * - Only `parentId === null` nodes are roots (no hard-coded codes).
 * - Deep descendants resolve to their ancestor root.
 * - Cycles, missing parents, and foreign references resolve to null.
 * - Unique exact same-Program code fallback is used only when subjectId is absent.
 */
export function buildRootProjectionIndex(
  tree: TopicTreeLike[],
): RootProjectionIndex {
  const flat: TopicTreeLike[] = [];
  const stack: TopicTreeLike[] = [...tree].reverse();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    flat.push(node);
    if (node.children?.length) {
      for (let i = node.children.length - 1; i >= 0; i -= 1) {
        stack.push(node.children[i]);
      }
    }
  }

  const byId = new Map<string, TopicTreeLike>();
  const roots: RootTopicSummary[] = [];
  for (const s of flat) {
    byId.set(s.id, s);
    if (s.parentId === null) {
      roots.push({ id: s.id, code: s.code, name: s.name });
    }
  }

  const bySubjectId = new Map<string, RootTopicSummary>();
  for (const s of flat) {
    let cursor: TopicTreeLike | undefined = s;
    const seen = new Set<string>();
    let resolved: RootTopicSummary | null = null;
    while (cursor) {
      if (seen.has(cursor.id)) {
        resolved = null;
        break;
      }
      seen.add(cursor.id);
      if (cursor.parentId === null) {
        resolved = { id: cursor.id, code: cursor.code, name: cursor.name };
        break;
      }
      const parent = byId.get(cursor.parentId);
      if (!parent) {
        resolved = null;
        break;
      }
      cursor = parent;
    }
    if (resolved) bySubjectId.set(s.id, resolved);
  }

  const codeCounts = new Map<string, number>();
  for (const s of flat) {
    codeCounts.set(s.code, (codeCounts.get(s.code) ?? 0) + 1);
  }
  const byUniqueCode = new Map<string, RootTopicSummary>();
  for (const s of flat) {
    if (codeCounts.get(s.code) === 1) {
      const root = bySubjectId.get(s.id);
      if (root) byUniqueCode.set(s.code, root);
    }
  }

  return { roots, bySubjectId, byUniqueCode };
}

export function resolveRootTopic(
  index: RootProjectionIndex,
  ref: { subjectId?: string | null; subjectCode?: string | null },
): RootTopicSummary | null {
  if (ref.subjectId) return index.bySubjectId.get(ref.subjectId) ?? null;
  if (ref.subjectCode) return index.byUniqueCode.get(ref.subjectCode) ?? null;
  return null;
}

export function displayRootTopicCode(
  index: RootProjectionIndex,
  ref: { subjectId?: string | null; subjectCode?: string | null },
): string {
  return resolveRootTopic(index, ref)?.code ?? UNMAPPED_TOPIC_LABEL;
}

/**
 * Validates that a return/next query param is a safe internal relative path.
 */
export function sanitizeInternalReturnTo(
  value: string | null | undefined,
  fallback = "/",
): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}
