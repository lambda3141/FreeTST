import type { DuplicateGroup, QuestionItem } from './types';

export interface NearDuplicatePair {
  itemAId: string;
  itemBId: string;
  /** 1-based display index of item A */
  indexA: number;
  /** 1-based display index of item B */
  indexB: number;
  stemA: string;
  stemB: string;
  /** Combined similarity score in [0, 1] */
  similarity: number;
}

export function normalizeStem(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findDuplicates(items: QuestionItem[]): DuplicateGroup[] {
  const groups = new Map<
    string,
    { itemIds: string[]; indices: number[]; sampleStem: string }
  >();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const normalized = normalizeStem(item.stem);
    if (!normalized) {
      continue;
    }

    const existing = groups.get(normalized);
    if (existing) {
      existing.itemIds.push(item.id);
      existing.indices.push(i + 1);
    } else {
      groups.set(normalized, {
        itemIds: [item.id],
        indices: [i + 1],
        sampleStem: item.stem,
      });
    }
  }

  const result: DuplicateGroup[] = [];
  for (const [normalizedStem, group] of groups.entries()) {
    if (group.itemIds.length >= 2) {
      result.push({
        normalizedStem,
        itemIds: group.itemIds,
        indices: group.indices,
        sampleStem: group.sampleStem,
      });
    }
  }

  return result;
}

interface StemSignature {
  item: QuestionItem;
  index: number; // 1-based
  normalized: string;
  tokens: Set<string>;
  trigrams: Map<string, number>;
  trigramTotal: number;
}

function buildTrigramMultiset(text: string): { map: Map<string, number>; total: number } {
  const map = new Map<string, number>();
  if (text.length === 0) return { map, total: 0 };
  if (text.length < 3) {
    map.set(text, 1);
    return { map, total: 1 };
  }
  const total = text.length - 2;
  for (let i = 0; i < total; i++) {
    const gram = text.slice(i, i + 3);
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return { map, total };
}

function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const tok of smaller) {
    if (larger.has(tok)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function trigramDice(
  a: Map<string, number>,
  totalA: number,
  b: Map<string, number>,
  totalB: number
): number {
  const denom = totalA + totalB;
  if (denom === 0) return 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const [gram, countA] of smaller.entries()) {
    const countB = larger.get(gram);
    if (countB !== undefined) {
      intersection += countA < countB ? countA : countB;
    }
  }
  return (2 * intersection) / denom;
}

/**
 * Finds near-duplicate question stems using a blend of word-token Jaccard
 * and character 3-gram Sorensen-Dice similarity, excluding exact duplicates
 * already reported by findDuplicates().
 */
export function findNearDuplicates(
  items: QuestionItem[],
  threshold = 0.72
): NearDuplicatePair[] {
  const signatures: StemSignature[] = [];

  for (let i = 0; i < items.length; i++) {
    const normalized = normalizeStem(items[i].stem);
    if (!normalized) continue;

    const tokens = new Set(normalized.split(' ').filter(Boolean));
    const { map, total } = buildTrigramMultiset(normalized);
    signatures.push({
      item: items[i],
      index: i + 1,
      normalized,
      tokens,
      trigrams: map,
      trigramTotal: total,
    });
  }

  const pairs: NearDuplicatePair[] = [];

  for (let i = 0; i < signatures.length; i++) {
    const sigA = signatures[i];
    for (let j = i + 1; j < signatures.length; j++) {
      const sigB = signatures[j];

      // Exclude exact duplicates already reported by findDuplicates
      if (sigA.normalized === sigB.normalized) {
        continue;
      }

      // Exact mathematical upper-bound early exit (zero false negatives)
      const maxJaccard =
        Math.min(sigA.tokens.size, sigB.tokens.size) /
        Math.max(sigA.tokens.size, sigB.tokens.size);
      const maxDice =
        (2 * Math.min(sigA.trigramTotal, sigB.trigramTotal)) /
        (sigA.trigramTotal + sigB.trigramTotal);
      if (0.5 * maxJaccard + 0.5 * maxDice < threshold) {
        continue;
      }

      const jaccard = tokenJaccard(sigA.tokens, sigB.tokens);
      const dice = trigramDice(
        sigA.trigrams,
        sigA.trigramTotal,
        sigB.trigrams,
        sigB.trigramTotal
      );
      const similarity = Math.round(((jaccard + dice) / 2) * 10000) / 10000;

      if (similarity >= threshold) {
        pairs.push({
          itemAId: sigA.item.id,
          itemBId: sigB.item.id,
          indexA: sigA.index,
          indexB: sigB.index,
          stemA: sigA.item.stem,
          stemB: sigB.item.stem,
          similarity,
        });
      }
    }
  }

  pairs.sort((a, b) => {
    if (b.similarity !== a.similarity) return b.similarity - a.similarity;
    if (a.indexA !== b.indexA) return a.indexA - b.indexA;
    return a.indexB - b.indexB;
  });

  return pairs;
}
