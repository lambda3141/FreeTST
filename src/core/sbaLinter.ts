import type { ChoiceItem, MultipleChoiceItem, QuestionItem } from './types';

export type LintSeverity = 'error' | 'warning';

export type LintRuleId =
  | 'empty-stem'
  | 'too-few-choices'
  | 'empty-choice'
  | 'no-correct-choice'
  | 'multiple-correct-choices'
  | 'duplicate-choices'
  | 'missing-saq-answer'
  | 'zero-marks'
  | 'longest-option-cue'
  | 'absolute-terms'
  | 'all-none-of-above'
  | 'unlocked-special-choice'
  | 'unemphasized-negative-stem'
  | 'unordered-numeric-choices'
  | 'unlocked-numeric-choices';

export interface LintIssue {
  itemId: string;
  /** 1-based question index when produced by lintTestItems */
  itemIndex: number;
  severity: LintSeverity;
  ruleId: LintRuleId;
  message: string;
  fixable?: boolean;
}

export interface LintSummary {
  issues: LintIssue[];
  errorCount: number;
  warningCount: number;
  byItemId: Record<string, LintIssue[]>;
}

const SPECIAL_LOCK_PATTERNS: RegExp[] = [
  /^(all|none)\s+of\s+(the\s+)?(above|below|preceding|following|foregoing|mentioned|listed|options?|choices?|statements?|these|those|them)\b/i,
  /^(all|none)\s+(are\s+)?(correct|true|false|incorrect|apply|applicable)\b/i,
  /^both\s+(of\s+)?(the\s+)?(above|these|those|them)\b/i,
  /^both\s*\(?[a-f]\)?\s*(and|&)\s*\(?[a-f]\)?\b/i,
  /^either\s*\(?[a-f]\)?\s*or\s*\(?[a-f]\)?\b/i,
  /^neither\s*\(?[a-f]\)?\s*nor\s*\(?[a-f]\)?\b/i,
  /^only\s*\(?[a-f]\)?\s*(and|&)\s*\(?[a-f]\)?$/i,
  /^\(?[a-f]\)?\s*(and|&)\s*\(?[a-f]\)?(\s+(only|both))?$/i,
  /^\(?[a-f]\)?\s*,\s*\(?[a-f]\)?\s*,?\s*(and|&)\s*\(?[a-f]\)?(\s+only)?$/i,
];

const ABSOLUTE_TERMS_REGEX = /\b(always|never|only|exclusively|impossible)\b/gi;

const NEGATIVE_STEM_WORDS_REGEX = /\b(except|not|least|incorrect|false|contraindicated)\b/gi;

const FALSE_CLINICAL_COLLOCATION = /^\s*-?\s*(positives?|negatives?|lumens?|aneurysms?|labou?rs?|alarms?|pals(?:y|ies)|membranes?|ribs?|cords?|joints?|negativity|positivity)\b/i;

function choiceLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

function normalizeChoiceForDuplicateCheck(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?]+$/, '')
    .trim();
}

/**
 * Returns true if a choice is a positional/combined option ("All of the above",
 * "None of the above", "Both A and B", "All of these", "None of these", etc.)
 * that should stay locked in place during choice shuffling.
 */
export function isSpecialLockChoice(text: string): boolean {
  const cleaned = text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?]+$/, '')
    .trim();
  if (!cleaned) return false;
  return SPECIAL_LOCK_PATTERNS.some((pattern) => pattern.test(cleaned));
}

interface ParsedNumericChoice {
  primary: number;
  /** -1 for "<" / "less than", 0 for exact/range, +1 for ">" / "more than" */
  qualifierRank: number;
  /** Upper bound for ranges or denominator for BP-style pairs; NaN if none */
  secondary: number;
}

const NUMERIC_PREFIX_PATTERN =
  /^(?:(less\s+than|fewer\s+than|below|under|up\s+to|at\s+most|<=|≤|<)|(more\s+than|greater\s+than|above|over|at\s+least|>=|≥|>)|(about|approximately|approx\.?|around|~|≈|±|nearly))?\s*([$£€])?\s*([+-−–]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-−–]?\.\d+)(.*)$/i;

function parseNumberToken(token: string): number {
  const normalized = token
    .replace(/^[−–]/, '-')
    .replace(/,/g, '');
  return Number(normalized);
}

