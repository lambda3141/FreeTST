import { describe, expect, it } from 'vitest';
import {
  applyBatchQualityFixes,
  applyQuickFixToItem,
  isNumericChoiceSet,
  isSpecialLockChoice,
  lintQuestion,
  lintTestItems,
  parseNumericChoiceValue,
} from './sbaLinter';
import type { ChoiceItem, MultipleChoiceItem, QuestionItem, ShortAnswerItem } from './types';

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
  choices: ChoiceItem[],
  overrides: Partial<MultipleChoiceItem> = {}
): MultipleChoiceItem {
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
    choices,
    ...overrides,
  };
}

function makeSaq(
  id: string,
  stem: string,
  answer: string,
  overrides: Partial<ShortAnswerItem> = {}
): ShortAnswerItem {
  return {
    id,
    type: 'ShortAnswer',
    stem,
    answer,
    marks: 2,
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
    ...overrides,
  };
}

describe('sbaLinter helpers', () => {
  it('detects special lock choices and avoids false positives', () => {
    expect(isSpecialLockChoice('All of the above')).toBe(true);
    expect(isSpecialLockChoice('None of the above.')).toBe(true);
    expect(isSpecialLockChoice('Both A and B')).toBe(true);
    expect(isSpecialLockChoice('Both (a) & (c)')).toBe(true);
    expect(isSpecialLockChoice('All of these')).toBe(true);
    expect(isSpecialLockChoice('None of these')).toBe(true);
    expect(isSpecialLockChoice('None are correct')).toBe(true);
    expect(isSpecialLockChoice('A and B only')).toBe(true);
    expect(isSpecialLockChoice('A, B, and C')).toBe(true);
    expect(isSpecialLockChoice('Neither A nor B')).toBe(true);

    expect(isSpecialLockChoice('Both kidneys')).toBe(false);
    expect(isSpecialLockChoice('A and B blood groups')).toBe(false);
    expect(isSpecialLockChoice('Allergic reaction')).toBe(false);
    expect(isSpecialLockChoice('None')).toBe(false);
    expect(isSpecialLockChoice('')).toBe(false);
  });

  it('parses numeric choice values across units, ranges, negatives, percentages, and years', () => {
    expect(parseNumericChoiceValue('120 mEq/L')).toBe(120);
    expect(parseNumericChoiceValue('3.5 mg/dL')).toBe(3.5);
    expect(parseNumericChoiceValue('.5 mg')).toBe(0.5);
    expect(parseNumericChoiceValue('-4.5 °C')).toBe(-4.5);
    expect(parseNumericChoiceValue('−10 mV')).toBe(-10);
    expect(parseNumericChoiceValue('10-20 mg/dL')).toBe(10);
    expect(parseNumericChoiceValue('10–20 mg/dL')).toBe(10);
    expect(parseNumericChoiceValue('10 to 20 minutes')).toBe(10);
    expect(parseNumericChoiceValue('75%')).toBe(75);
    expect(parseNumericChoiceValue('135/85 mmHg')).toBe(135);
    expect(parseNumericChoiceValue('1,500 mL/day')).toBe(1500);
    expect(parseNumericChoiceValue('1984')).toBe(1984);
    expect(parseNumericChoiceValue('< 100 mg/dL')).toBe(100);
    expect(parseNumericChoiceValue('>= 140 mmHg')).toBe(140);
    expect(parseNumericChoiceValue('Less than 50')).toBe(50);

    expect(parseNumericChoiceValue('All of the above')).toBeNull();
    expect(parseNumericChoiceValue('Vitamin B12')).toBeNull();
    expect(parseNumericChoiceValue('Type 2 diabetes')).toBeNull();
    expect(
      parseNumericChoiceValue('3 patients developed acute kidney injury during hemodialysis')
    ).toBeNull();
    expect(parseNumericChoiceValue('1, 2, and 3')).toBeNull();
    expect(parseNumericChoiceValue('5-HT1A receptor')).toBeNull();
    expect(parseNumericChoiceValue('5-FU')).toBeNull();
    expect(parseNumericChoiceValue('6-MP')).toBeNull();
    expect(parseNumericChoiceValue("5'-nucleotidase")).toBeNull();
    expect(parseNumericChoiceValue('')).toBeNull();
  });

  it('does not treat hyphenated chemical/drug choice sets as numeric sets', () => {
    const drugQuestion = makeMcq('m-chem', 'Which receptor mediates this effect?', [
      makeChoice('a', '5-HT1A receptor', true, false),
      makeChoice('b', '5-HT2A receptor', false, false),
      makeChoice('c', '5-HT3 receptor', false, false),
      makeChoice('d', '5-HT4 receptor', false, false),
    ]);
    expect(isNumericChoiceSet(drugQuestion.choices)).toBe(false);
    expect(lintQuestion(drugQuestion, 1)).toHaveLength(0);
  });

  it('identifies numeric choice sets properly', () => {
    const fourNumeric = [
      makeChoice('a', '10 mg/dL'),
      makeChoice('b', '20 mg/dL', true),
      makeChoice('c', '30 mg/dL'),
      makeChoice('d', '40 mg/dL'),
    ];
    expect(isNumericChoiceSet(fourNumeric)).toBe(true);

    const threeNumericPlusSpecial = [
      makeChoice('a', '10-20 mg/dL'),
      makeChoice('b', '20-30 mg/dL', true),
      makeChoice('c', '30-40 mg/dL'),
      makeChoice('d', 'None of the above'),
    ];
    expect(isNumericChoiceSet(threeNumericPlusSpecial)).toBe(true);

    const onlyTwoNumeric = [
      makeChoice('a', '10 mg/dL', true),
      makeChoice('b', '20 mg/dL'),
    ];
    expect(isNumericChoiceSet(onlyTwoNumeric)).toBe(false);

    const mixedNonSpecial = [
      makeChoice('a', '10 mg/dL'),
      makeChoice('b', '20 mg/dL', true),
      makeChoice('c', '30 mg/dL'),
      makeChoice('d', 'Depends on weight'),
    ];
    expect(isNumericChoiceSet(mixedNonSpecial)).toBe(false);
  });
});

