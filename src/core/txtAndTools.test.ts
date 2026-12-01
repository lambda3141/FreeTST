import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findDuplicates } from './duplicates';
import { randomizeTestDocument } from './randomizer';
import { detectTxtFormat, importTxtQuestions } from './txtImporter';
import type { MultipleChoiceItem, QuestionItem, ShortAnswerItem, TestDocument } from './types';

function makeMockDoc(items: QuestionItem[]): TestDocument {
  return {
    info: {
      application: 'FreeTST',
      versionMajor: 1,
      versionMinor: 0,
      versionBuild: 0,
      versionRevision: 0,
      fileType: 'Test',
    },
    testOptions: {
      isRightToLeft: false,
      currentTestVersion: 1,
      serialNumber: '0001',
    },
    documentOptions: {
      columns: 1,
      columnLineVisible: false,
      showMarks: true,
      marksAlignment: 'Right',
      marksFormat: 'Brackets',
      answerLinesVisible: true,
      keyTextColor: '#cc0000',
      mcColumns: 1,
      mcLettering: 'UpperAlpha',
      mcAnswerCirclesVisible: false,
      fontFamily: 'Arial',
      fontSizePt: 11,
      pageSettings: {
        paperSizeKind: 'A4',
        paperWidth: 827,
        paperHeight: 1169,
        marginLeft: 75,
        marginRight: 75,
        marginTop: 75,
        marginBottom: 75,
        landscape: false,
      },
      header: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      footer: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      titleGroup: {
        visible: true,
        title: 'Sample Test',
        instructions: '',
        showNameLine: true,
        showDateLine: true,
        showClassLine: false,
      },
    },
    answerSheetOptions: {
      columns: 1,
      showMarks: true,
      showBubbles: true,
      header: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      footer: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      titleGroup: {
        visible: false,
        title: '',
        instructions: '',
        showNameLine: false,
        showDateLine: false,
        showClassLine: false,
      },
    },
    solutionOptions: {
      hiddenTextColor: '#cc0000',
      hiddenTextLeader: '',
      hideShortAnswer: false,
      hideLongAnswer: false,
      hideMultiPartAnswer: false,
      showNotes: false,
      notesLeader: '',
    },
    items,
  };
}

