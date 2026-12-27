import type {
  ChoiceItem,
  MultipleChoiceItem,
  QuestionItem,
  ShortAnswerItem,
  TxtImportFormat,
  TxtImportResult,
  TxtImportWarning,
} from './types';

interface RawBlock {
  blockIndex: number;
  lineNumber: number; // 1-based
  lines: string[];
  rawText: string;
}

const OPTION_LINE_RE = /^\s*([A-Ea-e])[.)]\s+(.+)$/;
const MCQ_ANSWER_LINE_RE = /^\s*Answer\s*:\s*([A-Ea-e])(?:\b|[.)\s]|$)/i;
const SAQ_ANSWER_HEADER_RE = /^\s*(?:Model\s+answer|Answer)\s*:(.*)$/i;
const NOTES_LINE_RE = /^\s*Notes?\s*:(.*)$/i;
const LEADING_Q_PREFIX_RE = /^\s*(?:Q(?:uestion)?\s*\d+|\d+)\s*[.):-]\s*/i;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeNewlines(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function stripLeadingQuestionPrefix(stem: string): string {
  return stem.replace(LEADING_Q_PREFIX_RE, '').trim();
}

function splitIntoBlocks(text: string): RawBlock[] {
  const lines = normalizeNewlines(text).split('\n');
  const blocks: RawBlock[] = [];
  let currentLines: string[] = [];
  let startLine = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') {
      if (currentLines.length > 0) {
        blocks.push({
          blockIndex: blocks.length,
          lineNumber: startLine,
          lines: currentLines,
          rawText: currentLines.join('\n'),
        });
        currentLines = [];
      }
    } else {
      if (currentLines.length === 0) {
        startLine = i + 1;
      }
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    blocks.push({
      blockIndex: blocks.length,
      lineNumber: startLine,
      lines: currentLines,
      rawText: currentLines.join('\n'),
    });
  }

  return blocks;
}

function countOptionLines(block: RawBlock): number {
  let count = 0;
  for (const rawLine of block.lines) {
    const line = rawLine.trim();
    if (NOTES_LINE_RE.test(line) || SAQ_ANSWER_HEADER_RE.test(line)) {
      break;
    }
    if (OPTION_LINE_RE.test(line)) {
      count++;
    }
  }
  return count;
}

function extractNotesBlockText(lines: string[]): string {
  if (lines.length === 0) return '';
  const notesLines: string[] = [];
  const firstMatch = lines[0].trim().match(NOTES_LINE_RE);
  if (firstMatch) {
    const inlineText = firstMatch[1].trim();
    if (inlineText) {
      notesLines.push(inlineText);
    }
  } else {
    notesLines.push(lines[0].trim());
  }
  for (let i = 1; i < lines.length; i++) {
    notesLines.push(lines[i].trim());
  }
  return notesLines.join('\n').trim();
}

function appendNotes(existing: string, added: string): string {
  if (!added) return existing;
  if (!existing) return added;
  return `${existing}\n${added}`;
}

export function detectTxtFormat(text: string): 'mcq' | 'saq' | 'mixed' {
  const blocks = splitIntoBlocks(text);
  let mcqCount = 0;
  let saqCount = 0;

  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i];
    if (NOTES_LINE_RE.test(block.lines[0])) {
      i++;
      continue;
    }
    if (countOptionLines(block) >= 2) {
      mcqCount++;
      i++;
      continue;
    }
    if (SAQ_ANSWER_HEADER_RE.test(block.lines[0])) {
      saqCount++;
      i++;
      continue;
    }
    const hasInlineAnswer = block.lines.some(
      (line, idx) => idx > 0 && SAQ_ANSWER_HEADER_RE.test(line)
    );
    if (hasInlineAnswer) {
      saqCount++;
      i++;
      continue;
    }
    const nextBlock = blocks[i + 1];
    if (nextBlock && SAQ_ANSWER_HEADER_RE.test(nextBlock.lines[0])) {
      saqCount++;
      i += 2;
      continue;
    }
    i++;
  }

  if (mcqCount > 0 && saqCount > 0) {
    return 'mixed';
  }
  if (saqCount > 0) {
    return 'saq';
  }
  if (mcqCount > 0) {
    return 'mcq';
  }

  // Fallback line-level heuristic
  const lines = normalizeNewlines(text).split('\n');
  let mcqOptionCount = 0;
  let mcqAnswerCount = 0;
  let saqHeaderCount = 0;
  for (const line of lines) {
    if (/^\s*Model\s+answer\s*:/i.test(line)) {
      saqHeaderCount++;
    } else if (OPTION_LINE_RE.test(line)) {
      mcqOptionCount++;
    } else if (MCQ_ANSWER_LINE_RE.test(line)) {
      mcqAnswerCount++;
    }
  }
  if (saqHeaderCount > 0 && mcqOptionCount === 0) return 'saq';
  if (mcqOptionCount >= 2 || mcqAnswerCount > 0) {
    return mcqOptionCount >= saqHeaderCount ? 'mcq' : 'saq';
  }
  if (saqHeaderCount > 0) return 'saq';
  return 'mcq';
}