function parseNumericChoiceDetails(text: string): ParsedNumericChoice | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (isSpecialLockChoice(trimmed)) return null;

  const match = trimmed.match(NUMERIC_PREFIX_PATTERN);
  if (!match) return null;

  const [, lessPrefix, morePrefix, , , primaryRaw, tailRaw] = match;
  const primary = parseNumberToken(primaryRaw);
  if (!Number.isFinite(primary)) return null;

  let qualifierRank = 0;
  if (lessPrefix) qualifierRank = -1;
  else if (morePrefix) qualifierRank = 1;

  let remainder = (tailRaw ?? '').trim();
  let secondary = Number.NaN;

  // Reject multi-item lists like "1, 2, and 3" or "1 and 2"
  if (/^,\s*\d/.test(remainder) || /^(and|&)\s+\d/i.test(remainder)) {
    return null;
  }

  // Optional range ("10-20", "10–20", "10 to 20") or paired reading ("135/85")
  const rangeMatch = remainder.match(
    /^(?:[-–—]|\bto\b)\s*([+-−–]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-−–]?\.\d+)(.*)$/i
  );
  if (rangeMatch) {
    const parsedSecond = parseNumberToken(rangeMatch[1]);
    if (Number.isFinite(parsedSecond)) {
      secondary = parsedSecond;
      remainder = (rangeMatch[2] ?? '').trim();
    }
  } else {
    const pairMatch = remainder.match(
      /^\/\s*(\d+(?:\.\d+)?)(.*)$/
    );
    if (pairMatch) {
      const parsedSecond = Number(pairMatch[1]);
      if (Number.isFinite(parsedSecond)) {
        secondary = parsedSecond;
        remainder = (pairMatch[2] ?? '').trim();
      }
    }
  }

  // Trailing unit/label must look like a compact unit or short qualifier, not a full sentence
  if (remainder.length > 0) {
    // Reject hyphenated chemical/drug/receptor prefixes like "5-HT1A receptor", "5-FU", "5'-nucleotidase"
    if (/^[-–—][A-Za-z]/.test(remainder) || /^['′]-[A-Za-z]/.test(remainder)) {
      return null;
    }
    // Allow trailing decade marker like "1980s" or ordinal like "1st", units like "mg/dL", "% NaCl", "mL/min/1.73 m2"
    if (remainder.length > 36) return null;
    const words = remainder.split(/\s+/).filter(Boolean);
    if (words.length > 4) return null;
    // Reject obvious sentence clauses starting with hyphenated age descriptors like "3-year-old boy..."
    if (words.length >= 3 && /[.?!]$/.test(remainder) && !/(?:mg|ml|dl|kg|cm|mm|hr|min|sec|yr|yrs|mo|wk|eq|mol|iu|u|l|g|s)\.$/i.test(remainder)) {
      return null;
    }
  }

  return { primary, qualifierRank, secondary };
}

/**
 * Extracts the leading/primary numeric value from a numeric choice string
 * (decimals, negatives, ranges like "10-20 mg/dL", percentages, units like "120 mEq/L", years).
 * Returns null if the choice is not a numeric value.
 */
export function parseNumericChoiceValue(text: string): number | null {
  const details = parseNumericChoiceDetails(text);
  return details ? details.primary : null;
}

function compareParsedNumeric(a: ParsedNumericChoice, b: ParsedNumericChoice): number {
  if (a.primary !== b.primary) return a.primary - b.primary;
  if (a.qualifierRank !== b.qualifierRank) return a.qualifierRank - b.qualifierRank;
  const aHasSec = !Number.isNaN(a.secondary);
  const bHasSec = !Number.isNaN(b.secondary);
  if (aHasSec && bHasSec && a.secondary !== b.secondary) {
    return a.secondary - b.secondary;
  }
  return 0;
}

/**
 * Returns true when >= 3 choices parse numerically and every non-special choice is numeric.
 */
export function isNumericChoiceSet(choices: ChoiceItem[]): boolean {
  let numericCount = 0;
  for (const choice of choices) {
    if (isSpecialLockChoice(choice.text)) {
      continue;
    }
    if (parseNumericChoiceValue(choice.text) === null) {
      return false;
    }
    numericCount += 1;
  }
  return numericCount >= 3;
}

interface NegativeMatch {
  word: string;
  start: number;
  end: number;
}