describe('txtImporter', () => {
  it('detects MCQ vs SAQ format automatically', () => {
    const mcqSample = `1. What is 2 + 2?\nA. 3\nB. 4\nAnswer: B`;
    const saqSample = `Q1. Define osmosis.\n\nModel answer:\nMovement of water across a semipermeable membrane.`;

    expect(detectTxtFormat(mcqSample)).toBe('mcq');
    expect(detectTxtFormat(saqSample)).toBe('saq');
  });

  it('imports MCQs with prefixes, parenthesis options, case-insensitive Answer, and defaultMarks', () => {
    const text = [
      'Q1. Which organ produces erythropoietin?',
      'A) Liver',
      'B) Kidney',
      'C) Spleen',
      'D) Heart',
      'E) Lung',
      'answer: b',
      '',
      '2. Normal serum sodium is closest to:',
      'A. 120 mEq/L',
      'B. 140 mEq/L',
      'C. 160 mEq/L',
      'ANSWER: B',
    ].join('\n');

    const result = importTxtQuestions(text, { defaultMarks: 2 });
    expect(result.detectedFormat).toBe('mcq');
    expect(result.warnings).toHaveLength(0);
    expect(result.items).toHaveLength(2);

    const first = result.items[0] as MultipleChoiceItem;
    expect(first.type).toBe('MultipleChoice');
    expect(first.stem).toBe('Which organ produces erythropoietin?');
    expect(first.marks).toBe(2);
    expect(first.choices).toHaveLength(5);
    expect(first.choices.map((c) => c.isCorrect)).toEqual([false, true, false, false, false]);

    const second = result.items[1] as MultipleChoiceItem;
    expect(second.stem).toBe('Normal serum sodium is closest to:');
    expect(second.choices.map((c) => c.isCorrect)).toEqual([false, true, false]);
  });

  it('records warnings for malformed MCQ blocks without crashing', () => {
    const text = [
      'Just a lonely stem with no options',
      '',
      'Question missing answer line?',
      'A. Yes',
      'B. No',
      '',
      'Question with out-of-range answer?',
      'A. First',
      'B. Second',
      'Answer: E',
    ].join('\n');

    const result = importTxtQuestions(text, { format: 'mcq' });
    expect(result.items).toHaveLength(2);
    expect(result.warnings).toHaveLength(3);
    expect(result.warnings[0].message).toContain('fewer than 2 options');
    expect(result.warnings[1].message).toContain('missing an "Answer:"');
    expect(result.warnings[2].message).toContain('does not match');
  });

  it('imports SAQs with multi-line stems, subparts, and Model answer / Answer headers', () => {
    const text = [
      'Q1. Regarding dialysis:',
      '(a) Name one solute cleared by diffusion.',
      '(b) Name one complication.',
      '',
      'Model answer:',
      '(a) Urea.',
      '(b) Intradialytic hypotension.',
      '',
      '2. Define ultrafiltration.',
      '',
      'answer: Convective removal of fluid across a semipermeable membrane.',
    ].join('\n');

    const result = importTxtQuestions(text, { defaultMarks: 5 });
    expect(result.detectedFormat).toBe('saq');
    expect(result.warnings).toHaveLength(0);
    expect(result.items).toHaveLength(2);

    const q1 = result.items[0] as ShortAnswerItem;
    expect(q1.type).toBe('ShortAnswer');
    expect(q1.stem).toBe(
      'Regarding dialysis:\n(a) Name one solute cleared by diffusion.\n(b) Name one complication.'
    );
    expect(q1.answer).toBe('(a) Urea.\n(b) Intradialytic hypotension.');
    expect(q1.marks).toBe(5);

    const q2 = result.items[1] as ShortAnswerItem;
    expect(q2.stem).toBe('Define ultrafiltration.');
    expect(q2.answer).toBe('Convective removal of fluid across a semipermeable membrane.');
  });

  it('records warnings for orphan or missing SAQ answer blocks', () => {
    const text = [
      'Model answer:',
      'Orphan answer with no stem.',
      '',
      'Q1. A question with no answer block.',
    ].join('\n');

    const result = importTxtQuestions(text, { format: 'saq' });
    expect(result.warnings).toHaveLength(2);
    expect(result.items).toHaveLength(1);
    expect((result.items[0] as ShortAnswerItem).answer).toBe('');
  });

  it.runIf(existsSync('E:\\Work\\Dialysis\\Exam\\Finals\\6th\\MCQs A.txt'))(
    'imports real MCQ file E:\\Work\\Dialysis\\Exam\\Finals\\6th\\MCQs A.txt cleanly',
    () => {
    const content = readFileSync('E:\\Work\\Dialysis\\Exam\\Finals\\6th\\MCQs A.txt', 'utf8');
    const result = importTxtQuestions(content);

    expect(result.detectedFormat).toBe('mcq');
    expect(result.warnings).toHaveLength(0);
    expect(result.items.length).toBeGreaterThanOrEqual(20);

    for (const item of result.items) {
      expect(item.type).toBe('MultipleChoice');
      const mc = item as MultipleChoiceItem;
      expect(mc.stem.length).toBeGreaterThan(10);
      expect(mc.choices.length).toBe(4);
      expect(mc.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    }

    const first = result.items[0] as MultipleChoiceItem;
    expect(first.stem).toContain('target average BP');
    expect(first.choices[1].isCorrect).toBe(true);
    expect(first.choices[1].text).toContain('135/85');
  });

  it.runIf(existsSync('E:\\Work\\Dialysis\\Exam\\Finals\\6th\\SAQs A.txt'))(
    'imports real SAQ file E:\\Work\\Dialysis\\Exam\\Finals\\6th\\SAQs A.txt cleanly',
    () => {
    const content = readFileSync('E:\\Work\\Dialysis\\Exam\\Finals\\6th\\SAQs A.txt', 'utf8');
    const result = importTxtQuestions(content);

    expect(result.detectedFormat).toBe('saq');
    expect(result.warnings).toHaveLength(0);
    expect(result.items).toHaveLength(8);

    for (const item of result.items) {
      expect(item.type).toBe('ShortAnswer');
      const sa = item as ShortAnswerItem;
      expect(sa.stem.length).toBeGreaterThan(10);
      expect(sa.answer.length).toBeGreaterThan(10);
      expect(sa.stem).not.toMatch(/^Q\d+\./);
    }

    const first = result.items[0] as ShortAnswerItem;
    expect(first.stem).toContain('Regarding BP measurement in HD patients:');
    expect(first.stem).toContain('(a)');
    expect(first.stem).toContain('(b)');
    expect(first.answer).toContain('Home blood pressure monitoring');
  });
});

describe('randomizer', () => {
  function buildSampleMcq(id: string, stem: string, lockLast = false): MultipleChoiceItem {
    return {
      id,
      type: 'MultipleChoice',
      stem,
      marks: 1,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: 0,
      numberOfChoicesColumns: 1,
      randomActivation: false,
      randomActivationLimit: 0,
      choices: [
        { id: `${id}-a`, text: 'Alpha', isCorrect: false, locked: false, active: 1 },
        { id: `${id}-b`, text: 'Beta', isCorrect: true, locked: false, active: 1 },
        { id: `${id}-c`, text: 'Gamma', isCorrect: false, locked: false, active: 1 },
        { id: `${id}-d`, text: 'All of the above', isCorrect: false, locked: lockLast, active: 1 },
      ],
    };
  }

  it('produces identical shuffles for the same seed and preserves immutability', () => {
    const items = Array.from({ length: 8 }, (_, i) => buildSampleMcq(`q${i}`, `Question ${i}`));
    const doc = makeMockDoc(items);

    const run1 = randomizeTestDocument(doc, {
      shuffleQuestions: true,
      shuffleChoices: true,
      seed: 42,
      versionNumber: 2,
    });
    const run2 = randomizeTestDocument(doc, {
      shuffleQuestions: true,
      shuffleChoices: true,
      seed: 42,
      versionNumber: 2,
    });
    const runDiffSeed = randomizeTestDocument(doc, {
      shuffleQuestions: true,
      shuffleChoices: true,
      seed: 999,
    });

    expect(run1.items.map((i) => i.id)).toEqual(run2.items.map((i) => i.id));
    expect(
      run1.items.map((i) => (i as MultipleChoiceItem).choices.map((c) => c.id))
    ).toEqual(
      run2.items.map((i) => (i as MultipleChoiceItem).choices.map((c) => c.id))
    );

    expect(run1.items.map((i) => i.id)).not.toEqual(runDiffSeed.items.map((i) => i.id));
    expect(run1.testOptions.currentTestVersion).toBe(2);
    // Original doc untouched
    expect(doc.testOptions.currentTestVersion).toBe(1);
    expect(doc.items.map((i) => i.id)).toEqual(items.map((i) => i.id));
  });

  it('keeps locked choices in place and preserves isCorrect on the correct choice', () => {
    const items = Array.from({ length: 10 }, (_, i) =>
      buildSampleMcq(`q${i}`, `Locked test ${i}`, true)
    );
    const doc = makeMockDoc(items);

    const randomized = randomizeTestDocument(doc, {
      shuffleQuestions: false,
      shuffleChoices: true,
      seed: 12345,
    });

    let anyUnlockedMoved = false;
    for (const item of randomized.items as MultipleChoiceItem[]) {
      // Locked choice must stay at index 3
      expect(item.choices[3].text).toBe('All of the above');
      expect(item.choices[3].locked).toBe(true);
      // Correct choice must still be 'Beta'
      const correct = item.choices.filter((c) => c.isCorrect);
      expect(correct).toHaveLength(1);
      expect(correct[0].text).toBe('Beta');

      if (item.choices[0].text !== 'Alpha' || item.choices[1].text !== 'Beta') {
        anyUnlockedMoved = true;
      }
    }
    expect(anyUnlockedMoved).toBe(true);
  });
});

describe('duplicates', () => {
  it('groups duplicate stems ignoring case, whitespace, and punctuation', () => {
    const makeSaq = (id: string, stem: string): ShortAnswerItem => ({
      id,
      type: 'ShortAnswer',
      stem,
      answer: 'Answer',
      marks: 1,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: 0,
      autoLines: true,
      extraLines: 0,
    });

    const items: QuestionItem[] = [
      makeSaq('1', 'What is the target BP in HD patients?'),
      makeSaq('2', 'Define ultrafiltration.'),
      makeSaq('3', '  what   is the target BP in HD patients?!  '),
      makeSaq('4', 'What is the target BP in HD patients.'),
      makeSaq('5', '   '),
    ];

    const groups = findDuplicates(items);
    expect(groups).toHaveLength(1);
    expect(groups[0].normalizedStem).toBe('what is the target bp in hd patients');
    expect(groups[0].itemIds).toEqual(['1', '3', '4']);
    expect(groups[0].indices).toEqual([1, 3, 4]);
    expect(groups[0].sampleStem).toBe('What is the target BP in HD patients?');
  });
});