describe('lintQuestion error rules', () => {
  it('flags empty stem, too few choices, empty choice, no correct choice, multiple correct, duplicate choices, and missing SAQ answer', () => {
    const brokenMcq = makeMcq('m1', '   ', [makeChoice('a', '', false)]);
    const rules1 = lintQuestion(brokenMcq, 1).map((i) => i.ruleId);
    expect(rules1).toContain('empty-stem');
    expect(rules1).toContain('too-few-choices');
    expect(rules1).toContain('empty-choice');
    expect(rules1).toContain('no-correct-choice');

    const dupAndMultiMcq = makeMcq('m2', 'Which electrolyte is primarily intracellular?', [
      makeChoice('a', 'Potassium', true),
      makeChoice('b', '  potassium. ', true),
      makeChoice('c', 'Sodium', false),
    ]);
    const rules2 = lintQuestion(dupAndMultiMcq, 2).map((i) => i.ruleId);
    expect(rules2).toContain('multiple-correct-choices');
    expect(rules2).toContain('duplicate-choices');

    const missingSaq = makeSaq('s1', 'Define ultrafiltration.', '   ');
    const rules3 = lintQuestion(missingSaq, 3).map((i) => i.ruleId);
    expect(rules3).toEqual(['missing-saq-answer']);
  });

  it('does not treat distinct signed or inequality numeric choices as duplicates', () => {
    const q = makeMcq('m-ineq', 'Normal serum potassium threshold?', [
      makeChoice('a', '< 3.5 mEq/L', false, true),
      makeChoice('b', '3.5-5.0 mEq/L', true, true),
      makeChoice('c', '> 5.0 mEq/L', false, true),
    ]);
    const issues = lintQuestion(q, 1);
    expect(issues).toHaveLength(0);
  });
});

