import { describe, expect, it } from 'vitest';
import { exportQuestionsToTxt, suggestTxtFilename } from './txtExporter';
import { importTxtQuestions } from './txtImporter';
import type { MultipleChoiceItem, QuestionItem, ShortAnswerItem } from './types';

function makeMcq(id: string, stem: string, choices: string[], correctIdx: number, isActive = true): MultipleChoiceItem {
  return {
    id,
    type: 'MultipleChoice',
    stem,
    marks: 1,
    isActive,
    isSample: false,
    keepTogether: true,
    notes: 'Check electrolyte panel',
    level: '',
    category: '',
    group: '',
    originalIndex: 0,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: 4,
    choices: choices.map((text, idx) => ({
      id: `${id}-c-${idx}`,
      text,
      isCorrect: idx === correctIdx,
      locked: false,
      active: 0,
    })),
  };
}

function makeSaq(id: string, stem: string, answer: string, isActive = true): ShortAnswerItem {
  return {
    id,
    type: 'ShortAnswer',
    stem,
    answer,
    marks: 2,
    isActive,
    isSample: false,
    keepTogether: true,
    notes: 'Accept equivalent phrasing',
    level: '',
    category: '',
    group: '',
    originalIndex: 0,
    autoLines: true,
    extraLines: 0,
  };
}

describe('txtExporter', () => {
  it('suggests .txt filenames cleanly from .tst names', () => {
    expect(suggestTxtFilename('80 MCQs Paper A.tst')).toBe('80 MCQs Paper A.txt');
    expect(suggestTxtFilename('Paper.TST')).toBe('Paper.txt');
    expect(suggestTxtFilename('Already.txt')).toBe('Already.txt');
    expect(suggestTxtFilename('NoExt')).toBe('NoExt.txt');
    expect(suggestTxtFilename('')).toBe('Untitled.txt');
  });

  it('exports MCQs and round-trips losslessly through importTxtQuestions', () => {
    const items: QuestionItem[] = [
      makeMcq('1', 'Which organ produces erythropoietin?', ['Liver', 'Kidney', 'Spleen', 'Lung'], 1),
      makeMcq('2', 'Inactive question should be skipped by default', ['Yes', 'No'], 0, false),
      makeMcq('3', 'Normal serum sodium is closest to:', ['120 mEq/L', '140 mEq/L', '160 mEq/L', '180 mEq/L'], 1),
    ];

    const txt = exportQuestionsToTxt(items, { lineEnding: '\n' });
    expect(txt).toContain('1. Which organ produces erythropoietin?\nA. Liver\nB. Kidney\nC. Spleen\nD. Lung\nAnswer: B');
    expect(txt).not.toContain('Inactive question');
    expect(txt).toContain('2. Normal serum sodium is closest to:');

    const reimported = importTxtQuestions(txt, { format: 'auto' });
    expect(reimported.detectedFormat).toBe('mcq');
    expect(reimported.warnings).toHaveLength(0);
    expect(reimported.items).toHaveLength(2);

    const first = reimported.items[0] as MultipleChoiceItem;
    expect(first.stem).toBe('Which organ produces erythropoietin?');
    expect(first.choices.map((c) => c.text)).toEqual(['Liver', 'Kidney', 'Spleen', 'Lung']);
    expect(first.choices.map((c) => c.isCorrect)).toEqual([false, true, false, false]);
  });

  it('exports SAQs with multi-line stems and answers and round-trips through importTxtQuestions', () => {
    const items: QuestionItem[] = [
      makeSaq(
        's1',
        'Regarding hemodialysis:\n(a) Define diffusion.\n(b) Define ultrafiltration.',
        '(a) Solute movement down a concentration gradient.\n(b) Fluid removal across a membrane driven by pressure.'
      ),
      makeSaq('s2', 'Name two causes of intradialytic hypotension.', 'Excessive ultrafiltration and autonomic neuropathy.'),
    ];

    const txt = exportQuestionsToTxt(items, { lineEnding: '\r\n' });
    expect(txt).toContain('\r\n\r\nModel answer:\r\n');

    const reimported = importTxtQuestions(txt, { format: 'auto' });
    expect(reimported.detectedFormat).toBe('saq');
    expect(reimported.warnings).toHaveLength(0);
    expect(reimported.items).toHaveLength(2);

    const first = reimported.items[0] as ShortAnswerItem;
    expect(first.stem).toBe('Regarding hemodialysis:\n(a) Define diffusion.\n(b) Define ultrafiltration.');
    expect(first.answer).toBe(
      '(a) Solute movement down a concentration gradient.\n(b) Fluid removal across a membrane driven by pressure.'
    );
  });

  it('supports scope=all, includeAnswers=false, includeNumbers=false, and includeNotes=true', () => {
    const items: QuestionItem[] = [
      makeMcq('1', 'Active MCQ', ['One', 'Two'], 0, true),
      makeSaq('2', 'Inactive SAQ', 'Hidden answer', false),
    ];

    const txt = exportQuestionsToTxt(items, {
      scope: 'all',
      includeAnswers: false,
      includeNumbers: false,
      includeNotes: true,
      lineEnding: '\n',
    });

    expect(txt).toContain('Active MCQ\nA. One\nB. Two\nNotes: Check electrolyte panel');
    expect(txt).not.toContain('Answer:');
    expect(txt).not.toContain('Model answer:');
    expect(txt).not.toContain('1. Active MCQ');
    expect(txt).toContain('Inactive SAQ\n\nNotes: Accept equivalent phrasing');
  });
});
