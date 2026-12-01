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

export function detectTxtFormat(text: string): 'mcq' | 'saq' {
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

  if (saqHeaderCount > 0 && mcqOptionCount === 0) {
    return 'saq';
  }
  if (mcqOptionCount >= 2 || mcqAnswerCount > 0) {
    return mcqOptionCount >= saqHeaderCount ? 'mcq' : 'saq';
  }
  if (saqHeaderCount > 0) {
    return 'saq';
  }
  return 'mcq';
}

function parseMcqBlocks(
  blocks: RawBlock[],
  defaultMarks: number
): { items: QuestionItem[]; warnings: TxtImportWarning[] } {
  const items: QuestionItem[] = [];
  const warnings: TxtImportWarning[] = [];

  for (const block of blocks) {
    const stemLines: string[] = [];
    const parsedOptions: { letter: string; text: string }[] = [];
    let answerLetter: string | null = null;
    let inOptions = false;

    for (const rawLine of block.lines) {
      const line = rawLine.trim();
      const answerMatch = line.match(MCQ_ANSWER_LINE_RE);
      if (answerMatch) {
        answerLetter = answerMatch[1].toUpperCase();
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
      continue;
    }

    if (parsedOptions.length < 2) {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: `MCQ block has fewer than 2 options (found ${parsedOptions.length}).`,
        rawText: block.rawText,
      });
      continue;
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

    const item: MultipleChoiceItem = {
      id: generateId(),
      type: 'MultipleChoice',
      stem,
      marks: defaultMarks,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: items.length,
      choices,
      numberOfChoicesColumns: 1,
      randomActivation: false,
      randomActivationLimit: Math.max(2, choices.length),
    };

    items.push(item);
  }

  return { items, warnings };
}

function extractSaqAnswerText(lines: string[]): string {
  if (lines.length === 0) return '';
  const firstMatch = lines[0].match(SAQ_ANSWER_HEADER_RE);
  const answerLines: string[] = [];
  if (firstMatch) {
    const inlineText = firstMatch[1].trim();
    if (inlineText) {
      answerLines.push(inlineText);
    }
  } else {
    answerLines.push(lines[0].trim());
  }
  for (let i = 1; i < lines.length; i++) {
    answerLines.push(lines[i].trim());
  }
  return answerLines.join('\n').trim();
}

function parseSaqBlocks(
  blocks: RawBlock[],
  defaultMarks: number
): { items: QuestionItem[]; warnings: TxtImportWarning[] } {
  const items: QuestionItem[] = [];
  const warnings: TxtImportWarning[] = [];

  let i = 0;
  while (i < blocks.length) {
    const block = blocks[i];

    // Check if this block itself starts with Model answer:/Answer: (orphan)
    if (SAQ_ANSWER_HEADER_RE.test(block.lines[0])) {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: 'Found an answer block without a preceding question stem.',
        rawText: block.rawText,
      });
      i++;
      continue;
    }

    // Check if the answer header is inside the same block (no blank line between stem and answer)
    const inlineAnswerIdx = block.lines.findIndex(
      (line, idx) => idx > 0 && SAQ_ANSWER_HEADER_RE.test(line)
    );

    let stemRaw: string;
    let answerText = '';

    if (inlineAnswerIdx !== -1) {
      stemRaw = block.lines
        .slice(0, inlineAnswerIdx)
        .map((l) => l.trim())
        .join('\n');
      answerText = extractSaqAnswerText(block.lines.slice(inlineAnswerIdx));
      i++;
    } else {
      stemRaw = block.lines.map((l) => l.trim()).join('\n');
      const nextBlock = blocks[i + 1];
      if (nextBlock && SAQ_ANSWER_HEADER_RE.test(nextBlock.lines[0])) {
        answerText = extractSaqAnswerText(nextBlock.lines);
        i += 2;
      } else {
        warnings.push({
          blockIndex: block.blockIndex,
          lineNumber: block.lineNumber,
          message: 'SAQ question is missing a following "Model answer:" or "Answer:" block.',
          rawText: block.rawText,
        });
        i++;
      }
    }

    const stem = stripLeadingQuestionPrefix(stemRaw);
    if (!stem) {
      warnings.push({
        blockIndex: block.blockIndex,
        lineNumber: block.lineNumber,
        message: 'SAQ block has an empty question stem.',
        rawText: block.rawText,
      });
      continue;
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
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: items.length,
      autoLines: true,
      extraLines: 0,
    };

    items.push(item);
  }

  return { items, warnings };
}

export function importTxtQuestions(
  text: string,
  options?: { format?: TxtImportFormat; defaultMarks?: number }
): TxtImportResult {
  const detectedFormat: 'mcq' | 'saq' =
    options?.format && options.format !== 'auto' ? options.format : detectTxtFormat(text);
  const defaultMarks = options?.defaultMarks ?? 1;

  const blocks = splitIntoBlocks(text);
  if (blocks.length === 0) {
    return { detectedFormat, items: [], warnings: [] };
  }

  const { items, warnings } =
    detectedFormat === 'mcq'
      ? parseMcqBlocks(blocks, defaultMarks)
      : parseSaqBlocks(blocks, defaultMarks);

  return {
    detectedFormat,
    items,
    warnings,
  };
}