function parseSingleMcqBlock(
  block: RawBlock,
  defaultMarks: number,
  originalIndex: number,
  warnings: TxtImportWarning[]
): MultipleChoiceItem | null {
  const stemLines: string[] = [];
  const parsedOptions: { letter: string; text: string }[] = [];
  const notesLines: string[] = [];
  let answerLetter: string | null = null;
  let inOptions = false;
  let inNotes = false;

  for (const rawLine of block.lines) {
    const line = rawLine.trim();

    if (inNotes) {
      if (answerLetter === null) {
        const answerMatch = line.match(MCQ_ANSWER_LINE_RE);
        if (answerMatch) {
          answerLetter = answerMatch[1].toUpperCase();
          inNotes = false;
          continue;
        }
      }
      notesLines.push(line);
      continue;
    }

    const answerMatch = line.match(MCQ_ANSWER_LINE_RE);
    if (answerMatch) {
      answerLetter = answerMatch[1].toUpperCase();
      continue;
    }

    const notesMatch = line.match(NOTES_LINE_RE);
    if (notesMatch) {
      inNotes = true;
      const inlineNote = notesMatch[1].trim();
      if (inlineNote) {
        notesLines.push(inlineNote);
      }
      continue;
    }

    const optionMatch = line.match(OPTION_LINE_RE);
    if (optionMatch) {
      inOptions = true;
      parsedOptions.push({
        letter: optionMatch[1].toUpperCase(),
        text: optionMatch[2].trim(),
      });
      continue;
    }

    if (!inOptions) {
      stemLines.push(line);
    } else if (parsedOptions.length > 0) {
      // Continuation line for the previous option
      parsedOptions[parsedOptions.length - 1].text += ' ' + line;
    }
  }

  const stem = stripLeadingQuestionPrefix(stemLines.join('\n').trim());

  if (!stem) {
    warnings.push({
      blockIndex: block.blockIndex,
      lineNumber: block.lineNumber,
      message: 'MCQ block is missing a question stem.',
      rawText: block.rawText,
    });
    return null;
  }

  if (parsedOptions.length < 2) {
    warnings.push({
      blockIndex: block.blockIndex,
      lineNumber: block.lineNumber,
      message: `MCQ block has fewer than 2 options (found ${parsedOptions.length}).`,
      rawText: block.rawText,
    });
    return null;
  }

  let matchedAnswer = false;
  const choices: ChoiceItem[] = parsedOptions.map((opt) => {
    const isCorrect = answerLetter !== null && opt.letter === answerLetter;
    if (isCorrect) matchedAnswer = true;
    return {
      id: generateId(),
      text: opt.text,
      isCorrect,
      locked: false,
      active: 0,
    };
  });

  if (answerLetter === null) {
    warnings.push({
      blockIndex: block.blockIndex,
      lineNumber: block.lineNumber,
      message: 'MCQ block is missing an "Answer:" line.',
      rawText: block.rawText,
    });
  } else if (!matchedAnswer) {
    warnings.push({
      blockIndex: block.blockIndex,
      lineNumber: block.lineNumber,
      message: `Answer "${answerLetter}" does not match any option in this block.`,
      rawText: block.rawText,
    });
  }

  return {
    id: generateId(),
    type: 'MultipleChoice',
    stem,
    marks: defaultMarks,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: notesLines.join('\n').trim(),
    level: '',
    category: '',
    group: '',
    originalIndex,
    choices,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: Math.max(2, choices.length),
  };
}

function parseMcqBlocks(
  blocks: RawBlock[],
  defaultMarks: number
): { items: QuestionItem[]; warnings: TxtImportWarning[] } {
  const items: QuestionItem[] = [];
  const warnings: TxtImportWarning[] = [];
  let lastItem: QuestionItem | null = null;

  for (const block of blocks) {
    if (NOTES_LINE_RE.test(block.lines[0])) {
      if (lastItem) {
        lastItem.notes = appendNotes(lastItem.notes, extractNotesBlockText(block.lines));
      } else {
        warnings.push({
          blockIndex: block.blockIndex,
          lineNumber: block.lineNumber,
          message: 'Found a "Notes:" block without a preceding question.',
          rawText: block.rawText,
        });
      }
      continue;
    }

    const item = parseSingleMcqBlock(block, defaultMarks, items.length, warnings);
    if (item) {
      items.push(item);
      lastItem = item;
    } else {
      lastItem = null;
    }
  }

  return { items, warnings };
}

