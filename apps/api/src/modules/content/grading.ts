export function gradeAnswer(
  type: string,
  answerKey: string,
  submitted: string,
): boolean {
  if (type === 'numerical') {
    const expected = Number(answerKey);
    const actual = Number(submitted.trim());
    return Number.isFinite(actual) && Math.abs(actual - expected) <= 0.01;
  }
  return submitted.trim() === answerKey.trim();
}
