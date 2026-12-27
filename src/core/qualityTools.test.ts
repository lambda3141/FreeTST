import { describe, expect, it } from 'vitest';
import { findDuplicates, findNearDuplicates, normalizeStem } from './duplicates';
import { buildVersionCrossReference, computeAnswerKeyStats } from './keyStats';
import { generateTestVersions, randomizeTestDocument } from './randomizer';
import type { ChoiceItem, MultipleChoiceItem, QuestionItem, ShortAnswerItem, TestDocument } from './types';

function makeChoice(
  id: string,
  text: string,
  isCorrect = false,
  locked = false
): ChoiceItem {
  return { id, text, isCorrect, locked, active: 1 };
}

function makeMcq(
  id: string,
  stem: string,
  correctIdx: number,
  options?: {
    choices?: ChoiceItem[];
    isActive?: boolean;
    originalIndex?: number;
  }
): MultipleChoiceItem {
  const defaultChoices = ['Alpha', 'Beta', 'Gamma', 'Delta'].map((label, idx) =>
    makeChoice(`${id}-${idx}`, label, idx === correctIdx, false)
  );
  return {
    id,
    type: 'MultipleChoice',
    stem,
    marks: 1,
    isActive: options?.isActive ?? true,
    isSample: false,
    keepTogether: true,
    notes: '',
    level: '',
    category: '',
    group: '',
    originalIndex: options?.originalIndex ?? 0,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: 0,
    choices: options?.choices ?? defaultChoices,
  };
}

function makeSaq(id: string, stem: string, originalIndex = 0, isActive = true): ShortAnswerItem {
  return {
    id,
    type: 'ShortAnswer',
    stem,
    answer: 'Sample model answer',
    marks: 2,
    isActive,
    isSample: false,
    keepTogether: true,
    notes: '',
    level: '',
    category: '',
    group: '',
    originalIndex,
    autoLines: true,
    extraLines: 0,
  };
}

