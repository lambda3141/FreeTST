import type {
  DocumentOptions,
  HeaderFooterConfig,
  MultipleChoiceItem,
  PageSettings,
  ShortAnswerItem,
  TestDocument,
  TitleGroupConfig,
} from './types';

export type PaperPresetKey = 'A4' | 'Letter' | 'Legal';

export interface PaperPreset {
  kind: PaperPresetKey;
  label: string;
  width: number; // hundredths of an inch
  height: number; // hundredths of an inch
}

export const PAPER_PRESETS: Record<PaperPresetKey, PaperPreset> = {
  A4: { kind: 'A4', label: 'A4 (8.27" x 11.69")', width: 827, height: 1169 },
  Letter: { kind: 'Letter', label: 'Letter (8.5" x 11")', width: 850, height: 1100 },
  Legal: { kind: 'Legal', label: 'Legal (8.5" x 14")', width: 850, height: 1400 },
};

export const FONT_FAMILY_OPTIONS = [
  'Calibri',
  'Arial',
  'Times New Roman',
  'Georgia',
  'Segoe UI',
] as const;

export interface PaperDimensionsIn {
  widthIn: number;
  heightIn: number;
  marginTopIn: number;
  marginRightIn: number;
  marginBottomIn: number;
  marginLeftIn: number;
}

type TitleGroupWithOptionalLabels = TitleGroupConfig & {
  field1Label?: string;
  field2Label?: string;
  field3Label?: string;
};

function roundInches(val: number): number {
  return Math.round(val * 1000) / 1000;
}

function safeHundredths(value: number | undefined, fallback: number, allowZero: boolean): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  if (allowZero ? value < 0 : value <= 0) return fallback;
  return value;
}

function getFallbackPreset(kind: string | undefined): PaperPreset {
  const normalized = (kind || '').trim().toLowerCase();
  if (normalized === 'a4') return PAPER_PRESETS.A4;
  if (normalized === 'legal') return PAPER_PRESETS.Legal;
  return PAPER_PRESETS.Letter;
}

export function detectPaperPresetKey(ps: PageSettings): PaperPresetKey | 'Custom' {
  const normalized = (ps.paperSizeKind || '').trim().toLowerCase();
  if (normalized === 'a4') return 'A4';
  if (normalized === 'letter') return 'Letter';
  if (normalized === 'legal') return 'Legal';

  for (const preset of Object.values(PAPER_PRESETS)) {
    if (
      Math.abs(ps.paperWidth - preset.width) <= 2 &&
      Math.abs(ps.paperHeight - preset.height) <= 2
    ) {
      return preset.kind;
    }
  }
  return 'Custom';
}

export function formatMarks(marks: number, format: DocumentOptions['marksFormat']): string {
  if (format === 'Brackets') return `[${marks}]`;
  if (format === 'Parentheses') return `(${marks})`;
  return `___/${marks}`;
}

export function choiceLetterOnly(idx: number, lettering: DocumentOptions['mcLettering']): string {
  if (lettering === 'LowerAlpha') return String.fromCharCode(97 + idx);
  if (lettering === 'Numeric') return String(idx + 1);
  return String.fromCharCode(65 + idx);
}

export function choiceLabel(idx: number, lettering: DocumentOptions['mcLettering']): string {
  return `${choiceLetterOnly(idx, lettering)}.`;
}

function formatTodayDate(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function resolveNonPageTokens(text: string, doc: TestDocument): string {
  if (!text) return '';
  const today = formatTodayDate();
  return text
    .replace(/<D>/gi, today)
    .replace(/<V>/gi, String(doc.testOptions.currentTestVersion))
    .replace(/<SN>/gi, doc.testOptions.serialNumber || '');
}

export function resolveTokens(
  text: string,
  doc: TestDocument,
  pagePlaceholder = '1'
): string {
  if (!text) return '';
  return resolveNonPageTokens(text, doc).replace(/<P>|\[Page\]/gi, pagePlaceholder);
}

export function getSaqLineCount(item: ShortAnswerItem): number {
  const base = item.autoLines
    ? Math.max(2, item.answer.split(/\r?\n/).filter((l) => l.trim().length > 0).length + 1)
    : 2;
  return base + Math.max(0, item.extraLines || 0);
}

export function getEffectiveMcColumns(
  item: MultipleChoiceItem,
  docOpts: DocumentOptions
): number {
  const usesLocal = item.rawProperties?.UseLocalSettings?.value?.toLowerCase() === 'true';
  if (usesLocal) {
    return item.numberOfChoicesColumns === 2 ? 2 : 1;
  }
  if (docOpts.mcColumns === 2) {
    return 2;
  }
  if (!item.rawProperties && item.numberOfChoicesColumns === 2) {
    return 2;
  }
  return 1;
}

export function getTitleFieldLabels(
  tg: TitleGroupConfig,
  doc: TestDocument
): { field1: string; field2: string; field3: string } {
  const ext = tg as TitleGroupWithOptionalLabels;

  const raw1 = ext.field1Label?.trim();
  const raw2 = ext.field2Label?.trim();
  const raw3 = ext.field3Label?.trim();

  const field1 = raw1 ? resolveTokens(raw1, doc) : 'Name:';
  const field2 = raw2 ? resolveTokens(raw2, doc) : 'Class:';
  const field3 =
    !raw3 || raw3.toLowerCase() === '<d>' ? 'Date:' : resolveTokens(raw3, doc);

  return { field1, field2, field3 };
}

export function getPaperDimensionsIn(ps: PageSettings): PaperDimensionsIn {
  const fallback = getFallbackPreset(ps.paperSizeKind);
  const rawWidth = safeHundredths(ps.paperWidth, fallback.width, false);
  const rawHeight = safeHundredths(ps.paperHeight, fallback.height, false);

  const widthIn = roundInches((ps.landscape ? rawHeight : rawWidth) / 100);
  const heightIn = roundInches((ps.landscape ? rawWidth : rawHeight) / 100);

  return {
    widthIn,
    heightIn,
    marginTopIn: roundInches(safeHundredths(ps.marginTop, 100, true) / 100),
    marginRightIn: roundInches(safeHundredths(ps.marginRight, 100, true) / 100),
    marginBottomIn: roundInches(safeHundredths(ps.marginBottom, 100, true) / 100),
    marginLeftIn: roundInches(safeHundredths(ps.marginLeft, 100, true) / 100),
  };
}

export function escapeCssString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r\n|\r|\n/g, '\\A ')
    .replace(/<\/style/gi, '\\3c /style');
}

