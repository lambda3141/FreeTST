import { describe, expect, it } from 'vitest';
import {
  buildDynamicPagePrintCss,
  choiceLabel,
  choiceLetterOnly,
  detectPaperPresetKey,
  escapeCssString,
  formatMarks,
  getEffectiveMcColumns,
  getPaperDimensionsIn,
  getSaqLineCount,
  getTitleFieldLabels,
  PAPER_PRESETS,
  resolveTokens,
} from './printLayout';
import { createEmptyTestDocument } from './tstParser';
import type { HeaderFooterConfig, MultipleChoiceItem, PageSettings, ShortAnswerItem } from './types';

describe('printLayout helpers', () => {
  it('formats marks across Horizontal, Brackets, and Parentheses styles', () => {
    expect(formatMarks(2, 'Brackets')).toBe('[2]');
    expect(formatMarks(2, 'Parentheses')).toBe('(2)');
    expect(formatMarks(2, 'Horizontal')).toBe('___/2');
    expect(formatMarks(0.5, 'Brackets')).toBe('[0.5]');
  });

  it('formats MCQ choice labels and letters for all lettering modes', () => {
    expect(choiceLabel(0, 'UpperAlpha')).toBe('A.');
    expect(choiceLabel(3, 'UpperAlpha')).toBe('D.');
    expect(choiceLetterOnly(2, 'UpperAlpha')).toBe('C');

    expect(choiceLabel(0, 'LowerAlpha')).toBe('a.');
    expect(choiceLabel(2, 'LowerAlpha')).toBe('c.');
    expect(choiceLetterOnly(3, 'LowerAlpha')).toBe('d');

    expect(choiceLabel(0, 'Numeric')).toBe('1.');
    expect(choiceLabel(4, 'Numeric')).toBe('5.');
    expect(choiceLetterOnly(0, 'Numeric')).toBe('1');
  });

  it('resolves document tokens including <D>, <V>, <SN>, <P>, and [Page]', () => {
    const doc = createEmptyTestDocument();
    doc.testOptions.currentTestVersion = 3;
    doc.testOptions.serialNumber = 'SN-42';

    expect(resolveTokens('Version <V> | <SN> | page <p>', doc)).toBe('Version 3 | SN-42 | page 1');
    expect(resolveTokens('Page [Page] of Exam', doc, '4')).toBe('Page 4 of Exam');
    expect(resolveTokens('<P>', doc, '7')).toBe('7');
    expect(resolveTokens('', doc)).toBe('');

    const resolvedDate = resolveTokens('Date: <D>', doc);
    expect(resolvedDate).toContain(String(new Date().getFullYear()));
    expect(resolvedDate).not.toContain('<D>');
  });

  it('computes SAQ line counts respecting autoLines and extraLines', () => {
    const baseItem: ShortAnswerItem = {
      id: 'sa-1',
      type: 'ShortAnswer',
      stem: 'Explain ultrafiltration.',
      answer: 'Line 1\nLine 2\nLine 3',
      autoLines: true,
      extraLines: 2,
      marks: 2,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: 0,
    };
    expect(getSaqLineCount(baseItem)).toBe(6); // (3 + 1) + 2

    expect(getSaqLineCount({ ...baseItem, autoLines: false, extraLines: 1 })).toBe(3); // 2 + 1
    expect(getSaqLineCount({ ...baseItem, answer: '', extraLines: 0 })).toBe(2);
  });

  it('resolves custom title group field labels safely with fallbacks', () => {
    const doc = createEmptyTestDocument();
    const defaultLabels = getTitleFieldLabels(doc.documentOptions.titleGroup, doc);
    expect(defaultLabels).toEqual({ field1: 'Name:', field2: 'Class:', field3: 'Date:' });

    const customTg = {
      ...doc.documentOptions.titleGroup,
      field1Label: 'Student Name:',
      field2Label: 'Roll #:',
      field3Label: '<D>',
    };
    expect(getTitleFieldLabels(customTg, doc)).toEqual({
      field1: 'Student Name:',
      field2: 'Roll #:',
      field3: 'Date:',
    });

    const fullyCustomTg = {
      ...doc.documentOptions.titleGroup,
      field1Label: 'Candidate:',
      field2Label: 'Semester:',
      field3Label: 'Paper <V>:',
    };
    expect(getTitleFieldLabels(fullyCustomTg, doc)).toEqual({
      field1: 'Candidate:',
      field2: 'Semester:',
      field3: 'Paper 1:',
    });
  });
});