function findUnemphasizedNegativeWords(stem: string): NegativeMatch[] {
  const matches: NegativeMatch[] = [];
  NEGATIVE_STEM_WORDS_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = NEGATIVE_STEM_WORDS_REGEX.exec(stem)) !== null) {
    const word = m[0];
    const start = m.index;
    const end = start + word.length;

    // Already emphasized in ALL CAPS
    if (word === word.toUpperCase()) {
      continue;
    }

    const lower = word.toLowerCase();
    // Avoid false positive on duration/quantity phrase "at least"
    if (lower === 'least') {
      const before = stem.slice(Math.max(0, start - 6), start);
      if (/\bat\s+$/i.test(before)) {
        continue;
      }
    }

    // Avoid false positive on clinical collocations like "false positive" / "false negative"
    if (lower === 'false') {
      const after = stem.slice(end, end + 24);
      if (FALSE_CLINICAL_COLLOCATION.test(after)) {
        continue;
      }
    }

    matches.push({ word, start, end });
  }

  return matches;
}

function uppercaseNegativeStemWords(stem: string): string {
  const targets = findUnemphasizedNegativeWords(stem);
  if (targets.length === 0) return stem;

  let out = '';
  let cursor = 0;
  for (const t of targets) {
    out += stem.slice(cursor, t.start) + t.word.toUpperCase();
    cursor = t.end;
  }
  out += stem.slice(cursor);
  return out;
}

function lintMultipleChoice(item: MultipleChoiceItem, itemIndex: number): LintIssue[] {
  const issues: LintIssue[] = [];
  const { choices } = item;

  // 1. Too few choices
  if (choices.length < 2) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'too-few-choices',
      message: `MCQ has only ${choices.length} choice(s); at least 2 are required.`,
    });
  }

  // 2. Empty choices
  const emptyLetters: string[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (choices[i].text.trim().length === 0) {
      emptyLetters.push(choiceLetter(i));
    }
  }
  if (emptyLetters.length > 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'empty-choice',
      message:
        emptyLetters.length === 1
          ? `Choice ${emptyLetters[0]} is empty.`
          : `Empty choices: ${emptyLetters.join(', ')}.`,
    });
  }

  // 3. Correct choice count
  const correctChoices = choices.filter((c) => c.isCorrect);
  if (correctChoices.length === 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'no-correct-choice',
      message: 'No correct choice is selected.',
    });
  } else if (correctChoices.length > 1) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'multiple-correct-choices',
      message: `${correctChoices.length} choices are marked correct; SBA MCQs must have exactly 1.`,
    });
  }

  // 4. Duplicate choices within the same MCQ
  const seenChoices = new Map<string, number[]>();
  for (let i = 0; i < choices.length; i++) {
    const norm = normalizeChoiceForDuplicateCheck(choices[i].text);
    if (!norm) continue;
    const list = seenChoices.get(norm);
    if (list) {
      list.push(i);
    } else {
      seenChoices.set(norm, [i]);
    }
  }
  const dupPairs: string[] = [];
  for (const indices of seenChoices.values()) {
    if (indices.length >= 2) {
      dupPairs.push(indices.map(choiceLetter).join(' & '));
    }
  }
  if (dupPairs.length > 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'duplicate-choices',
      message: `Duplicate choice text detected (${dupPairs.join('; ')}).`,
    });
  }

  // 5. Longest-option cue (when >= 3 choices and exactly 1 correct choice)
  if (choices.length >= 3 && correctChoices.length === 1) {
    const correctLen = correctChoices[0].text.trim().length;
    const distractors = choices.filter((c) => !c.isCorrect);
    const distractorLengths = distractors.map((c) => c.text.trim().length);
    const avgDistractorLen =
      distractorLengths.reduce((sum, len) => sum + len, 0) / distractorLengths.length;
    const maxDistractorLen = Math.max(...distractorLengths);

    if (
      avgDistractorLen > 0 &&
      correctLen >= 1.5 * avgDistractorLen &&
      correctLen - maxDistractorLen >= 20
    ) {
      issues.push({
        itemId: item.id,
        itemIndex,
        severity: 'warning',
        ruleId: 'longest-option-cue',
        message: `Correct choice (${correctLen} chars) is significantly longer than distractors (avg ${Math.round(avgDistractorLen)}, max ${maxDistractorLen} chars).`,
      });
    }
  }

  // 6. Absolute terms in choices
  const absoluteHits: string[] = [];
  for (let i = 0; i < choices.length; i++) {
    ABSOLUTE_TERMS_REGEX.lastIndex = 0;
    const found = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = ABSOLUTE_TERMS_REGEX.exec(choices[i].text)) !== null) {
      found.add(m[0].toLowerCase());
    }
    if (found.size > 0) {
      absoluteHits.push(`${choiceLetter(i)} (${Array.from(found).join(', ')})`);
    }
  }
  if (absoluteHits.length > 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'warning',
      ruleId: 'absolute-terms',
      message: `Absolute terms found in choice(s): ${absoluteHits.join('; ')}.`,
    });
  }

  // 7. Special choices ("All/None of the above", "Both A and B", etc.)
  const specialIndices: number[] = [];
  const unlockedSpecialIndices: number[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (isSpecialLockChoice(choices[i].text)) {
      specialIndices.push(i);
      if (!choices[i].locked) {
        unlockedSpecialIndices.push(i);
      }
    }
  }
  if (specialIndices.length > 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'warning',
      ruleId: 'all-none-of-above',
      message: `Choice(s) ${specialIndices.map(choiceLetter).join(', ')} use "All/None of the above" or combined-option phrasing (avoid in SBA MCQs).`,
    });
  }
  if (unlockedSpecialIndices.length > 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'warning',
      ruleId: 'unlocked-special-choice',
      message: `Special choice(s) ${unlockedSpecialIndices.map(choiceLetter).join(', ')} should be locked so shuffling keeps them in place.`,
      fixable: true,
    });
  }

  // 8. Numeric choice set ordering & locking
  if (isNumericChoiceSet(choices)) {
    const numericEntries: Array<{ index: number; parsed: ParsedNumericChoice; choice: ChoiceItem }> = [];
    for (let i = 0; i < choices.length; i++) {
      if (isSpecialLockChoice(choices[i].text)) continue;
      const parsed = parseNumericChoiceDetails(choices[i].text);
      if (parsed) {
        numericEntries.push({ index: i, parsed, choice: choices[i] });
      }
    }

    let isAsc = true;
    let isDesc = true;
    for (let i = 1; i < numericEntries.length; i++) {
      const cmp = compareParsedNumeric(numericEntries[i - 1].parsed, numericEntries[i].parsed);
      if (cmp > 0) isAsc = false;
      if (cmp < 0) isDesc = false;
    }

    if (!isAsc && !isDesc) {
      issues.push({
        itemId: item.id,
        itemIndex,
        severity: 'warning',
        ruleId: 'unordered-numeric-choices',
        message: 'Numeric choices are not ordered ascending or descending.',
        fixable: true,
      });
    }

    const hasUnlockedNumeric = numericEntries.some((entry) => !entry.choice.locked);
    if (hasUnlockedNumeric) {
      issues.push({
        itemId: item.id,
        itemIndex,
        severity: 'warning',
        ruleId: 'unlocked-numeric-choices',
        message: 'Numeric choices are unlocked and may scramble out of order during shuffling.',
        fixable: true,
      });
    }
  }

  return issues;
}