const CSS_GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
]);

const SERIF_FONT_HINTS = new Set(['times new roman', 'georgia', 'garamond', 'cambria']);

export function formatCssFontFamily(fontFamily: string | undefined): string {
  const raw = (fontFamily || '').trim();
  if (!raw) return '"Calibri", "Segoe UI", sans-serif';

  const parts = raw
    .split(',')
    .map((p) => p.trim().replace(/^["']|["']$/g, '').trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) return '"Calibri", "Segoe UI", sans-serif';

  let hasGeneric = false;
  const formatted = parts.map((part) => {
    const lower = part.toLowerCase();
    if (CSS_GENERIC_FAMILIES.has(lower)) {
      hasGeneric = true;
      return lower;
    }
    return `"${escapeCssString(part)}"`;
  });

  if (!hasGeneric) {
    const firstLower = parts[0].toLowerCase();
    formatted.push(SERIF_FONT_HINTS.has(firstLower) ? 'serif' : 'sans-serif');
  }

  return formatted.join(', ');
}

function buildCssContentExpression(rawField: string, doc: TestDocument): string | null {
  if (!rawField || rawField.trim().length === 0) return null;

  const segments = rawField.split(/(<P>|\[Page\])/gi);
  const tokens: string[] = [];

  for (const segment of segments) {
    if (!segment) continue;
    if (/^(?:<P>|\[Page\])$/i.test(segment)) {
      tokens.push('counter(page)');
    } else {
      const resolved = resolveNonPageTokens(segment, doc);
      if (resolved.length > 0) {
        tokens.push(`"${escapeCssString(resolved)}"`);
      }
    }
  }

  return tokens.length > 0 ? tokens.join(' ') : null;
}

function buildMarginBoxRule(
  boxName: string,
  contentExpr: string,
  fontCss: string,
  fontSizePt: number,
  isTop: boolean
): string {
  const align = isTop ? 'bottom' : 'top';
  const padProp = isTop ? 'padding-bottom' : 'padding-top';
  return [
    `  @${boxName} {`,
    `    content: ${contentExpr};`,
    `    font-family: ${fontCss};`,
    `    font-size: ${fontSizePt}pt;`,
    '    color: #333333;',
    `    vertical-align: ${align};`,
    `    ${padProp}: 6pt;`,
    '  }',
  ].join('\n');
}

export function buildDynamicPagePrintCss(
  ps: PageSettings,
  header: HeaderFooterConfig,
  footer: HeaderFooterConfig,
  doc: TestDocument
): string {
  const dims = getPaperDimensionsIn(ps);
  const fontCss = formatCssFontFamily(doc.documentOptions.fontFamily);
  const baseFontPt = doc.documentOptions.fontSizePt || 11;
  const hfFontPt = Math.max(8, Math.round(baseFontPt * 0.85 * 10) / 10);

  const pageLines: string[] = [
    '@page {',
    `  size: ${dims.widthIn}in ${dims.heightIn}in;`,
    `  margin: ${dims.marginTopIn}in ${dims.marginRightIn}in ${dims.marginBottomIn}in ${dims.marginLeftIn}in;`,
  ];

  if (header.visible) {
    const topBoxes: Array<[string, string]> = [
      ['top-left', header.field1],
      ['top-center', header.field2],
      ['top-right', header.field3],
    ];
    for (const [boxName, rawVal] of topBoxes) {
      const expr = buildCssContentExpression(rawVal, doc);
      if (expr) {
        pageLines.push(buildMarginBoxRule(boxName, expr, fontCss, hfFontPt, true));
      }
    }
  }

  if (footer.visible) {
    const bottomBoxes: Array<[string, string]> = [
      ['bottom-left', footer.field1],
      ['bottom-center', footer.field2],
      ['bottom-right', footer.field3],
    ];
    for (const [boxName, rawVal] of bottomBoxes) {
      const expr = buildCssContentExpression(rawVal, doc);
      if (expr) {
        pageLines.push(buildMarginBoxRule(boxName, expr, fontCss, hfFontPt, false));
      }
    }
  }

  pageLines.push('}');

  const firstPageLines: string[] = [];
  if (header.visible && header.startPage > 1) {
    firstPageLines.push('  @top-left { content: none; }');
    firstPageLines.push('  @top-center { content: none; }');
    firstPageLines.push('  @top-right { content: none; }');
  }
  if (footer.visible && footer.startPage > 1) {
    firstPageLines.push('  @bottom-left { content: none; }');
    firstPageLines.push('  @bottom-center { content: none; }');
    firstPageLines.push('  @bottom-right { content: none; }');
  }

  if (firstPageLines.length > 0) {
    pageLines.push('@page :first {');
    pageLines.push(...firstPageLines);
    pageLines.push('}');
  }

  return pageLines.join('\n');
}
