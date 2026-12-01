import type { ChoiceItem, QuestionItem, RandomizeOptions, TestDocument } from './types';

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

function shuffleUnlockedChoices(choices: ChoiceItem[], rng: () => number): ChoiceItem[] {
  const cloned = choices.map((c) => ({ ...c }));
  const unlockedIndices: number[] = [];
  const unlockedChoices: ChoiceItem[] = [];

  for (let i = 0; i < cloned.length; i++) {
    if (!cloned[i].locked) {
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

export function randomizeTestDocument(
  doc: TestDocument,
  options: RandomizeOptions
): TestDocument {
  const rng = mulberry32(options.seed);

  let items: QuestionItem[] = doc.items.map((item) =>
    item.type === 'MultipleChoice'
      ? { ...item, choices: item.choices.map((c) => ({ ...c })) }
      : { ...item }
  );

  if (options.shuffleQuestions) {
    items = fisherYatesShuffle(items, rng);
  }

  if (options.shuffleChoices) {
    items = items.map((item) => {
      if (item.type !== 'MultipleChoice') {
        return item;
      }
      return {
        ...item,
        choices: shuffleUnlockedChoices(item.choices, rng),
      };
    });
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
