import { describe, expect, it } from 'vitest';
import {
  buildRootProjectionIndex,
  flattenTopicTreeNodes,
  resolveRootTopic,
} from './root-projection.js';

describe('root-projection', () => {
  it('resolves roots to themselves and deep descendants to their ancestor root', () => {
    const index = buildRootProjectionIndex([
      { id: 'r1', parentId: null, code: 'PSAD', name: 'Structural' },
      { id: 'c1', parentId: 'r1', code: 'STEEL', name: 'Steel Design' },
      { id: 'g1', parentId: 'c1', code: 'TENSION', name: 'Tension Members' },
    ]);

    expect(index.roots).toEqual([
      { id: 'r1', code: 'PSAD', name: 'Structural' },
    ]);
    expect(resolveRootTopic(index, { subjectId: 'r1' })?.code).toBe('PSAD');
    expect(resolveRootTopic(index, { subjectId: 'c1' })?.code).toBe('PSAD');
    expect(resolveRootTopic(index, { subjectId: 'g1' })?.code).toBe('PSAD');
    expect(resolveRootTopic(index, { subjectCode: 'TENSION' })?.code).toBe(
      'PSAD',
    );
  });

  it('treats cycles, missing parents, and foreign ids as explicitly unresolved', () => {
    const index = buildRootProjectionIndex([
      { id: 'a', parentId: 'b', code: 'A', name: 'Cycle A' },
      { id: 'b', parentId: 'a', code: 'B', name: 'Cycle B' },
      { id: 'orphan', parentId: 'missing-parent', code: 'ORPH', name: 'Orphan' },
    ]);

    expect(index.roots).toEqual([]);
    expect(resolveRootTopic(index, { subjectId: 'a' })).toBeNull();
    expect(resolveRootTopic(index, { subjectId: 'orphan' })).toBeNull();
    expect(resolveRootTopic(index, { subjectId: 'foreign-id' })).toBeNull();
  });

  it('never uses ambiguous duplicate codes as a fallback', () => {
    const index = buildRootProjectionIndex([
      { id: 'r1', parentId: null, code: 'MSTE', name: 'Math' },
      { id: 'r2', parentId: null, code: 'HGE', name: 'Hydraulics' },
      { id: 'c1', parentId: 'r1', code: 'DUP', name: 'Dup 1' },
      { id: 'c2', parentId: 'r2', code: 'DUP', name: 'Dup 2' },
    ]);

    expect(resolveRootTopic(index, { subjectCode: 'DUP' })).toBeNull();
    expect(resolveRootTopic(index, { subjectId: 'c2' })?.code).toBe('HGE');
  });

  it('flattens a recursive topic tree preserving depth-first order', () => {
    const flat = flattenTopicTreeNodes([
      {
        id: 'r1',
        parentId: null,
        code: 'R1',
        name: 'Root 1',
        children: [{ id: 'c1', parentId: 'r1', code: 'C1', name: 'Child 1', children: [] }],
      },
      { id: 'r2', parentId: null, code: 'R2', name: 'Root 2', children: [] },
    ]);
    expect(flat.map((n) => n.code)).toEqual(['R1', 'C1', 'R2']);
  });
});
