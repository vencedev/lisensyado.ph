export interface RootTopicNode {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description?: string;
  sortOrder?: number;
}

export interface RootTopicSummary {
  id: string;
  code: string;
  name: string;
}

export interface RootProjectionIndex {
  /** All configured root topics (`parentId === null`) in incoming order. */
  roots: RootTopicSummary[];
  /** Maps any valid subject ID (root or deep descendant) to its root summary. Unresolved/cyclic/foreign IDs are absent. */
  bySubjectId: Map<string, RootTopicSummary>;
  /** Maps unique exact same-Program codes to their root summary (only when unambiguous). */
  byUniqueCode: Map<string, RootTopicSummary>;
}

/**
 * Pure, cycle-safe root projection index for a single Program's subjects.
 *
 * Rules:
 * - Only `parentId === null` nodes are roots (no hard-coded or renamed codes).
 * - Cycles, missing parents, and foreign references resolve to `null` (unresolved).
 * - Never invents a fake root or aliases a code.
 */
export function buildRootProjectionIndex(
  subjects: RootTopicNode[],
): RootProjectionIndex {
  const byId = new Map<string, RootTopicNode>();
  const roots: RootTopicSummary[] = [];

  for (const s of subjects) {
    byId.set(s.id, s);
    if (s.parentId === null) {
      roots.push({ id: s.id, code: s.code, name: s.name });
    }
  }

  const bySubjectId = new Map<string, RootTopicSummary>();

  for (const s of subjects) {
    let cursor: RootTopicNode | undefined = s;
    const seen = new Set<string>();
    let resolved: RootTopicSummary | null = null;

    while (cursor) {
      if (seen.has(cursor.id)) {
        // Cycle detected -> explicitly unresolved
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
        // Missing / foreign parent -> explicitly unresolved
        resolved = null;
        break;
      }
      cursor = parent;
    }

    if (resolved) {
      bySubjectId.set(s.id, resolved);
    }
  }

  // Unique exact code fallback (used only when subjectId is absent)
  const codeCounts = new Map<string, number>();
  for (const s of subjects) {
    codeCounts.set(s.code, (codeCounts.get(s.code) ?? 0) + 1);
  }
  const byUniqueCode = new Map<string, RootTopicSummary>();
  for (const s of subjects) {
    if (codeCounts.get(s.code) === 1) {
      const root = bySubjectId.get(s.id);
      if (root) {
        byUniqueCode.set(s.code, root);
      }
    }
  }

  return { roots, bySubjectId, byUniqueCode };
}

/**
 * Resolves a content item's subject reference to its configured root topic.
 * Prefers `subjectId`; falls back to unique exact same-Program `subjectCode` only when `subjectId` is absent.
 */
export function resolveRootTopic(
  index: RootProjectionIndex,
  ref: { subjectId?: string | null; subjectCode?: string | null },
): RootTopicSummary | null {
  if (ref.subjectId) {
    return index.bySubjectId.get(ref.subjectId) ?? null;
  }
  if (ref.subjectCode) {
    return index.byUniqueCode.get(ref.subjectCode) ?? null;
  }
  return null;
}

/** Flattens a recursive SubjectTreeDto-like array into a flat node list. */
export function flattenTopicTreeNodes<
  T extends RootTopicNode & { children?: T[] },
>(tree: T[]): RootTopicNode[] {
  const out: RootTopicNode[] = [];
  const stack: T[] = [...tree].reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    out.push({
      id: node.id,
      parentId: node.parentId,
      code: node.code,
      name: node.name,
      description: node.description,
      sortOrder: node.sortOrder,
    });
    if (node.children?.length) {
      for (let i = node.children.length - 1; i >= 0; i -= 1) {
        stack.push(node.children[i]);
      }
    }
  }
  return out;
}