function makeDoc(items: QuestionItem[], title = 'Dialysis Midterm'): TestDocument {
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
      fontFamily: 'Calibri',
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
        title,
        instructions: 'Choose the single best answer.',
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

describe('computeAnswerKeyStats', () => {
  it('computes counts, percentages, streaks, and balanced status across active MCQs', () => {
    const items: QuestionItem[] = [
      makeMcq('q1', 'Q1', 0), // A
      makeMcq('q2', 'Q2', 1), // B
      makeMcq('q3', 'Q3', 2), // C
      makeMcq('q4', 'Q4', 3), // D
      makeMcq('q5', 'Q5', 0), // A
      makeMcq('q6', 'Q6', 1), // B
      makeMcq('q7', 'Q7', 2), // C
      makeMcq('q8', 'Q8', 3), // D
      makeMcq('q9-inactive', 'Inactive', 0, { isActive: false }),
      makeSaq('s1', 'SAQ 1'),
    ];

    const stats = computeAnswerKeyStats(items);
    expect(stats.totalActiveMcq).toBe(8);
    expect(stats.counts.A).toBe(2);
    expect(stats.counts.B).toBe(2);
    expect(stats.counts.C).toBe(2);
    expect(stats.counts.D).toBe(2);
    expect(stats.percentages.A).toBe(25);
    expect(stats.maxStreak.length).toBe(1);
    expect(stats.isImbalanced).toBe(false);
  });

  it('detects skewed key distributions and consecutive answer-letter streaks', () => {
    const skewedItems: QuestionItem[] = [
      makeMcq('q1', 'Q1', 0), // A (Q#1)
      makeMcq('q2', 'Q2', 1), // B (Q#2)
      makeMcq('q3', 'Q3', 1), // B (Q#3)
      makeMcq('q4', 'Q4', 1), // B (Q#4)
      makeMcq('q5', 'Q5', 1), // B (Q#5)
      makeMcq('q6', 'Q6', 2), // C (Q#6)
      makeMcq('q7', 'Q7', 3), // D (Q#7)
      makeMcq('q8', 'Q8', 1), // B (Q#8)
    ];

    const stats = computeAnswerKeyStats(skewedItems);
    expect(stats.totalActiveMcq).toBe(8);
    expect(stats.maxStreak).toEqual({
      letter: 'B',
      length: 4,
      startQuestionNumber: 2,
    });
    expect(stats.isImbalanced).toBe(true);
  });

  it('supports 5-choice MCQs (A-E) cleanly', () => {
    const items: QuestionItem[] = [0, 1, 2, 3, 4].map((ans, idx) =>
      makeMcq(`q${idx}`, `Five choice Q${idx}`, ans, {
        choices: ['A1', 'B1', 'C1', 'D1', 'E1'].map((t, ci) =>
          makeChoice(`q${idx}-${ci}`, t, ci === ans)
        ),
      })
    );
    const stats = computeAnswerKeyStats(items);
    expect(stats.maxChoiceCount).toBe(5);
    expect(stats.distribution.map((d) => d.letter)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(stats.counts.E).toBe(1);
    expect(stats.percentages.E).toBe(20);
    expect(stats.isImbalanced).toBe(false);
  });
});

describe('randomizer enhancements & generateTestVersions', () => {
  it('auto-locks special choices and numeric choice sets when autoLockSpecialChoices is true', () => {
    const items: QuestionItem[] = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0
        ? makeMcq(`spec-${i}`, `Special Q${i}`, 1, {
            choices: [
              makeChoice(`s${i}-a`, 'Option 1', false, false),
              makeChoice(`s${i}-b`, 'Option 2', true, false),
              makeChoice(`s${i}-c`, 'Option 3', false, false),
              makeChoice(`s${i}-d`, 'All of the above', false, false),
            ],
          })
        : makeMcq(`num-${i}`, `Numeric Q${i}`, 2, {
            choices: [
              makeChoice(`n${i}-a`, '10 mg/dL', false, false),
              makeChoice(`n${i}-b`, '20 mg/dL', false, false),
              makeChoice(`n${i}-c`, '30 mg/dL', true, false),
              makeChoice(`n${i}-d`, '40 mg/dL', false, false),
            ],
          })
    );

    const doc = makeDoc(items);
    const shuffled = randomizeTestDocument(doc, {
      shuffleQuestions: false,
      shuffleChoices: true,
      seed: 98765,
      autoLockSpecialChoices: true,
    });

    for (let i = 0; i < shuffled.items.length; i++) {
      const mc = shuffled.items[i] as MultipleChoiceItem;
      if (i % 2 === 0) {
        // "All of the above" stays at slot 3
        expect(mc.choices[3].text).toBe('All of the above');
      } else {
        // Numeric set stays in exact order
        expect(mc.choices.map((c) => c.text)).toEqual([
          '10 mg/dL',
          '20 mg/dL',
          '30 mg/dL',
          '40 mg/dL',
        ]);
      }
    }
  });

  it('produces deterministic, balanced answer keys when balancedShuffle is enabled', () => {
    // Master doc has ALL 24 MCQs with answer at index 0 (100% A, streak 24)
    const items = Array.from({ length: 24 }, (_, i) =>
      makeMcq(`q${i}`, `Question ${i}`, 0, { originalIndex: i })
    );
    const doc = makeDoc(items);

    const run1 = randomizeTestDocument(doc, {
      shuffleQuestions: true,
      shuffleChoices: true,
      seed: 2026,
      balancedShuffle: true,
    });
    const run2 = randomizeTestDocument(doc, {
      shuffleQuestions: true,
      shuffleChoices: true,
      seed: 2026,
      balancedShuffle: true,
    });

    expect(run1.items.map((it) => it.id)).toEqual(run2.items.map((it) => it.id));
    const stats = computeAnswerKeyStats(run1.items);
    expect(stats.totalActiveMcq).toBe(24);
    expect(stats.maxStreak.length).toBeLessThanOrEqual(3);
    expect(stats.isImbalanced).toBe(false);
  });

  it('generates Paper A/B/C versions without mutating masterDoc and builds an accurate CSV cross-reference', () => {
    const items: QuestionItem[] = [
      makeMcq('q1', 'What is the "primary" hormone, produced by kidneys?', 0, {
        originalIndex: 0,
      }),
      makeMcq('q2', 'Normal serum sodium in adults?', 1, { originalIndex: 1 }),
      makeMcq('q3', 'Most common cause of intradialytic hypotension?', 2, { originalIndex: 2 }),
      makeMcq('q4', 'Best vascular access for chronic hemodialysis?', 3, { originalIndex: 3 }),
      makeSaq('s1', 'Define ultrafiltration.', 4),
    ];
    const masterDoc = makeDoc(items, 'Renal Exam');

    const versions = generateTestVersions(masterDoc, {
      count: 3,
      baseSeed: 5555,
      shuffleQuestions: true,
      shuffleChoices: true,
      autoLockSpecialChoices: true,
      balancedShuffle: true,
      labelStyle: 'alpha',
      updateTitle: true,
    });

    expect(versions).toHaveLength(3);
    expect(versions.map((v) => v.label)).toEqual(['Paper A', 'Paper B', 'Paper C']);
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2, 3]);
    expect(versions[0].doc.documentOptions.titleGroup.title).toBe('Renal Exam - Paper A');
    expect(versions[1].doc.documentOptions.titleGroup.title).toBe('Renal Exam - Paper B');
    expect(versions[2].doc.testOptions.currentTestVersion).toBe(3);

    // Master doc must remain completely untouched
    expect(masterDoc.documentOptions.titleGroup.title).toBe('Renal Exam');
    expect(masterDoc.testOptions.currentTestVersion).toBe(1);
    expect(masterDoc.items.map((i) => i.id)).toEqual(['q1', 'q2', 'q3', 'q4', 's1']);

    // Also verify numeric label style
    const numericVersions = generateTestVersions(masterDoc, {
      count: 2,
      baseSeed: 123,
      shuffleQuestions: true,
      shuffleChoices: false,
      labelStyle: 'numeric',
      updateTitle: false,
    });
    expect(numericVersions.map((v) => v.label)).toEqual(['Version 1', 'Version 2']);
    expect(numericVersions[0].doc.documentOptions.titleGroup.title).toBe('Renal Exam');

    // Cross-reference CSV
    const csv = buildVersionCrossReference(versions);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(6); // header + 5 items
    expect(lines[0]).toBe(
      'Original #,Type,Stem Snippet,Paper A Q#,Paper A Key,Paper B Q#,Paper B Key,Paper C Q#,Paper C Key'
    );
    // Quoted stem with commas & double quotes must be RFC-4180 escaped
    expect(lines[1]).toContain('"What is the ""primary"" hormone, produced by kidneys?"');
    // SAQ row contains SAQ key
    expect(lines[5]).toContain(',SAQ,');

    // Verify mapped question numbers and keys actually match Paper A
    const paperA = versions[0].doc;
    const q1IdxInA = paperA.items.findIndex((i) => i.id === 'q1');
    const q1InA = paperA.items[q1IdxInA] as MultipleChoiceItem;
    const q1KeyInA = String.fromCharCode(65 + q1InA.choices.findIndex((c) => c.isCorrect));
    expect(lines[1]).toContain(`,${q1IdxInA + 1},${q1KeyInA},`);
  });

  it('uses masterDoc order for Original # in buildVersionCrossReference even when every originalIndex is 0', () => {
    // Real Schoolhouse .tst files often set OriginalIndex="0" on every item
    const items: QuestionItem[] = [
      makeMcq('m1', 'First master stem', 0, { originalIndex: 0 }),
      makeMcq('m2', 'Second master stem', 1, { originalIndex: 0 }),
      makeMcq('m3', 'Third master stem', 2, { originalIndex: 0 }),
      makeMcq('m4', 'Fourth master stem', 3, { originalIndex: 0 }),
      makeMcq('m5', 'Fifth master stem', 0, { originalIndex: 0 }),
      makeMcq('m6', 'Sixth master stem', 1, { originalIndex: 0 }),
    ];
    const masterDoc = makeDoc(items, 'Real Schoolhouse Test');
    const versions = generateTestVersions(masterDoc, {
      count: 2,
      baseSeed: 4242,
      shuffleQuestions: true,
      shuffleChoices: true,
      labelStyle: 'alpha',
    });

    // Ensure Paper A actually shuffled relative to masterDoc
    expect(versions[0].doc.items.map((i) => i.id)).not.toEqual(items.map((i) => i.id));

    const csv = buildVersionCrossReference(versions, masterDoc);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(7); // header + 6 master items

    // Rows 1..6 must follow masterDoc order, and Paper A Q# must reflect Paper A's actual shuffled positions
    const paperAQNums: number[] = [];
    for (let i = 0; i < items.length; i++) {
      const cols = lines[i + 1].split(',');
      expect(cols[0]).toBe(String(i + 1));
      expect(cols[2]).toBe(items[i].stem);

      const expectedPaperAIdx = versions[0].doc.items.findIndex((it) => it.id === items[i].id) + 1;
      const expectedPaperBIdx = versions[1].doc.items.findIndex((it) => it.id === items[i].id) + 1;
      expect(cols[3]).toBe(String(expectedPaperAIdx));
      expect(cols[5]).toBe(String(expectedPaperBIdx));
      paperAQNums.push(Number(cols[3]));
    }
    // Paper A Q# column should NOT be trivially 1..6
    expect(paperAQNums).not.toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('duplicates & findNearDuplicates', () => {
  it('keeps normalizeStem and findDuplicates backward compatible and detects near-duplicates excluding exact matches', () => {
    expect(normalizeStem('  What is BP?! ')).toBe('what is bp');

    const items: QuestionItem[] = [
      makeSaq('1', 'Which organ is primarily responsible for producing erythropoietin in adults?'),
      makeSaq('2', 'Which organ is mainly responsible for producing erythropoietin in human adults?'),
      makeSaq('3', 'Which organ is primarily responsible for producing erythropoietin in adults!'),
      makeSaq('4', 'What is the initial treatment of acute hyperkalemia with ECG changes?'),
      makeSaq('5', 'What is the normal serum sodium concentration in healthy adults?'),
      makeSaq('6', 'What is the normal serum sodum concentration in healthy adults?'),
    ];

    const exact = findDuplicates(items);
    expect(exact).toHaveLength(1);
    expect(exact[0].itemIds).toEqual(['1', '3']);

    const near = findNearDuplicates(items, 0.72);
    // Exact pair (1, 3) MUST NOT appear in near duplicates
    expect(
      near.some(
        (p) =>
          (p.itemAId === '1' && p.itemBId === '3') ||
          (p.itemAId === '3' && p.itemBId === '1')
      )
    ).toBe(false);

    // Near pair (5, 6) (single-char typo) and (1, 2) should be detected
    const pair56 = near.find((p) => p.itemAId === '5' && p.itemBId === '6');
    const pair12 = near.find((p) => p.itemAId === '1' && p.itemBId === '2');
    expect(pair56).toBeDefined();
    expect(pair56!.similarity).toBeGreaterThan(0.8);
    expect(pair56!.indexA).toBe(5);
    expect(pair56!.indexB).toBe(6);

    expect(pair12).toBeDefined();
    expect(pair12!.similarity).toBeGreaterThanOrEqual(0.75);

    // Unrelated item 4 should not match anything
    expect(near.some((p) => p.itemAId === '4' || p.itemBId === '4')).toBe(false);

    // Sorted descending by similarity
    for (let i = 1; i < near.length; i++) {
      expect(near[i - 1].similarity).toBeGreaterThanOrEqual(near[i].similarity);
    }

    // Higher threshold filters out lower-similarity pair
    const strictNear = findNearDuplicates(items, 0.9);
    expect(strictNear.some((p) => p.itemAId === '1' && p.itemBId === '2')).toBe(false);
  });
});