function extractSaqAnswerAndNotes(lines: string[]): { answer: string; notes: string } {
  if (lines.length === 0) return { answer: '', notes: '' };
  const answerLines: string[] = [];
  const notesLines: string[] = [];
  let inNotes = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (i === 0) {
      const firstMatch = trimmed.match(SAQ_ANSWER_HEADER_RE);
      if (firstMatch) {
        const inlineText = firstMatch[1].trim();
        if (inlineText) {
          answerLines.push(inlineText);
        }
        continue;
      }
    }

    const notesMatch = trimmed.match(NOTES_LINE_RE);
    if (notesMatch) {
      inNotes = true;
      const inlineNote = notesMatch[1].trim();
      if (inlineNote) {
        notesLines.push(inlineNote);
      }
      continue;
    }

    if (inNotes) {
      notesLines.push(trimmed);
    } else {
      answerLines.push(trimmed);
    }
  }

  return {
    answer: answerLines.join('\n').trim(),
    notes: notesLines.join('\n').trim(),
  };
}

function parseSingleSaqAt(
  blocks: RawBlock[],
  startIndex: number,
  defaultMarks: number,
  originalIndex: number,
  warnings: TxtImportWarning[]
): { item: ShortAnswerItem | null; nextIndex: number } {
  const block = blocks[startIndex];

  // Check if the answer header is inside the same block (no blank line between stem and answer)
  const inlineAnswerIdx = block.lines.findIndex(
    (line, idx) => idx > 0 && SAQ_ANSWER_HEADER_RE.test(line)
  );

  let stemRaw: string;
  let answerText = '';
  let notesText = '';
  let nextIndex = startIndex + 1;

  if (inlineAnswerIdx !== -1) {
    stemRaw = block.lines
      .slice(0, inlineAnswerIdx)
      .map((l) => l.trim())
      .join('\n');
    const extracted = extractSaqAnswerAndNotes(block.lines.slice(inlineAnswerIdx));
    answerText = extracted.answer;
    notesText = extracted.notes;
  } else {
    // Check if an inline Notes: line appears inside a stem-only block
    const inlineNotesIdx = block.lines.findIndex(
      (line, idx) => idx > 0 && NOTES_LINE_RE.test(line)
    );
    if (inlineNotesIdx !== -1) {
      stemRaw = block.lines
        .slice(0, inlineNotesIdx)
        .map((l) => l.trim())
        .join('\n');
      notesText = extractNotesBlockText(block.lines.slice(inlineNotesIdx));
    } else {
      stemRaw = block.lines.map((l) => l.trim()).join('\n');
    }

    const nextBlock = blocks[startIndex + 1];
    if (nextBlock && SAQ_ANSWER_HEADER_RE.test(nextBlock.lines[0])) {
      const extracted = extractSaqAnswerAndNotes(nextBlock.lines);
      answerText = extracted.answer;
      notesText = appendNotes(notesText, extracted.notes);
      nextIndex = startIndex + 2;
    } else {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: 'SAQ question is missing a following "Model answer:" or "Answer:" block.',
        rawText: block.rawText,
      });
    }
  }

  // Consume any following blank-line-separated Notes: block(s)
  while (nextIndex < blocks.length && NOTES_LINE_RE.test(blocks[nextIndex].lines[0])) {
    const blockNotes = extractNotesBlockText(blocks[nextIndex].lines);
    notesText = appendNotes(notesText, blockNotes);
    nextIndex++;
  }

  const stem = stripLeadingQuestionPrefix(stemRaw);
  if (!stem) {
    warnings.push({
      blockIndex: block.blockIndex,
      lineNumber: block.lineNumber,
      message: 'SAQ block has an empty question stem.',
      rawText: block.rawText,
    });
    return { item: null, nextIndex };
  }

  const item: ShortAnswerItem = {
    id: generateId(),
    type: 'ShortAnswer',
    stem,
    answer: answerText,
    marks: defaultMarks,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: notesText,
    level: '',
    category: '',
    group: '',
    originalIndex,
    autoLines: true,
    extraLines: 0,
  };

  return { item, nextIndex };
}

function parseSaqBlocks(
  blocks: RawBlock[],
  defaultMarks: number
): { items: QuestionItem[]; warnings: TxtImportWarning[] } {
  const items: QuestionItem[] = [];
  const warnings: TxtImportWarning[] = [];
  let lastItem: QuestionItem | null = null;

  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i];

    if (NOTES_LINE_RE.test(block.lines[0])) {
      if (lastItem) {
        lastItem.notes = appendNotes(lastItem.notes, extractNotesBlockText(block.lines));
      } else {
        warnings.push({
          blockIndex: block.blockIndex,
          lineNumber: block.lineNumber,
          message: 'Found a "Notes:" block without a preceding question.',
          rawText: block.rawText,
        });
      }
      i++;
      continue;
    }

    // Check if this block itself starts with Model answer:/Answer: (orphan)
    if (SAQ_ANSWER_HEADER_RE.test(block.lines[0])) {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: 'Found an answer block without a preceding question stem.',
        rawText: block.rawText,
      });
      lastItem = null;
      i++;
      continue;
    }

    const { item, nextIndex } = parseSingleSaqAt(blocks, i, defaultMarks, items.length, warnings);
    if (item) {
      items.push(item);
      lastItem = item;
    } else {
      lastItem = null;
    }
    i = nextIndex;
  }

  return { items, warnings };
}

