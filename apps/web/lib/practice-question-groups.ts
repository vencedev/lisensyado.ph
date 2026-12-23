export type ProblemGroupQuestion = {
  id: string;
  sourceLessonId?: string | null;
  groupId?: string | null;
  groupOrder?: number | null;
};

export function problemGroupKeyForQuestion(
  question: ProblemGroupQuestion,
): string | null {
  if (!question.groupId) return null;
  return `${question.sourceLessonId ?? "unlinked"}::${question.groupId}`;
}

export function buildProblemUnits<T extends ProblemGroupQuestion>(
  questions: T[],
): T[][] {
  const units: T[][] = [];
  const groups = new Map<string, T[]>();

  for (const question of questions) {
    const key = problemGroupKeyForQuestion(question);
    if (!key) {
      units.push([question]);
      continue;
    }

    const group = groups.get(key);
    if (group) {
      group.push(question);
    } else {
      const unit = [question];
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

export function shuffleProblemUnits<T>(units: T[][]): T[][] {
  const shuffled = units.map((unit) => [...unit]);
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return shuffled;
}

export function selectRandomProblemUnits<T extends ProblemGroupQuestion>(
  questions: T[],
  maxProblems: number,
): T[] {
  return shuffleProblemUnits(buildProblemUnits(questions))
    .slice(0, maxProblems)
    .flat();
}

export function countProblemUnits(questions: ProblemGroupQuestion[]): number {
  return buildProblemUnits(questions).length;
}
