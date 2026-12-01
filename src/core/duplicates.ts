import type { DuplicateGroup, QuestionItem } from './types';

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
