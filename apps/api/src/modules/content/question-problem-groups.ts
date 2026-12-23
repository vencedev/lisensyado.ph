export type GroupedQuestion = {
  id: string;
  sourceLessonId: string | null;
  groupKey: string | null;
  groupOrder: number | null;
};

export function groupQuestionRowsByProblem<T extends GroupedQuestion>(
  rows: T[],
): T[][] {
  const units: T[][] = [];
  const groups = new Map<string, T[]>();

  for (const row of rows) {
    if (!row.groupKey) {
      units.push([row]);
      continue;
    }

    const key = `${row.sourceLessonId ?? 'unlinked'}::${row.groupKey}`;
    const group = groups.get(key);
    if (group) {
      group.push(row);
    } else {
      const unit = [row];
      groups.set(key, unit);
      units.push(unit);
    }
  }

  for (const unit of groups.values()) {
    unit.sort(
      (a, b) =>
        (a.groupOrder ?? Number.MAX_SAFE_INTEGER) -
        (b.groupOrder ?? Number.MAX_SAFE_INTEGER),
    );
  }

  return units;
}