describe('getPaperDimensionsIn & PAPER_PRESETS', () => {
  it('defines exact presets for A4, Letter, and Legal', () => {
    expect(PAPER_PRESETS.A4.width).toBe(827);
    expect(PAPER_PRESETS.A4.height).toBe(1169);
    expect(PAPER_PRESETS.Letter.width).toBe(850);
    expect(PAPER_PRESETS.Letter.height).toBe(1100);
    expect(PAPER_PRESETS.Legal.width).toBe(850);
    expect(PAPER_PRESETS.Legal.height).toBe(1400);
  });

  it('converts Letter portrait dimensions and margins from hundredths of an inch', () => {
    const ps: PageSettings = {
      paperSizeKind: 'Letter',
      paperWidth: 850,
      paperHeight: 1100,
      marginTop: 75,
      marginRight: 50,
      marginBottom: 100,
      marginLeft: 65,
      landscape: false,
    };
    expect(getPaperDimensionsIn(ps)).toEqual({
      widthIn: 8.5,
      heightIn: 11,
      marginTopIn: 0.75,
      marginRightIn: 0.5,
      marginBottomIn: 1,
      marginLeftIn: 0.65,
    });
    expect(detectPaperPresetKey(ps)).toBe('Letter');
  });

  it('converts A4 portrait and swaps width/height in landscape mode', () => {
    const a4Portrait: PageSettings = {
      paperSizeKind: 'A4',
      paperWidth: 827,
      paperHeight: 1169,
      marginTop: 50,
      marginRight: 50,
      marginBottom: 50,
      marginLeft: 50,
      landscape: false,
    };
    expect(getPaperDimensionsIn(a4Portrait)).toEqual({
      widthIn: 8.27,
      heightIn: 11.69,
      marginTopIn: 0.5,
      marginRightIn: 0.5,
      marginBottomIn: 0.5,
      marginLeftIn: 0.5,
    });

    const a4Landscape: PageSettings = { ...a4Portrait, landscape: true };
    expect(getPaperDimensionsIn(a4Landscape)).toEqual({
      widthIn: 11.69,
      heightIn: 8.27,
      marginTopIn: 0.5,
      marginRightIn: 0.5,
      marginBottomIn: 0.5,
      marginLeftIn: 0.5,
    });
    expect(detectPaperPresetKey(a4Landscape)).toBe('A4');
  });

  it('handles Legal preset, zero margins, and missing dimension fallbacks', () => {
    const legal: PageSettings = {
      paperSizeKind: 'Legal',
      paperWidth: 0,
      paperHeight: 0,
      marginTop: 0,
      marginRight: 25,
      marginBottom: 0,
      marginLeft: 25,
      landscape: false,
    };
    expect(getPaperDimensionsIn(legal)).toEqual({
      widthIn: 8.5,
      heightIn: 14,
      marginTopIn: 0,
      marginRightIn: 0.25,
      marginBottomIn: 0,
      marginLeftIn: 0.25,
    });
    expect(detectPaperPresetKey(legal)).toBe('Legal');
  });

  it('resolves effective MCQ columns from global option and UseLocalSettings', () => {
    const doc = createEmptyTestDocument();
    const baseMcq: MultipleChoiceItem = {
      id: 'mc-1',
      type: 'MultipleChoice',
      stem: 'Sample?',
      choices: [],
      numberOfChoicesColumns: 2,
      randomActivation: false,
      randomActivationLimit: 4,
      marks: 1,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: 0,
    };

    // Imported .tst item with UseLocalSettings = False obeys global mcColumns
    const importedMcq: MultipleChoiceItem = {
      ...baseMcq,
      rawProperties: { UseLocalSettings: { type: 'Boolean', value: 'False' } },
    };
    expect(getEffectiveMcColumns(importedMcq, { ...doc.documentOptions, mcColumns: 1 })).toBe(1);
    expect(getEffectiveMcColumns(importedMcq, { ...doc.documentOptions, mcColumns: 2 })).toBe(2);

    // Local override wins when UseLocalSettings = True
    const localMcq: MultipleChoiceItem = {
      ...baseMcq,
      rawProperties: { UseLocalSettings: { type: 'Boolean', value: 'True' } },
    };
    expect(getEffectiveMcColumns(localMcq, { ...doc.documentOptions, mcColumns: 1 })).toBe(2);
  });
});

