import type {
  AssessmentAnswer,
  PublicAssessmentQuestion,
  PublicParsonsOrderQuestion,
} from "@learnforge/shared";

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextPseudoRandom(seed: number): number {
  let x = seed || 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

/**
 * Produces a deterministic shuffled order for parsons_order items.
 * Guarantees at least one item moves when items.length >= 2 so the learner
 * must actively inspect and order the steps.
 */
export function createShuffledParsonsOrder(
  question: PublicParsonsOrderQuestion,
): string[] {
  const original = question.items.map((item) => item.id);
  if (original.length < 2) {
    return original;
  }

  const result = [...original];
  let seed = hashSeed(question.id);

  for (let i = result.length - 1; i > 0; i -= 1) {
    seed = nextPseudoRandom(seed);
    const j = seed % (i + 1);
    const current = result[i];
    const swap = result[j];
    if (current !== undefined && swap !== undefined) {
      result[i] = swap;
      result[j] = current;
    }
  }

  const isIdentical = result.every((id, idx) => id === original[idx]);
  if (isIdentical) {
    const first = result.shift();
    if (first !== undefined) {
      result.push(first);
    }
  }

  return result;
}

export function createInitialAnswer(
  question: PublicAssessmentQuestion,
): AssessmentAnswer {
  switch (question.kind) {
    case "spot_the_bug":
      return {
        questionId: question.id,
        kind: "spot_the_bug",
        selectedLines: [],
      };
    case "parsons_order":
      return {
        questionId: question.id,
        kind: "parsons_order",
        orderedIds: createShuffledParsonsOrder(question),
      };
    case "config_fix":
      return {
        questionId: question.id,
        kind: "config_fix",
        value: "",
      };
    case "scenario_choice":
      return {
        questionId: question.id,
        kind: "scenario_choice",
        selectedOptionId: "",
      };
  }
}

export function buildInitialAnswerMap(
  questions: ReadonlyArray<PublicAssessmentQuestion>,
): Record<string, AssessmentAnswer> {
  const map: Record<string, AssessmentAnswer> = {};
  for (const question of questions) {
    map[question.id] = createInitialAnswer(question);
  }
  return map;
}

export function toggleSelectedLine(
  selectedLines: ReadonlyArray<number>,
  lineNumber: number,
): number[] {
  if (selectedLines.includes(lineNumber)) {
    return selectedLines
      .filter((line) => line !== lineNumber)
      .sort((a, b) => a - b);
  }
  return [...selectedLines, lineNumber].sort((a, b) => a - b);
}

export function moveOrderedItem(
  orderedIds: ReadonlyArray<string>,
  fromIndex: number,
  toIndex: number,
): string[] {
  if (
    fromIndex < 0 ||
    fromIndex >= orderedIds.length ||
    toIndex < 0 ||
    toIndex >= orderedIds.length ||
    fromIndex === toIndex
  ) {
    return [...orderedIds];
  }

  const next = [...orderedIds];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) {
    return [...orderedIds];
  }
  next.splice(toIndex, 0, moved);
  return next;
}

export function isQuestionAnswered(
  question: PublicAssessmentQuestion,
  answer: AssessmentAnswer | undefined,
): boolean {
  if (!answer || answer.kind !== question.kind) {
    return false;
  }

  switch (question.kind) {
    case "spot_the_bug":
      return answer.kind === "spot_the_bug" && answer.selectedLines.length > 0;
    case "parsons_order":
      return (
        answer.kind === "parsons_order" &&
        answer.orderedIds.length === question.items.length
      );
    case "config_fix":
      return answer.kind === "config_fix" && answer.value.trim().length > 0;
    case "scenario_choice":
      return (
        answer.kind === "scenario_choice" &&
        answer.selectedOptionId.trim().length > 0
      );
  }
}

export function collectCompleteAnswers(
  questions: ReadonlyArray<PublicAssessmentQuestion>,
  answerMap: Record<string, AssessmentAnswer>,
): AssessmentAnswer[] | null {
  const answers: AssessmentAnswer[] = [];
  for (const question of questions) {
    const answer = answerMap[question.id];
    if (!answer || !isQuestionAnswered(question, answer)) {
      return null;
    }
    answers.push(answer);
  }
  return answers;
}