export function lintQuestion(item: QuestionItem, itemIndex: number): LintIssue[] {
  const issues: LintIssue[] = [];

  // Stem empty check
  if (item.stem.trim().length === 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'error',
      ruleId: 'empty-stem',
      message: 'Question stem is empty.',
    });
  }

  // Type-specific checks
  if (item.type === 'MultipleChoice') {
    issues.push(...lintMultipleChoice(item, itemIndex));
  } else {
    if (item.answer.trim().length === 0) {
      issues.push({
        itemId: item.id,
        itemIndex,
        severity: 'error',
        ruleId: 'missing-saq-answer',
        message: 'Short answer question is missing a model answer.',
      });
    }
  }

  // Zero or negative marks warning
  if (!Number.isFinite(item.marks) || item.marks <= 0) {
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'warning',
      ruleId: 'zero-marks',
      message: `Question has ${item.marks} marks (expected > 0).`,
    });
  }

  // Unemphasized negative stem words
  const negWords = findUnemphasizedNegativeWords(item.stem);
  if (negWords.length > 0) {
    const distinct = Array.from(new Set(negWords.map((n) => n.word)));
    issues.push({
      itemId: item.id,
      itemIndex,
      severity: 'warning',
      ruleId: 'unemphasized-negative-stem',
      message: `Negative stem word(s) should be capitalized for emphasis: ${distinct.join(', ')}.`,
      fixable: true,
    });
  }

  return issues;
}