describe('buildDynamicPagePrintCss', () => {
  it('generates @page size, margins, margin boxes, and counter(page) for <P> and [Page]', () => {
    const doc = createEmptyTestDocument();
    doc.testOptions.currentTestVersion = 2;
    doc.documentOptions.fontFamily = 'Times New Roman';
    doc.documentOptions.fontSizePt = 12;

    const ps: PageSettings = {
      paperSizeKind: 'A4',
      paperWidth: 827,
      paperHeight: 1169,
      marginTop: 75,
      marginRight: 60,
      marginBottom: 80,
      marginLeft: 65,
      landscape: false,
    };
    const header: HeaderFooterConfig = {
      visible: true,
      startPage: 1,
      field1: 'Renal Physiology',
      field2: 'Paper <V>',
      field3: 'Page [Page]',
    };
    const footer: HeaderFooterConfig = {
      visible: true,
      startPage: 1,
      field1: 'SCMT',
      field2: '',
      field3: 'page <p>',
    };

    const css = buildDynamicPagePrintCss(ps, header, footer, doc);
    expect(css).toContain('@page {');
    expect(css).toContain('size: 8.27in 11.69in;');
    expect(css).toContain('margin: 0.75in 0.6in 0.8in 0.65in;');
    expect(css).toContain('@top-left {');
    expect(css).toContain('content: "Renal Physiology";');
    expect(css).toContain('@top-center {');
    expect(css).toContain('content: "Paper 2";');
    expect(css).toContain('@top-right {');
    expect(css).toContain('content: "Page " counter(page);');
    expect(css).toContain('@bottom-left {');
    expect(css).toContain('content: "SCMT";');
    expect(css).not.toContain('@bottom-center {');
    expect(css).toContain('@bottom-right {');
    expect(css).toContain('content: "page " counter(page);');
    expect(css).toContain('font-family: "Times New Roman", serif;');
    expect(css).not.toContain('@page :first');
  });

  it('emits @page :first to hide header or footer when startPage > 1', () => {
    const doc = createEmptyTestDocument();
    const ps = doc.documentOptions.pageSettings;

    const header: HeaderFooterConfig = {
      visible: true,
      startPage: 2,
      field1: 'Dialysis Final',
      field2: '',
      field3: '',
    };
    const footer: HeaderFooterConfig = {
      visible: true,
      startPage: 1,
      field1: '',
      field2: '',
      field3: 'page <p>',
    };

    const css = buildDynamicPagePrintCss(ps, header, footer, doc);
    expect(css).toContain('@page :first {');
    expect(css).toContain('@top-left { content: none; }');
    expect(css).toContain('@top-center { content: none; }');
    expect(css).toContain('@top-right { content: none; }');
    expect(css).not.toContain('@bottom-left { content: none; }');

    const footerDelayed = buildDynamicPagePrintCss(
      ps,
      { ...header, visible: false },
      { ...footer, startPage: 2 },
      doc
    );
    expect(footerDelayed).not.toContain('@top-left {');
    expect(footerDelayed).toContain('@page :first {');
    expect(footerDelayed).toContain('@bottom-left { content: none; }');
    expect(footerDelayed).toContain('@bottom-center { content: none; }');
    expect(footerDelayed).toContain('@bottom-right { content: none; }');
  });

  it('properly escapes quotes, backslashes, newlines, and closing style sequences in CSS strings', () => {
    expect(escapeCssString('Dr. "Smith" \\ Dept\nLine 2')).toBe(
      'Dr. \\"Smith\\" \\\\ Dept\\A Line 2'
    );
    expect(escapeCssString('</style><script>')).toBe('\\3c /style><script>');

    const doc = createEmptyTestDocument();
    const css = buildDynamicPagePrintCss(
      { ...doc.documentOptions.pageSettings, landscape: true },
      {
        visible: true,
        startPage: 1,
        field1: 'Unit "A" \\ Quiz\nPart 1',
        field2: '',
        field3: '<P>',
      },
      { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      doc
    );

    expect(css).toContain('size: 11in 8.5in;');
    expect(css).toContain('content: "Unit \\"A\\" \\\\ Quiz\\A Part 1";');
    expect(css).toContain('content: counter(page);');
    expect(css).not.toContain('@bottom-');
  });
});