describe('lintQuestion SBA warning rules', () => {
  it('flags zero marks, longest-option cue, and absolute terms', () => {
    const q = makeMcq(
      'm-warn',
      'Which mechanism best explains intradialytic hypotension?',
      [
        makeChoice('a', 'Always due to fever', false),
        makeChoice('b', 'Never related to fluid', false),
        makeChoice(
          'c',
          'Rapid ultrafiltration exceeding the rate of plasma refilling from the interstitial space',
          true
        ),
        makeChoice('d', 'Only hyperkalemia', false),
      ],
      { marks: 0 }
    );

    const issues = lintQuestion(q, 1);
    const rules = issues.map((i) => i.ruleId);
    expect(rules).toContain('zero-marks');
    expect(rules).toContain('longest-option-cue');
    expect(rules).toContain('absolute-terms');
    expect(issues.every((i) => i.severity === 'warning')).toBe(true);
  });

  it('flags all-none-of-above and unlocked-special-choice (fixable)', () => {
    const unlocked = makeMcq('m-spec', 'Which factor increases clearance?', [
      makeChoice('a', 'Higher blood flow', false),
      makeChoice('b', 'Larger surface area', false),
      makeChoice('c', 'Higher dialysate flow', false),
      makeChoice('d', 'All of the above', true, false),
    ]);
    const issuesUnlocked = lintQuestion(unlocked, 1);
    expect(issuesUnlocked.map((i) => i.ruleId)).toContain('all-none-of-above');
    const unlockIssue = issuesUnlocked.find((i) => i.ruleId === 'unlocked-special-choice');
    expect(unlockIssue?.fixable).toBe(true);

    const locked = makeMcq('m-spec-2', 'Which factor increases clearance?', [
      makeChoice('a', 'Higher blood flow', false),
      makeChoice('b', 'Larger surface area', false),
      makeChoice('c', 'Higher dialysate flow', false),
      makeChoice('d', 'All of the above', true, true),
    ]);
    const issuesLocked = lintQuestion(locked, 1);
    expect(issuesLocked.map((i) => i.ruleId)).toContain('all-none-of-above');
    expect(issuesLocked.map((i) => i.ruleId)).not.toContain('unlocked-special-choice');
  });

  it('flags unemphasized negative stem words while respecting already-uppercase and clinical collocations', () => {
    const unemph = makeMcq('m-neg1', 'All of the following are causes of AKI except:', [
      makeChoice('a', 'Sepsis', false),
      makeChoice('b', 'Nephrotoxins', false),
      makeChoice('c', 'Hypovolemia', false),
      makeChoice('d', 'Vitamin C intake', true),
    ]);
    const negIssue = lintQuestion(unemph, 1).find(
      (i) => i.ruleId === 'unemphasized-negative-stem'
    );
    expect(negIssue?.fixable).toBe(true);

    const emph = makeMcq(
      'm-neg2',
      'Which of the following is NOT true for a patient with a false positive screening test for at least 3 months?',
      [
        makeChoice('a', 'Option A', true),
        makeChoice('b', 'Option B', false),
        makeChoice('c', 'Option C', false),
      ]
    );
    expect(
      lintQuestion(emph, 1).find((i) => i.ruleId === 'unemphasized-negative-stem')
    ).toBeUndefined();
  });

  it('flags unordered and unlocked numeric choices and accepts ascending or descending order', () => {
    const unordered = makeMcq('m-num1', 'Normal serum sodium concentration is:', [
      makeChoice('a', '140 mEq/L', true, false),
      makeChoice('b', '120 mEq/L', false, false),
      makeChoice('c', '160 mEq/L', false, false),
      makeChoice('d', '130 mEq/L', false, false),
    ]);
    const issues = lintQuestion(unordered, 1);
    expect(issues.find((i) => i.ruleId === 'unordered-numeric-choices')?.fixable).toBe(true);
    expect(issues.find((i) => i.ruleId === 'unlocked-numeric-choices')?.fixable).toBe(true);

    const descendingLocked = makeMcq('m-num2', 'Normal serum sodium concentration is:', [
      makeChoice('a', '160 mEq/L', false, true),
      makeChoice('b', '140 mEq/L', true, true),
      makeChoice('c', '130 mEq/L', false, true),
      makeChoice('d', '120 mEq/L', false, true),
    ]);
    expect(lintQuestion(descendingLocked, 1)).toHaveLength(0);
  });
});

describe('lintTestItems, applyQuickFixToItem, and applyBatchQualityFixes', () => {
  it('summarizes errors/warnings by itemId and applies safe fixes cleanly and immutably', () => {
    const items: QuestionItem[] = [
      makeMcq('q1', 'Which drug is contraindicated except in severe cases?', [
        makeChoice('a', '40 mg', false, false),
        makeChoice('b', '10 mg', true, false),
        makeChoice('c', '30 mg', false, false),
        makeChoice('d', '20 mg', false, false),
      ]),
      makeMcq('q2', 'Which of the following is least likely?', [
        makeChoice('a', 'Hyperkalemia', false, false),
        makeChoice('b', 'Metabolic acidosis', false, false),
        makeChoice('c', 'Volume overload', false, false),
        makeChoice('d', 'None of the above', true, false),
      ]),
      makeSaq('q3', 'Define osmosis.', 'Movement of water across a semipermeable membrane.'),
    ];

    const before = lintTestItems(items);
    expect(before.errorCount).toBe(0);
    expect(before.warningCount).toBeGreaterThanOrEqual(5);
    expect(before.byItemId['q1'].length).toBeGreaterThanOrEqual(3);
    expect(before.byItemId['q3']).toBeUndefined();

    // Test single-rule quick fix leaves original untouched
    const fixedSingle = applyQuickFixToItem(items[0], 'unemphasized-negative-stem');
    expect(fixedSingle.stem).toBe('Which drug is CONTRAINDICATED EXCEPT in severe cases?');
    expect(items[0].stem).toBe('Which drug is contraindicated except in severe cases?');

    // Batch fix all safe issues
    const batch = applyBatchQualityFixes(items);
    expect(batch.fixedCount).toBe(2);

    const q1Fixed = batch.items[0] as MultipleChoiceItem;
    expect(q1Fixed.stem).toBe('Which drug is CONTRAINDICATED EXCEPT in severe cases?');
    expect(q1Fixed.choices.map((c) => c.text)).toEqual(['10 mg', '20 mg', '30 mg', '40 mg']);
    expect(q1Fixed.choices[0].isCorrect).toBe(true);
    expect(q1Fixed.choices.every((c) => c.locked)).toBe(true);

    const q2Fixed = batch.items[1] as MultipleChoiceItem;
    expect(q2Fixed.stem).toBe('Which of the following is LEAST likely?');
    expect(q2Fixed.choices[3].locked).toBe(true);

    // Re-linting after batch fix should have zero fixable warnings remaining
    const after = lintTestItems(batch.items);
    expect(after.issues.filter((i) => i.fixable)).toHaveLength(0);

    // Second run is idempotent
    const secondRun = applyBatchQualityFixes(batch.items);
    expect(secondRun.fixedCount).toBe(0);
  });
});