export function lintTestItems(items: QuestionItem[]): LintSummary {
  const issues: LintIssue[] = [];
  const byItemId: Record<string, LintIssue[]> = {};
  let errorCount = 0;
  let warningCount = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemIssues = lintQuestion(item, i + 1);
    if (itemIssues.length > 0) {
      byItemId[item.id] = itemIssues;
      for (const issue of itemIssues) {
        issues.push(issue);
        if (issue.severity === 'error') {
          errorCount += 1;
        } else {
          warningCount += 1;
        }
      }
    }
  }

  return { issues, errorCount, warningCount, byItemId };
}

/**
 * Applies safe automated quality fixes to a single question without mutating input.
 * - Sorts numeric choice sets ascending and locks them
 * - Locks special choices ("All/None of the above", "Both A and B", etc.)
 * - Uppercases negative stem words (EXCEPT, NOT, LEAST, INCORRECT, FALSE, CONTRAINDICATED)
 */
export function applyQuickFixToItem(item: QuestionItem, ruleId?: LintRuleId): QuestionItem {
  let changed = false;
  let nextStem = item.stem;

  if (!ruleId || ruleId === 'unemphasized-negative-stem') {
    const fixedStem = uppercaseNegativeStemWords(item.stem);
    if (fixedStem !== item.stem) {
      nextStem = fixedStem;
      changed = true;
    }
  }

  if (item.type !== 'MultipleChoice') {
    if (!changed) return item;
    return {
      ...item,
      stem: nextStem,
      stemRtf: undefined,
    };
  }

  let nextChoices = item.choices.map((c) => ({ ...c }));
  let choicesChanged = false;

  // 1. Lock special choices
  if (!ruleId || ruleId === 'unlocked-special-choice') {
    for (let i = 0; i < nextChoices.length; i++) {
      if (isSpecialLockChoice(nextChoices[i].text) && !nextChoices[i].locked) {
        nextChoices[i] = { ...nextChoices[i], locked: true };
        choicesChanged = true;
      }
    }
  }

  // 2. Sort numeric choices ascending and lock them
  const isNumeric = isNumericChoiceSet(nextChoices);
  if (isNumeric && (!ruleId || ruleId === 'unordered-numeric-choices')) {
    const numericItems: Array<{ choice: ChoiceItem; parsed: ParsedNumericChoice; origIdx: number }> = [];
    const specialItems: ChoiceItem[] = [];

    for (let i = 0; i < nextChoices.length; i++) {
      const ch = nextChoices[i];
      if (isSpecialLockChoice(ch.text)) {
        specialItems.push(ch);
      } else {
        const parsed = parseNumericChoiceDetails(ch.text)!;
        numericItems.push({ choice: ch, parsed, origIdx: i });
      }
    }

    numericItems.sort((a, b) => {
      const cmp = compareParsedNumeric(a.parsed, b.parsed);
      return cmp !== 0 ? cmp : a.origIdx - b.origIdx;
    });

    const sortedChoices: ChoiceItem[] = [
      ...numericItems.map((entry) => ({ ...entry.choice, locked: true })),
      ...specialItems.map((ch) => (!ruleId ? { ...ch, locked: true } : ch)),
    ];

    const orderOrLockChanged = sortedChoices.some(
      (ch, idx) => ch.id !== nextChoices[idx].id || ch.locked !== nextChoices[idx].locked
    );
    if (orderOrLockChanged) {
      nextChoices = sortedChoices;
      choicesChanged = true;
    }
  }

  // 3. Lock numeric choices (when specifically fixing unlocked-numeric-choices or all)
  if (isNumeric && (!ruleId || ruleId === 'unlocked-numeric-choices')) {
    for (let i = 0; i < nextChoices.length; i++) {
      if (!isSpecialLockChoice(nextChoices[i].text) && !nextChoices[i].locked) {
        nextChoices[i] = { ...nextChoices[i], locked: true };
        choicesChanged = true;
      }
    }
  }

  if (!changed && !choicesChanged) {
    return item;
  }

  return {
    ...item,
    stem: nextStem,
    stemRtf: changed ? undefined : item.stemRtf,
    choices: choicesChanged ? nextChoices : item.choices,
  };
}

/**
 * Applies all safe quality quick-fixes across a list of questions.
 */
export function applyBatchQualityFixes(items: QuestionItem[]): {
  items: QuestionItem[];
  fixedCount: number;
} {
  let fixedCount = 0;
  const nextItems = items.map((item) => {
    const fixed = applyQuickFixToItem(item);
    if (fixed !== item) {
      fixedCount += 1;
    }
    return fixed;
  });

  return {
    items: fixedCount > 0 ? nextItems : items,
    fixedCount,
  };
}
