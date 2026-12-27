import { computeAnswerKeyStats } from './keyStats';
import { isNumericChoiceSet, isSpecialLockChoice } from './sbaLinter';
import type { ChoiceItem, QuestionItem, RandomizeOptions, TestDocument } from './types';

export interface ExtendedRandomizeOptions extends RandomizeOptions {
  autoLockSpecialChoices?: boolean;
  balancedShuffle?: boolean;
}

export interface GenerateVersionsOptions {
  count: number;
  baseSeed: number;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  autoLockSpecialChoices?: boolean;
  balancedShuffle?: boolean;
  labelStyle?: 'alpha' | 'numeric';
  updateTitle?: boolean;
}

export interface GeneratedTestVersion {
  label: string;
  versionNumber: number;
  seed: number;
  doc: TestDocument;
}

/**
 * Deterministic 32-bit PRNG (Mulberry32).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYatesShuffle<T>(arr: T[], rng: () => number): T[] {
  const result = arr.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

function cloneItems(items: QuestionItem[]): QuestionItem[] {
  return items.map((item) =>
    item.type === 'MultipleChoice'
      ? { ...item, choices: item.choices.map((c) => ({ ...c })) }
      : { ...item }
  );
}

function shuffleUnlockedChoices(
  choices: ChoiceItem[],
  rng: () => number,
  autoLockSpecialChoices = false
): ChoiceItem[] {
  const cloned = choices.map((c) => ({ ...c }));

  if (autoLockSpecialChoices && isNumericChoiceSet(cloned)) {
    return cloned;
  }

  const unlockedIndices: number[] = [];
  const unlockedChoices: ChoiceItem[] = [];

  for (let i = 0; i < cloned.length; i++) {
    const effectivelyLocked =
      cloned[i].locked || (autoLockSpecialChoices && isSpecialLockChoice(cloned[i].text));
    if (!effectivelyLocked) {
      unlockedIndices.push(i);
      unlockedChoices.push(cloned[i]);
    }
  }

  if (unlockedChoices.length <= 1) {
    return cloned;
  }

  const shuffled = fisherYatesShuffle(unlockedChoices, rng);
  for (let i = 0; i < unlockedIndices.length; i++) {
    cloned[unlockedIndices[i]] = shuffled[i];
  }

  return cloned;
}

function applyChoiceShuffle(
  items: QuestionItem[],
  rng: () => number,
  autoLockSpecialChoices: boolean
): QuestionItem[] {
  return items.map((item) => {
    if (item.type !== 'MultipleChoice') {
      return item;
    }
    return {
      ...item,
      choices: shuffleUnlockedChoices(item.choices, rng, autoLockSpecialChoices),
    };
  });
}

function scoreBalance(items: QuestionItem[]): {
  composite: number;
  variance: number;
  maxStreak: number;
} {
  const stats = computeAnswerKeyStats(items);
  const streakLen = stats.maxStreak.length;
  const streakPenalty = streakLen >= 3 ? streakLen * streakLen * 3 : streakLen * 1.5;
  return {
    composite: stats.variance * 4 + streakPenalty,
    variance: stats.variance,
    maxStreak: streakLen,
  };
}

const BALANCED_CANDIDATE_COUNT = 28;

export function randomizeTestDocument(
  doc: TestDocument,
  options: ExtendedRandomizeOptions
): TestDocument {
  const rng = mulberry32(options.seed);
  const autoLock = Boolean(options.autoLockSpecialChoices);
  const balanced = Boolean(options.balancedShuffle);

  let items = cloneItems(doc.items);

  if (options.shuffleQuestions) {
    items = fisherYatesShuffle(items, rng);
  }

  if (options.shuffleChoices) {
    if (balanced) {
      let bestItems: QuestionItem[] | null = null;
      let bestScore: { composite: number; variance: number; maxStreak: number } | null = null;

      for (let c = 0; c < BALANCED_CANDIDATE_COUNT; c++) {
        const candidateSeed =
          c === 0
            ? (options.seed >>> 0)
            : ((options.seed ^ Math.imul(c + 1, 0x9e3779b1)) >>> 0);
        const candidateRng = mulberry32(candidateSeed);
        const candidateItems = applyChoiceShuffle(cloneItems(items), candidateRng, autoLock);
        const score = scoreBalance(candidateItems);

        if (
          !bestScore ||
          score.composite < bestScore.composite ||
          (score.composite === bestScore.composite &&
            (score.variance < bestScore.variance ||
              (score.variance === bestScore.variance && score.maxStreak < bestScore.maxStreak)))
        ) {
          bestScore = score;
          bestItems = candidateItems;
        }
      }

      if (bestItems) {
        items = bestItems;
      }
    } else {
      items = applyChoiceShuffle(items, rng, autoLock);
    }
  }

  const testOptions =
    options.versionNumber !== undefined
      ? { ...doc.testOptions, currentTestVersion: options.versionNumber }
      : { ...doc.testOptions };

  return {
    ...doc,
    testOptions,
    items,
  };
}

function makeVersionLabel(index: number, style: 'alpha' | 'numeric'): string {
  if (style === 'numeric') {
    return `Version ${index + 1}`;
  }
  if (index < 26) {
    return `Paper ${String.fromCharCode(65 + index)}`;
  }
  return `Paper ${index + 1}`;
}

function appendTitleSuffix(title: string, label: string): string {
  const trimmed = title.trim();
  return trimmed ? `${trimmed} - ${label}` : label;
}

/**
 * Generates multiple independent randomized exam versions (Paper A, Paper B, ...)
 * without mutating masterDoc.
 */
export function generateTestVersions(
  masterDoc: TestDocument,
  options: GenerateVersionsOptions
): GeneratedTestVersion[] {
  const count = Math.max(0, Math.floor(options.count));
  if (count === 0) return [];

  const labelStyle = options.labelStyle ?? 'alpha';
  const updateTitle = Boolean(options.updateTitle);
  const results: GeneratedTestVersion[] = [];

  for (let i = 0; i < count; i++) {
    const versionNumber = i + 1;
    const label = makeVersionLabel(i, labelStyle);
    const seed = ((options.baseSeed >>> 0) + Math.imul(i, 104729)) >>> 0;

    const randomized = randomizeTestDocument(masterDoc, {
      shuffleQuestions: options.shuffleQuestions,
      shuffleChoices: options.shuffleChoices,
      seed,
      versionNumber,
      autoLockSpecialChoices: options.autoLockSpecialChoices,
      balancedShuffle: options.balancedShuffle,
    });

    const versionDoc: TestDocument = updateTitle
      ? {
          ...randomized,
          documentOptions: {
            ...randomized.documentOptions,
            titleGroup: {
              ...randomized.documentOptions.titleGroup,
              title: appendTitleSuffix(randomized.documentOptions.titleGroup.title, label),
            },
          },
          answerSheetOptions: {
            ...randomized.answerSheetOptions,
            titleGroup: {
              ...randomized.answerSheetOptions.titleGroup,
              title: randomized.answerSheetOptions.titleGroup.title.trim()
                ? appendTitleSuffix(randomized.answerSheetOptions.titleGroup.title, label)
                : randomized.answerSheetOptions.titleGroup.title,
            },
          },
        }
      : randomized;

    results.push({
      label,
      versionNumber,
      seed,
      doc: versionDoc,
    });
  }

  return results;
}
