import { XMLParser } from 'fast-xml-parser';
import { normalizeStem } from './duplicates';
import { parseTstXml } from './tstParser';
import type { ChoiceItem, MultipleChoiceItem, QuestionItem, ShortAnswerItem } from './types';

export interface TstImportFileInput {
  name: string;
  content: string;
}

export interface TstImportedEntry {
  item: QuestionItem;
  sourceFile: string;
  isDuplicateInCurrent: boolean;
}

export interface TstImportFileSummary {
  fileName: string;
  itemCount: number;
  mcqCount: number;
  saqCount: number;
  skippedUnsupportedCount: number;
  skippedTypes: string[];
  error?: string;
}

export interface TstImportBatchResult {
  entries: TstImportedEntry[];
  files: TstImportFileSummary[];
}

const DERIVED_ITEM_RAW_KEYS = new Set([
  'ItemGuid',
  'Index',
  'ItemIndex',
  'OriginalIndex',
  'QuestionNumber',
  'MyTypeCount',
  'MyTypeCountOfTotal',
  'MyTypeAndCount',
  'MyItemCountOfTotal',
  'MyQuestionCountOfTotal',
  'FileIndex',
  'FileName',
  'ImportedItemIndex',
  'QueuedItemGuid',
]);

const DERIVED_CHOICE_RAW_KEYS = new Set(['Identity', 'Index']);

function generateGuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function stripRawProperties(
  raw: Record<string, { type: string; value: string }> | undefined,
  keysToStrip: Set<string>
): Record<string, { type: string; value: string }> | undefined {
  if (!raw) return undefined;
  const cleaned: Record<string, { type: string; value: string }> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!keysToStrip.has(key)) {
      cleaned[key] = { ...val };
    }
  }
  return cleaned;
}

interface OrderedNode {
  [tagName: string]: OrderedNode[] | Record<string, string> | string | undefined;
  ':@'?: Record<string, string>;
}

function inspectUnsupportedTestDataTypes(xml: string): { count: number; types: string[] } {
  const cleanXml = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
  const match = cleanXml.match(/<TestData\b[^>]*>([\s\S]*?)<\/TestData>/);
  if (!match) return { count: 0, types: [] };

  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
  });

  const parsed = parser.parse(match[0]) as OrderedNode[];
  const testDataNode = parsed.find((n) => 'TestData' in n);
  if (!testDataNode || !Array.isArray(testDataNode.TestData)) {
    return { count: 0, types: [] };
  }

  let count = 0;
  const typesSet = new Set<string>();
  for (const child of testDataNode.TestData) {
    const tag = Object.keys(child).find((k) => k !== ':@' && k !== '#text');
    if (!tag) continue;
    if (tag !== 'ShortAnswer' && tag !== 'MultipleChoice') {
      count += 1;
      typesSet.add(tag);
    }
  }

  return { count, types: Array.from(typesSet) };
}

export function cloneImportedQuestionItem(item: QuestionItem, originalIndex: number): QuestionItem {
  const freshId = generateGuid();
  const cleanedRaw = stripRawProperties(item.rawProperties, DERIVED_ITEM_RAW_KEYS);

  if (item.type === 'MultipleChoice') {
    const clonedChoices: ChoiceItem[] = item.choices.map((ch) => ({
      ...ch,
      id: generateGuid(),
      active: 0,
      rawProperties: stripRawProperties(ch.rawProperties, DERIVED_CHOICE_RAW_KEYS),
    }));

    const clonedMcq: MultipleChoiceItem = {
      ...item,
      id: freshId,
      originalIndex,
      numberOfChoicesColumns: Math.max(1, item.numberOfChoicesColumns || 1),
      randomActivationLimit: Math.max(2, item.randomActivationLimit || clonedChoices.length || 4),
      choices: clonedChoices,
      rawProperties: cleanedRaw,
    };
    return clonedMcq;
  }

  const clonedSaq: ShortAnswerItem = {
    ...item,
    id: freshId,
    originalIndex,
    extraLines: Math.max(0, item.extraLines || 0),
    rawProperties: cleanedRaw,
  };
  return clonedSaq;
}

export function parseTstForImport(
  files: TstImportFileInput[],
  existingItems: QuestionItem[] = []
): TstImportBatchResult {
  const existingStems = new Set<string>();
  for (const it of existingItems) {
    const norm = normalizeStem(it.stem);
    if (norm) existingStems.add(norm);
  }

  const entries: TstImportedEntry[] = [];
  const summaries: TstImportFileSummary[] = [];

  for (const file of files) {
    try {
      const parsed = parseTstXml(file.content);
      const unsupported = inspectUnsupportedTestDataTypes(file.content);
      let mcqCount = 0;
      let saqCount = 0;

      for (const rawItem of parsed.items) {
        const cloned = cloneImportedQuestionItem(rawItem, entries.length);
        if (cloned.type === 'MultipleChoice') mcqCount += 1;
        else saqCount += 1;

        const norm = normalizeStem(cloned.stem);
        entries.push({
          item: cloned,
          sourceFile: file.name,
          isDuplicateInCurrent: norm.length > 0 && existingStems.has(norm),
        });
      }

      summaries.push({
        fileName: file.name,
        itemCount: parsed.items.length,
        mcqCount,
        saqCount,
        skippedUnsupportedCount: unsupported.count,
        skippedTypes: unsupported.types,
      });
    } catch (err) {
      summaries.push({
        fileName: file.name,
        itemCount: 0,
        mcqCount: 0,
        saqCount: 0,
        skippedUnsupportedCount: 0,
        skippedTypes: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { entries, files: summaries };
}