function parseMixedBlocks(
  blocks: RawBlock[],
  defaultMarks: number
): { items: QuestionItem[]; warnings: TxtImportWarning[] } {
  const items: QuestionItem[] = [];
  const warnings: TxtImportWarning[] = [];
  let lastItem: QuestionItem | null = null;

  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i];

    // Standalone Notes: block attaches to the immediately preceding item
    if (NOTES_LINE_RE.test(block.lines[0])) {
      if (lastItem) {
        lastItem.notes = appendNotes(lastItem.notes, extractNotesBlockText(block.lines));
      } else {
        warnings.push({
          blockIndex: block.blockIndex,
          lineNumber: block.lineNumber,
          message: 'Found a "Notes:" block without a preceding question.',
          rawText: block.rawText,
        });
      }
      i++;
      continue;
    }

    const optionCount = countOptionLines(block);

    // Block with >= 2 option lines (A./B./...) is an MCQ
    if (optionCount >= 2) {
      const item = parseSingleMcqBlock(block, defaultMarks, items.length, warnings);
      if (item) {
        items.push(item);
        lastItem = item;
      } else {
        lastItem = null;
      }
      i++;
      continue;
    }

    // Orphan answer block
    if (SAQ_ANSWER_HEADER_RE.test(block.lines[0])) {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: 'Found an answer block without a preceding question stem.',
        rawText: block.rawText,
      });
      lastItem = null;
      i++;
      continue;
    }

    // Block with 1 option line is a malformed MCQ only when it is not an SAQ with an answer header
    const hasInlineSaqAnswer = block.lines.some(
      (line, idx) => idx > 0 && SAQ_ANSWER_HEADER_RE.test(line)
    );
    const nextBlockIsSaqAnswer =
      i + 1 < blocks.length && SAQ_ANSWER_HEADER_RE.test(blocks[i + 1].lines[0]);

    if (optionCount === 1 && !hasInlineSaqAnswer && !nextBlockIsSaqAnswer) {
      parseSingleMcqBlock(block, defaultMarks, items.length, warnings);
      lastItem = null;
      i++;
      continue;
    }

    // Otherwise parse as SAQ (inline answer, next-block answer, or stem with missing-answer warning)
    const { item, nextIndex } = parseSingleSaqAt(blocks, i, defaultMarks, items.length, warnings);
    if (item) {
      items.push(item);
      lastItem = item;
    } else {
      lastItem = null;
    }
    i = nextIndex;
  }

  return { items, warnings };
}

export function importTxtQuestions(
  text: string,
  options?: { format?: TxtImportFormat; defaultMarks?: number }
): TxtImportResult {
  const requestedFormat = options?.format ?? 'auto';
  const defaultMarks = options?.defaultMarks ?? 1;

  const blocks = splitIntoBlocks(text);
  if (blocks.length === 0) {
    const emptyDetected: 'mcq' | 'saq' | 'mixed' =
      requestedFormat === 'saq' ? 'saq' : requestedFormat === 'mixed' ? 'mixed' : 'mcq';
    return { detectedFormat: emptyDetected, items: [], warnings: [] };
  }

  if (requestedFormat === 'mcq') {
    const { items, warnings } = parseMcqBlocks(blocks, defaultMarks);
    return { detectedFormat: 'mcq', items, warnings };
  }

  if (requestedFormat === 'saq') {
    const { items, warnings } = parseSaqBlocks(blocks, defaultMarks);
    return { detectedFormat: 'saq', items, warnings };
  }

  // 'auto' or 'mixed': detect per block
  const { items, warnings } = parseMixedBlocks(blocks, defaultMarks);
  const hasMcq = items.some((it) => it.type === 'MultipleChoice');
  const hasSaq = items.some((it) => it.type === 'ShortAnswer');

  let detectedFormat: 'mcq' | 'saq' | 'mixed';
  if (hasMcq && hasSaq) {
    detectedFormat = 'mixed';
  } else if (hasMcq) {
    detectedFormat = 'mcq';
  } else if (hasSaq) {
    detectedFormat = 'saq';
  } else {
    detectedFormat = detectTxtFormat(text);
  }

  return {
    detectedFormat,
    items,
    warnings,
  };
}
