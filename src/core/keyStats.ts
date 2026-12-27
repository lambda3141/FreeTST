import type { QuestionItem, TestDocument } from './types';

export interface ChoiceDistributionEntry {
  letter: string;
  index: number;
  count: number;
  percentage: number;
}

export interface AnswerStreak {
  letter: string;
  length: number;
  /** 1-based active question number where the longest streak starts (0 if none) */
  startQuestionNumber: number;
}

export interface AnswerKeyStats {
  totalActiveMcq: number;
  keyedMcqCount: number;
  maxChoiceCount: number;
  distribution: ChoiceDistributionEntry[];
  counts: Record<string, number>;
  percentages: Record<string, number>;
  maxStreak: AnswerStreak;
  variance: number;
  isImbalanced: boolean;
}

function letterForIndex(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * Computes answer-key distribution (A, B, C, D, E...), consecutive-letter streak,
 * variance, and imbalance flag across active MCQ items.
 */
export function computeAnswerKeyStats(items: QuestionItem[]): AnswerKeyStats {
  const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  let totalActiveMcq = 0;
  let keyedMcqCount = 0;
  let maxChoiceCount = 0;

  let activeQuestionNumber = 0;
  let currentStreakLetter = '';
  let currentStreakLen = 0;
  let currentStreakStart = 0;

  let bestStreakLetter = '';
  let bestStreakLen = 0;
  let bestStreakStart = 0;

  for (const item of items) {
    if (!item.isActive) continue;
    activeQuestionNumber += 1;

    if (item.type !== 'MultipleChoice') {
      // Non-MCQ breaks consecutive MCQ answer letter streaks on the paper
      currentStreakLetter = '';
      currentStreakLen = 0;
      currentStreakStart = 0;
      continue;
    }

    totalActiveMcq += 1;
    if (item.choices.length > maxChoiceCount) {
      maxChoiceCount = item.choices.length;
    }

    const correctIdx = item.choices.findIndex((c) => c.isCorrect);
    if (correctIdx < 0) {
      currentStreakLetter = '';
      currentStreakLen = 0;
      currentStreakStart = 0;
      continue;
    }

    keyedMcqCount += 1;
    const letter = letterForIndex(correctIdx);
    counts[letter] = (counts[letter] ?? 0) + 1;

    if (letter === currentStreakLetter) {
      currentStreakLen += 1;
    } else {
      currentStreakLetter = letter;
      currentStreakLen = 1;
      currentStreakStart = activeQuestionNumber;
    }

    if (currentStreakLen > bestStreakLen) {
      bestStreakLen = currentStreakLen;
      bestStreakLetter = currentStreakLetter;
      bestStreakStart = currentStreakStart;
    }
  }

  // Determine how many option slots to include in distribution/variance
  const slotCount = totalActiveMcq === 0 ? 4 : Math.max(4, maxChoiceCount);
  const percentages: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const distribution: ChoiceDistributionEntry[] = [];

  for (let i = 0; i < slotCount; i++) {
    const letter = letterForIndex(i);
    const count = counts[letter] ?? 0;
    counts[letter] = count;
    const pct = keyedMcqCount > 0 ? Math.round((count / keyedMcqCount) * 1000) / 10 : 0;
    percentages[letter] = pct;
    distribution.push({
      letter,
      index: i,
      count,
      percentage: pct,
    });
  }

  // Variance across active option slots (using actual observed slot width, min 2)
  const effectiveSlots = maxChoiceCount >= 2 ? maxChoiceCount : 4;
  let variance = 0;
  let isImbalanced = false;

  if (keyedMcqCount > 0) {
    const mean = keyedMcqCount / effectiveSlots;
    let sumSq = 0;
    let maxCount = 0;
    let minCount = Infinity;

    for (let i = 0; i < effectiveSlots; i++) {
      const c = counts[letterForIndex(i)] ?? 0;
      sumSq += (c - mean) * (c - mean);
      if (c > maxCount) maxCount = c;
      if (c < minCount) minCount = c;
    }
    variance = sumSq / effectiveSlots;

    if (keyedMcqCount >= 4) {
      const expectedShare = 1 / effectiveSlots;
      const maxShare = maxCount / keyedMcqCount;
      const minShare = minCount / keyedMcqCount;

      const skewedHigh = maxShare > expectedShare + 0.15 && maxCount - mean >= 2;
      const skewedLow = keyedMcqCount >= 8 && minShare < Math.max(0, expectedShare - 0.15);
      const longStreak = bestStreakLen >= 4;

      isImbalanced = skewedHigh || skewedLow || longStreak;
    }
  }

  return {
    totalActiveMcq,
    keyedMcqCount,
    maxChoiceCount,
    distribution,
    counts,
    percentages,
    maxStreak: {
      letter: bestStreakLetter,
      length: bestStreakLen,
      startQuestionNumber: bestStreakStart,
    },
    variance,
    isImbalanced,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function makeStemSnippet(stem: string, maxLen = 80): string {
  const collapsed = stem.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 3).trimEnd()}...`;
}

function getItemKeyLabel(item: QuestionItem, lettering: TestDocument['documentOptions']['mcLettering']): string {
  if (item.type !== 'MultipleChoice') {
    return 'SAQ';
  }
  const correctIndices: number[] = [];
  for (let i = 0; i < item.choices.length; i++) {
    if (item.choices[i].isCorrect) {
      correctIndices.push(i);
    }
  }
  if (correctIndices.length === 0) return '-';
  return correctIndices
    .map((idx) => {
      if (lettering === 'Numeric') return String(idx + 1);
      if (lettering === 'LowerAlpha') return String.fromCharCode(97 + idx);
      return String.fromCharCode(65 + idx);
    })
    .join('/');
}

/**
 * Produces an RFC-4180 CSV cross-reference table mapping each original item
 * to its question number and correct answer letter across Paper A, Paper B, Paper C, etc.
 * Pass `masterDoc` to preserve exact master document ordering even when every item has `originalIndex === 0`.
 */
export function buildVersionCrossReference(
  versions: Array<{ label: string; doc: TestDocument }>,
  masterDoc?: TestDocument
): string {
  if (versions.length === 0) return '';

  // Collect canonical item list keyed by item.id
  let canonicalItems: Array<{ item: QuestionItem; firstSeen: number }>;

  if (masterDoc) {
    const canonicalMap = new Map<string, { item: QuestionItem; firstSeen: number }>();
    let seenSeq = 0;
    for (const item of masterDoc.items) {
      if (!canonicalMap.has(item.id)) {
        canonicalMap.set(item.id, { item, firstSeen: seenSeq++ });
      }
    }
    for (const version of versions) {
      for (const item of version.doc.items) {
        if (!canonicalMap.has(item.id)) {
          canonicalMap.set(item.id, { item, firstSeen: seenSeq++ });
        }
      }
    }
    canonicalItems = Array.from(canonicalMap.values());
  } else {
    const canonicalMap = new Map<string, { item: QuestionItem; firstSeen: number }>();
    let seenSeq = 0;
    for (const version of versions) {
      for (const item of version.doc.items) {
        if (!canonicalMap.has(item.id)) {
          canonicalMap.set(item.id, { item, firstSeen: seenSeq++ });
        }
      }
    }

    canonicalItems = Array.from(canonicalMap.values()).sort((a, b) => {
      if (a.item.originalIndex !== b.item.originalIndex) {
        return a.item.originalIndex - b.item.originalIndex;
      }
      return a.firstSeen - b.firstSeen;
    });
  }

  // Build per-version lookup of active question number & answer key
  const versionLookups = versions.map((version) => {
    const map = new Map<string, { qNum: string; key: string }>();
    let activeNum = 0;
    for (const item of version.doc.items) {
      if (item.isActive) {
        activeNum += 1;
        map.set(item.id, {
          qNum: String(activeNum),
          key: getItemKeyLabel(item, version.doc.documentOptions.mcLettering),
        });
      } else {
        map.set(item.id, {
          qNum: 'Inactive',
          key: '-',
        });
      }
    }
    return map;
  });

  const headers: string[] = ['Original #', 'Type', 'Stem Snippet'];
  for (const version of versions) {
    headers.push(`${version.label} Q#`, `${version.label} Key`);
  }

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (let i = 0; i < canonicalItems.length; i++) {
    const { item } = canonicalItems[i];
    const row: string[] = [
      String(i + 1),
      item.type === 'MultipleChoice' ? 'MCQ' : 'SAQ',
      makeStemSnippet(item.stem),
    ];

    for (const lookup of versionLookups) {
      const entry = lookup.get(item.id);
      row.push(entry ? entry.qNum : '-', entry ? entry.key : '-');
    }

    rows.push(row.map(escapeCsvCell).join(','));
  }

  return rows.join('\r\n');
}
