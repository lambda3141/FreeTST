import { createZipArchive, type ZipInputFile } from './miniZip';
import type {
  DocumentOptions,
  HeaderFooterConfig,
  MultipleChoiceItem,
  PageSettings,
  QuestionItem,
  ShortAnswerItem,
  TestDocument,
  TitleGroupConfig,
} from './types';

export type DocxExportMode = 'student' | 'key' | 'solution' | 'compactKey';

export interface DocxExportOptions {
  mode?: DocxExportMode;
  scope?: 'active' | 'all';
  includeNotes?: boolean;
}

type ExtendedTitleGroup = TitleGroupConfig & {
  field1Label?: string;
  field2Label?: string;
  field3Label?: string;
};

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function stripIllegalXmlChars(text: string): string {
  // Remove XML 1.0 illegal control characters while preserving \t, \n, \r
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function escapeXml(text: string): string {
  return stripIllegalXmlChars(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHexColor(color: string | undefined, fallback = 'CC0000'): string {
  if (!color) return fallback;
  const cleaned = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
  }
  return fallback;
}

function formatMarks(marks: number, format: DocumentOptions['marksFormat']): string {
  if (format === 'Brackets') return `[${marks}]`;
  if (format === 'Parentheses') return `(${marks})`;
  return `___/${marks}`;
}

function formatChoiceLabel(idx: number, lettering: DocumentOptions['mcLettering']): string {
  if (lettering === 'LowerAlpha') return `${String.fromCharCode(97 + idx)}.`;
  if (lettering === 'Numeric') return `${idx + 1}.`;
  return `${String.fromCharCode(65 + idx)}.`;
}

function formatChoiceLetterOnly(idx: number, lettering: DocumentOptions['mcLettering']): string {
  if (lettering === 'LowerAlpha') return String.fromCharCode(97 + idx);
  if (lettering === 'Numeric') return String(idx + 1);
  return String.fromCharCode(65 + idx);
}

function getSaqLineCount(item: ShortAnswerItem): number {
  const base = item.autoLines
    ? Math.max(2, item.answer.split(/\r?\n/).filter((l) => l.trim().length > 0).length + 1)
    : 2;
  return base + Math.max(0, item.extraLines || 0);
}

export interface ResolvedPageTwips {
  widthTwips: number;
  heightTwips: number;
  marginTopTwips: number;
  marginRightTwips: number;
  marginBottomTwips: number;
  marginLeftTwips: number;
  landscape: boolean;
  contentWidthTwips: number;
}

export function resolvePageSettingsTwips(ps: PageSettings | undefined): ResolvedPageTwips {
  const kind = (ps?.paperSizeKind || 'Letter').toLowerCase();
  const rawW = ps?.paperWidth && ps.paperWidth > 0 ? ps.paperWidth : 0;
  const rawH = ps?.paperHeight && ps.paperHeight > 0 ? ps.paperHeight : 0;

  let baseW: number;
  let baseH: number;

  if (
    (rawW === 827 && rawH === 1169) ||
    (rawW === 0 && rawH === 0 && kind === 'a4')
  ) {
    // Exact ISO A4 dimensions in twips (210mm x 297mm)
    baseW = 11906;
    baseH = 16838;
  } else if (
    (rawW === 850 && rawH === 1100) ||
    (rawW === 0 && rawH === 0 && kind === 'letter')
  ) {
    baseW = 12240;
    baseH = 15840;
  } else if (
    (rawW === 850 && rawH === 1400) ||
    (rawW === 0 && rawH === 0 && kind === 'legal')
  ) {
    baseW = 12240;
    baseH = 20160;
  } else if (rawW > 0 && rawH > 0) {
    baseW = Math.round(rawW * 14.4);
    baseH = Math.round(rawH * 14.4);
  } else {
    baseW = 12240;
    baseH = 15840;
  }

  const landscape = Boolean(ps?.landscape);
  const widthTwips = landscape ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
  const heightTwips = landscape ? Math.min(baseW, baseH) : Math.max(baseW, baseH);

  const marginTopTwips = Math.max(180, Math.round((ps?.marginTop ?? 50) * 14.4));
  const marginRightTwips = Math.max(180, Math.round((ps?.marginRight ?? 50) * 14.4));
  const marginBottomTwips = Math.max(180, Math.round((ps?.marginBottom ?? 50) * 14.4));
  const marginLeftTwips = Math.max(180, Math.round((ps?.marginLeft ?? 50) * 14.4));

  const contentWidthTwips = Math.max(2400, widthTwips - marginLeftTwips - marginRightTwips);

  return {
    widthTwips,
    heightTwips,
    marginTopTwips,
    marginRightTwips,
    marginBottomTwips,
    marginLeftTwips,
    landscape,
    contentWidthTwips,
  };
}

interface RunStyleOptions {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  sizeHalfPt?: number;
  fontFamily?: string;
}

function buildRunProperties(style?: RunStyleOptions): string {
  if (!style) return '';
  const parts: string[] = [];
  if (style.fontFamily) {
    const f = escapeXml(style.fontFamily);
    parts.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`);
  }
  if (style.bold) parts.push('<w:b/>');
  if (style.italic) parts.push('<w:i/>');
  if (style.color) parts.push(`<w:color w:val="${normalizeHexColor(style.color, '111111')}"/>`);
  if (style.sizeHalfPt) {
    parts.push(`<w:sz w:val="${style.sizeHalfPt}"/><w:szCs w:val="${style.sizeHalfPt}"/>`);
  }
  if (parts.length === 0) return '';
  return `<w:rPr>${parts.join('')}</w:rPr>`;
}

/**
 * Emits a Word run (<w:r>) preserving explicit line breaks using <w:br/>.
 */
function buildTextRun(text: string, style?: RunStyleOptions): string {
  const rPr = buildRunProperties(style);
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const segments = lines
    .map((line) => `<w:t xml:space="preserve">${escapeXml(line)}</w:t>`)
    .join('<w:br/>');
  return `<w:r>${rPr}${segments}</w:r>`;
}

function buildTabRun(style?: RunStyleOptions): string {
  const rPr = buildRunProperties(style);
  return `<w:r>${rPr}<w:tab/></w:r>`;
}

function resolveHeaderFooterRuns(text: string, doc: TestDocument, style?: RunStyleOptions): string {
  if (!text) return '';
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const preResolved = text
    .replace(/<D>/gi, today)
    .replace(/<V>/gi, String(doc.testOptions.currentTestVersion))
    .replace(/<SN>/gi, doc.testOptions.serialNumber || '');

  // Split on <P> or [Page] tokens to emit real Word PAGE fields
  const parts = preResolved.split(/(<P>|\[Page\])/gi);
  const rPr = buildRunProperties(style);

  return parts
    .map((part) => {
      if (!part) return '';
      if (/^(<P>|\[Page\])$/i.test(part)) {
        return `<w:fldSimple w:instr=" PAGE "><w:r>${rPr}<w:t>1</w:t></w:r></w:fldSimple>`;
      }
      return buildTextRun(part, style);
    })
    .join('');
}

function buildHeaderFooterXml(
  rootTag: 'w:hdr' | 'w:ftr',
  cfg: HeaderFooterConfig,
  doc: TestDocument,
  page: ResolvedPageTwips,
  fontHalfPt: number
): string {
  const centerTab = Math.round(page.contentWidthTwips / 2);
  const rightTab = page.contentWidthTwips;
  const hfStyle: RunStyleOptions = {
    sizeHalfPt: Math.max(14, fontHalfPt - 3),
    color: '444444',
  };

  const bdr =
    rootTag === 'w:hdr'
      ? '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="CCCCCC"/></w:pBdr>'
      : '<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CCCCCC"/></w:pBdr>';

  const f1 = resolveHeaderFooterRuns(cfg.field1, doc, hfStyle);
  const f2 = resolveHeaderFooterRuns(cfg.field2, doc, hfStyle);
  const f3 = resolveHeaderFooterRuns(cfg.field3, doc, hfStyle);

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<${rootTag} xmlns:w="${W_NS}" xmlns:r="${R_NS}">` +
    `<w:p>` +
    `<w:pPr>` +
    bdr +
    `<w:tabs>` +
    `<w:tab w:val="center" w:pos="${centerTab}"/>` +
    `<w:tab w:val="right" w:pos="${rightTab}"/>` +
    `</w:tabs>` +
    `<w:spacing w:before="0" w:after="0"/>` +
    `</w:pPr>` +
    `${f1}${buildTabRun(hfStyle)}${f2}${buildTabRun(hfStyle)}${f3}` +
    `</w:p>` +
    `</${rootTag}>`
  );
}

function buildStylesXml(fontFamily: string, fontSizePt: number): string {
  const safeFont = escapeXml(fontFamily || 'Calibri');
  const halfPt = Math.max(12, Math.round((fontSizePt || 11) * 2));
  const titleHalfPt = halfPt + 8;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="${W_NS}">` +
    `<w:docDefaults>` +
    `<w:rPrDefault>` +
    `<w:rPr>` +
    `<w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/>` +
    `<w:sz w:val="${halfPt}"/>` +
    `<w:szCs w:val="${halfPt}"/>` +
    `<w:lang w:val="en-US"/>` +
    `</w:rPr>` +
    `</w:rPrDefault>` +
    `<w:pPrDefault>` +
    `<w:pPr>` +
    `<w:spacing w:after="80" w:line="264" w:lineRule="auto"/>` +
    `</w:pPr>` +
    `</w:pPrDefault>` +
    `</w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">` +
    `<w:name w:val="Normal"/>` +
    `<w:qFormat/>` +
    `</w:style>` +
    `<w:style w:type="paragraph" w:styleId="TestTitle">` +
    `<w:name w:val="Test Title"/>` +
    `<w:basedOn w:val="Normal"/>` +
    `<w:qFormat/>` +
    `<w:pPr><w:spacing w:before="0" w:after="80"/></w:pPr>` +
    `<w:rPr><w:b/><w:sz w:val="${titleHalfPt}"/><w:szCs w:val="${titleHalfPt}"/></w:rPr>` +
    `</w:style>` +
    `<w:style w:type="table" w:styleId="CompactKeyTable">` +
    `<w:name w:val="Compact Key Table"/>` +
    `<w:tblPr>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>` +
    `<w:left w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>` +
    `<w:right w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="D9D9D9"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    `</w:style>` +
    `</w:styles>`
  );
}

function buildContentTypesXml(hasHeader: boolean, hasFooter: boolean): string {
  const headerOverride = hasHeader
    ? `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>`
    : '';
  const footerOverride = hasFooter
    ? `<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`
    : '';

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    headerOverride +
    footerOverride +
    `</Types>`
  );
}

function buildRootRelsXml(): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`
  );
}

function buildDocumentRelsXml(hasHeader: boolean, hasFooter: boolean): string {
  const rels: string[] = [
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ];
  if (hasHeader) {
    rels.push(
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>`
    );
  }
  if (hasFooter) {
    rels.push(
      `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>`
    );
  }
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    rels.join('') +
    `</Relationships>`
  );
}

function resolveTitleFieldLabel(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /^<D>$/i.test(trimmed)) return fallback;
  return trimmed.endsWith(':') ? trimmed : `${trimmed}:`;
}

function buildTitleGroupParagraphs(
  doc: TestDocument,
  mode: DocxExportMode,
  fontHalfPt: number
): string[] {
  const opts = doc.documentOptions;
  const tg = opts.titleGroup as ExtendedTitleGroup;
  const paragraphs: string[] = [];

  if (!tg.visible && mode === 'student') {
    return paragraphs;
  }

  const baseTitle = tg.title?.trim() || '';
  let heading = baseTitle;
  if (mode === 'key') {
    heading = baseTitle ? `${baseTitle} — Answer Key` : 'Answer Key';
  } else if (mode === 'solution') {
    heading = baseTitle ? `${baseTitle} — Solution` : 'Solution';
  } else if (mode === 'compactKey') {
    heading = baseTitle ? `${baseTitle} — Compact Answer Key` : 'Compact Answer Key';
  }

  const showStudentLines =
    mode === 'student' &&
    tg.visible &&
    (tg.showNameLine || tg.showDateLine || tg.showClassLine);
  const showInstructions = mode !== 'compactKey' && tg.visible && Boolean(tg.instructions?.trim());

  const dividerBdr =
    '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="333333"/></w:pBdr>';

  if (heading) {
    const needsBottomDivider = !showInstructions && !showStudentLines && mode !== 'compactKey';
    paragraphs.push(
      `<w:p>` +
        `<w:pPr>` +
        `<w:pStyle w:val="TestTitle"/>` +
        (needsBottomDivider ? dividerBdr : '') +
        `<w:spacing w:before="0" w:after="${needsBottomDivider ? 160 : 60}"/>` +
        `</w:pPr>` +
        buildTextRun(heading, { bold: true, sizeHalfPt: fontHalfPt + 8 }) +
        `</w:p>`
    );
  }

  if (showInstructions) {
    const needsBottomDivider = !showStudentLines;
    paragraphs.push(
      `<w:p>` +
        `<w:pPr>` +
        (needsBottomDivider ? dividerBdr : '') +
        `<w:spacing w:before="20" w:after="${needsBottomDivider ? 160 : 80}"/>` +
        `</w:pPr>` +
        buildTextRun(tg.instructions.trim(), { italic: true, sizeHalfPt: Math.max(16, fontHalfPt - 1) }) +
        `</w:p>`
    );
  }

  if (showStudentLines) {
    const fieldRuns: string[] = [];
    const nameLabel = resolveTitleFieldLabel(tg.field1Label, 'Name:');
    const classLabel = resolveTitleFieldLabel(tg.field2Label, 'Class:');
    const dateLabel = resolveTitleFieldLabel(tg.field3Label, 'Date:');

    const lineFields: string[] = [];
    if (tg.showNameLine) lineFields.push(`${nameLabel} __________________________`);
    if (tg.showDateLine) lineFields.push(`${dateLabel} __________________`);
    if (tg.showClassLine) lineFields.push(`${classLabel} __________________`);

    fieldRuns.push(buildTextRun(lineFields.join('     '), { sizeHalfPt: fontHalfPt }));

    paragraphs.push(
      `<w:p>` +
        `<w:pPr>` +
        dividerBdr +
        `<w:spacing w:before="60" w:after="180"/>` +
        `</w:pPr>` +
        fieldRuns.join('') +
        `</w:p>`
    );
  }

  return paragraphs;
}

function getEffectiveMcColumns(item: MultipleChoiceItem, opts: DocumentOptions): number {
  const usesLocal = item.rawProperties?.UseLocalSettings?.value?.toLowerCase() === 'true';
  if (usesLocal) {
    return item.numberOfChoicesColumns === 2 ? 2 : 1;
  }
  if (opts.mcColumns === 2) {
    return 2;
  }
  if (!item.rawProperties && item.numberOfChoicesColumns === 2) {
    return 2;
  }
  return 1;
}

function buildQuestionParagraphs(
  item: QuestionItem,
  questionNumber: number,
  doc: TestDocument,
  mode: Exclude<DocxExportMode, 'compactKey'>,
  includeNotes: boolean,
  effectiveColWidthTwips: number,
  fontHalfPt: number,
  keyColor: string
): string[] {
  const opts = doc.documentOptions;
  const sol = doc.solutionOptions;
  const showKey = mode === 'key' || mode === 'solution';
  const paragraphs: string[] = [];

  const marksText = opts.showMarks ? formatMarks(item.marks, opts.marksFormat) : null;
  const keepNext = item.keepTogether ? '<w:keepNext/>' : '';
  const keepLines = item.keepTogether ? '<w:keepLines/>' : '';

  // Stem paragraph
  const stemRuns: string[] = [];
  let stemTabsXml = '';

  if (marksText && opts.marksAlignment === 'Left') {
    stemRuns.push(buildTextRun(`${marksText} `, { bold: true, sizeHalfPt: Math.max(16, fontHalfPt - 1) }));
  }

  stemRuns.push(buildTextRun(`${questionNumber}. `, { bold: true }));
  stemRuns.push(buildTextRun(item.stem.trim()));

  if (marksText && opts.marksAlignment === 'Inline') {
    stemRuns.push(buildTextRun(`  ${marksText}`, { bold: true, sizeHalfPt: Math.max(16, fontHalfPt - 1) }));
  } else if (marksText && opts.marksAlignment === 'Right') {
    stemTabsXml = `<w:tabs><w:tab w:val="right" w:pos="${effectiveColWidthTwips}"/></w:tabs>`;
    stemRuns.push(buildTabRun());
    stemRuns.push(buildTextRun(marksText, { bold: true, sizeHalfPt: Math.max(16, fontHalfPt - 1) }));
  }

  paragraphs.push(
    `<w:p>` +
      `<w:pPr>` +
      keepNext +
      keepLines +
      stemTabsXml +
      `<w:spacing w:before="140" w:after="60"/>` +
      `<w:ind w:left="360" w:hanging="360"/>` +
      `</w:pPr>` +
      stemRuns.join('') +
      `</w:p>`
  );

  // Question body
  if (item.type === 'MultipleChoice') {
    const choiceCols =
      opts.columns === 1 && getEffectiveMcColumns(item, opts) === 2 ? 2 : 1;

    if (choiceCols === 2 && item.choices.length > 0) {
      const colW = Math.floor((effectiveColWidthTwips - 360) / 2);
      const rowsXml: string[] = [];
      for (let i = 0; i < item.choices.length; i += 2) {
        const pair = [item.choices[i], item.choices[i + 1]];
        const cellsXml = pair
          .map((choice, offset) => {
            if (!choice) {
              return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="30"/></w:pPr></w:p></w:tc>`;
            }
            const cIdx = i + offset;
            const isHighlighted = showKey && choice.isCorrect;
            const label = formatChoiceLabel(cIdx, opts.mcLettering);
            const runStyle: RunStyleOptions | undefined = isHighlighted
              ? { bold: true, color: keyColor }
              : undefined;
            return (
              `<w:tc>` +
              `<w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>` +
              `<w:p>` +
              `<w:pPr><w:spacing w:before="20" w:after="30"/><w:ind w:left="300" w:hanging="300"/></w:pPr>` +
              buildTextRun(`${label} `, runStyle) +
              buildTextRun(choice.text.trim(), runStyle) +
              `</w:p>` +
              `</w:tc>`
            );
          })
          .join('');
        rowsXml.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cellsXml}</w:tr>`);
      }

      paragraphs.push(
        `<w:tbl>` +
          `<w:tblPr>` +
          `<w:tblW w:w="${effectiveColWidthTwips - 360}" w:type="dxa"/>` +
          `<w:tblInd w:w="360" w:type="dxa"/>` +
          `<w:tblBorders>` +
          `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `</w:tblBorders>` +
          `</w:tblPr>` +
          `<w:tblGrid><w:gridCol w:w="${colW}"/><w:gridCol w:w="${colW}"/></w:tblGrid>` +
          rowsXml.join('') +
          `</w:tbl>`
      );
    } else {
      item.choices.forEach((choice, cIdx) => {
        const isLastChoice = cIdx === item.choices.length - 1;
        const isHighlighted = showKey && choice.isCorrect;
        const label = formatChoiceLabel(cIdx, opts.mcLettering);
        const runStyle: RunStyleOptions | undefined = isHighlighted
          ? { bold: true, color: keyColor }
          : undefined;
        const choiceKeepNext = item.keepTogether && !isLastChoice ? '<w:keepNext/>' : '';

        paragraphs.push(
          `<w:p>` +
            `<w:pPr>` +
            choiceKeepNext +
            `<w:spacing w:before="20" w:after="${isLastChoice ? 80 : 30}"/>` +
            `<w:ind w:left="660" w:hanging="300"/>` +
            `</w:pPr>` +
            buildTextRun(`${label} `, runStyle) +
            buildTextRun(choice.text.trim(), runStyle) +
            `</w:p>`
        );
      });
    }
  } else {
    // ShortAnswer
    const hideSaqAnswer = mode === 'solution' && sol.hideShortAnswer;
    const showModelAnswer = showKey && !hideSaqAnswer;

    if (showModelAnswer) {
      const answerText = item.answer.trim() || '(no model answer)';
      const answerLines = answerText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
      const lineBdr = opts.answerLinesVisible
        ? '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="666666"/></w:pBdr>'
        : '';

      answerLines.forEach((line, idx) => {
        const isLast = idx === answerLines.length - 1;
        paragraphs.push(
          `<w:p>` +
            `<w:pPr>` +
            lineBdr +
            `<w:spacing w:before="30" w:after="${isLast ? 80 : 30}"/>` +
            `<w:ind w:left="360"/>` +
            `</w:pPr>` +
            buildTextRun(line, { color: keyColor }) +
            `</w:p>`
        );
      });

      if (opts.answerLinesVisible && item.extraLines > 0) {
        for (let l = 0; l < item.extraLines; l++) {
          paragraphs.push(
            `<w:p>` +
              `<w:pPr>` +
              `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="666666"/></w:pBdr>` +
              `<w:spacing w:before="140" w:after="60"/>` +
              `<w:ind w:left="360"/>` +
              `</w:pPr>` +
              `<w:r><w:t xml:space="preserve"> </w:t></w:r>` +
              `</w:p>`
          );
        }
      }
    } else if (opts.answerLinesVisible) {
      const lineCount = getSaqLineCount(item);
      for (let l = 0; l < lineCount; l++) {
        paragraphs.push(
          `<w:p>` +
            `<w:pPr>` +
            `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="666666"/></w:pBdr>` +
            `<w:spacing w:before="160" w:after="60"/>` +
            `<w:ind w:left="360"/>` +
            `</w:pPr>` +
            `<w:r><w:t xml:space="preserve"> </w:t></w:r>` +
            `</w:p>`
        );
      }
    }
  }

  // Optional Notes
  if (includeNotes && item.notes.trim()) {
    const leader = (sol.notesLeader || 'Notes:').trim();
    const prefix = leader.endsWith(':') ? `${leader} ` : `${leader}: `;
    paragraphs.push(
      `<w:p>` +
        `<w:pPr>` +
        `<w:pBdr><w:left w:val="single" w:sz="12" w:space="6" w:color="999999"/></w:pBdr>` +
        `<w:spacing w:before="30" w:after="80"/>` +
        `<w:ind w:left="420"/>` +
        `</w:pPr>` +
        buildTextRun(prefix, { bold: true, italic: true, color: '444444', sizeHalfPt: Math.max(16, fontHalfPt - 2) }) +
        buildTextRun(item.notes.trim(), { italic: true, color: '444444', sizeHalfPt: Math.max(16, fontHalfPt - 2) }) +
        `</w:p>`
    );
  }

  return paragraphs;
}

function buildCompactKeyBody(
  items: QuestionItem[],
  doc: TestDocument,
  includeNotes: boolean,
  page: ResolvedPageTwips,
  fontHalfPt: number,
  keyColor: string
): string[] {
  const opts = doc.documentOptions;
  const blocks: string[] = [];

  const mcqEntries: Array<{ num: number; item: MultipleChoiceItem }> = [];
  const saqEntries: Array<{ num: number; item: ShortAnswerItem }> = [];
  let totalMarks = 0;

  items.forEach((item, idx) => {
    totalMarks += item.marks || 0;
    if (item.type === 'MultipleChoice') {
      mcqEntries.push({ num: idx + 1, item });
    } else {
      saqEntries.push({ num: idx + 1, item });
    }
  });

  // Summary subtitle line
  const summaryParts = [
    `${items.length} question${items.length === 1 ? '' : 's'}`,
    mcqEntries.length > 0 ? `${mcqEntries.length} MCQ` : '',
    saqEntries.length > 0 ? `${saqEntries.length} SAQ` : '',
    `${totalMarks} total mark${totalMarks === 1 ? '' : 's'}`,
    doc.testOptions.currentTestVersion > 1 ? `Version ${doc.testOptions.currentTestVersion}` : '',
  ].filter(Boolean);

  blocks.push(
    `<w:p>` +
      `<w:pPr>` +
      `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="333333"/></w:pBdr>` +
      `<w:spacing w:before="0" w:after="160"/>` +
      `</w:pPr>` +
      buildTextRun(summaryParts.join('   |   '), { color: '444444', sizeHalfPt: Math.max(16, fontHalfPt - 2) }) +
      `</w:p>`
  );

  const cellMargins =
    `<w:tblCellMar>` +
    `<w:top w:w="50" w:type="dxa"/><w:left w:w="80" w:type="dxa"/>` +
    `<w:bottom w:w="50" w:type="dxa"/><w:right w:w="80" w:type="dxa"/>` +
    `</w:tblCellMar>`;

  const tableBorders =
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="999999"/>` +
    `<w:left w:val="single" w:sz="4" w:space="0" w:color="999999"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="999999"/>` +
    `<w:right w:val="single" w:sz="4" w:space="0" w:color="999999"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>` +
    `</w:tblBorders>`;

  // Multi-column MCQ Key Table (up to 4 column pairs, column-major reading order)
  if (mcqEntries.length > 0) {
    const colGroups = Math.min(4, Math.max(1, mcqEntries.length));
    const rowCount = Math.ceil(mcqEntries.length / colGroups);
    const groupWidth = Math.floor(page.contentWidthTwips / colGroups);
    const numColW = Math.max(540, Math.floor(groupWidth * 0.36));
    const ansColW = Math.max(700, groupWidth - numColW);
    const compactFont = Math.max(16, fontHalfPt - 2);

    const headerCells: string[] = [];
    for (let g = 0; g < colGroups; g++) {
      headerCells.push(
        `<w:tc><w:tcPr><w:tcW w:w="${numColW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="DCEBF7"/></w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
          buildTextRun('Q#', { bold: true, sizeHalfPt: compactFont }) +
          `</w:p></w:tc>`
      );
      headerCells.push(
        `<w:tc><w:tcPr><w:tcW w:w="${ansColW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="DCEBF7"/></w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
          buildTextRun(opts.showMarks ? 'Key (Marks)' : 'Key', { bold: true, sizeHalfPt: compactFont }) +
          `</w:p></w:tc>`
      );
    }

    const rows: string[] = [`<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${headerCells.join('')}</w:tr>`];

    for (let r = 0; r < rowCount; r++) {
      const shadeXml =
        r % 2 === 1 ? '<w:shd w:val="clear" w:color="auto" w:fill="F7F7F7"/>' : '';
      const rowCells: string[] = [];

      for (let g = 0; g < colGroups; g++) {
        const entryIdx = g * rowCount + r;
        const entry = mcqEntries[entryIdx];
        if (!entry) {
          rowCells.push(
            `<w:tc><w:tcPr><w:tcW w:w="${numColW}" w:type="dxa"/>${shadeXml}</w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p></w:tc>`
          );
          rowCells.push(
            `<w:tc><w:tcPr><w:tcW w:w="${ansColW}" w:type="dxa"/>${shadeXml}</w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p></w:tc>`
          );
        } else {
          const correctLetters = entry.item.choices
            .map((c, cIdx) => (c.isCorrect ? formatChoiceLetterOnly(cIdx, opts.mcLettering) : null))
            .filter((v): v is string => v !== null);
          const ansText = correctLetters.length > 0 ? correctLetters.join(', ') : '—';

          rowCells.push(
            `<w:tc><w:tcPr><w:tcW w:w="${numColW}" w:type="dxa"/>${shadeXml}</w:tcPr>` +
              `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
              buildTextRun(`${entry.num}.`, { bold: true, sizeHalfPt: compactFont }) +
              `</w:p></w:tc>`
          );

          const ansRuns = [
            buildTextRun(ansText, { bold: true, color: keyColor, sizeHalfPt: compactFont }),
          ];
          if (opts.showMarks) {
            ansRuns.push(
              buildTextRun(` (${entry.item.marks})`, { color: '555555', sizeHalfPt: Math.max(14, compactFont - 2) })
            );
          }

          rowCells.push(
            `<w:tc><w:tcPr><w:tcW w:w="${ansColW}" w:type="dxa"/>${shadeXml}</w:tcPr>` +
              `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
              ansRuns.join('') +
              `</w:p></w:tc>`
          );
        }
      }

      rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${rowCells.join('')}</w:tr>`);
    }

    const mcqGridCols = Array.from({ length: colGroups })
      .map(() => `<w:gridCol w:w="${numColW}"/><w:gridCol w:w="${ansColW}"/>`)
      .join('');

    blocks.push(
      `<w:tbl>` +
        `<w:tblPr>` +
        `<w:tblStyle w:val="CompactKeyTable"/>` +
        `<w:tblW w:w="${page.contentWidthTwips}" w:type="dxa"/>` +
        tableBorders +
        cellMargins +
        `</w:tblPr>` +
        `<w:tblGrid>${mcqGridCols}</w:tblGrid>` +
        rows.join('') +
        `</w:tbl>`
    );
  }

  // SAQ Key Table (if any SAQs exist)
  if (saqEntries.length > 0) {
    blocks.push(
      `<w:p>` +
        `<w:pPr><w:spacing w:before="200" w:after="80"/></w:pPr>` +
        buildTextRun('Short Answer Model Keys', { bold: true, sizeHalfPt: fontHalfPt + 2 }) +
        `</w:p>`
    );

    const numColW = 720;
    const marksColW = opts.showMarks ? 900 : 0;
    const ansColW = Math.max(2000, page.contentWidthTwips - numColW - marksColW);
    const compactFont = Math.max(16, fontHalfPt - 1);

    const headerCells = [
      `<w:tc><w:tcPr><w:tcW w:w="${numColW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="DCEBF7"/></w:tcPr>` +
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
        buildTextRun('Q#', { bold: true, sizeHalfPt: compactFont }) +
        `</w:p></w:tc>`,
      `<w:tc><w:tcPr><w:tcW w:w="${ansColW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="DCEBF7"/></w:tcPr>` +
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>` +
        buildTextRun('Model Answer', { bold: true, sizeHalfPt: compactFont }) +
        `</w:p></w:tc>`,
    ];
    if (opts.showMarks) {
      headerCells.push(
        `<w:tc><w:tcPr><w:tcW w:w="${marksColW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="DCEBF7"/></w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
          buildTextRun('Marks', { bold: true, sizeHalfPt: compactFont }) +
          `</w:p></w:tc>`
      );
    }

    const saqRows: string[] = [
      `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${headerCells.join('')}</w:tr>`,
    ];

    for (const entry of saqEntries) {
      const answerContent = entry.item.answer.trim() || '(no model answer)';
      const cellParagraphs: string[] = [
        `<w:p><w:pPr><w:spacing w:before="0" w:after="${includeNotes && entry.item.notes.trim() ? 40 : 0}"/></w:pPr>` +
          buildTextRun(answerContent, { color: keyColor, sizeHalfPt: compactFont }) +
          `</w:p>`,
      ];

      if (includeNotes && entry.item.notes.trim()) {
        cellParagraphs.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>` +
            buildTextRun(`Notes: ${entry.item.notes.trim()}`, {
              italic: true,
              color: '555555',
              sizeHalfPt: Math.max(14, compactFont - 2),
            }) +
            `</w:p>`
        );
      }

      const cells = [
        `<w:tc><w:tcPr><w:tcW w:w="${numColW}" w:type="dxa"/></w:tcPr>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
          buildTextRun(`${entry.num}.`, { bold: true, sizeHalfPt: compactFont }) +
          `</w:p></w:tc>`,
        `<w:tc><w:tcPr><w:tcW w:w="${ansColW}" w:type="dxa"/></w:tcPr>${cellParagraphs.join('')}</w:tc>`,
      ];

      if (opts.showMarks) {
        cells.push(
          `<w:tc><w:tcPr><w:tcW w:w="${marksColW}" w:type="dxa"/></w:tcPr>` +
            `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>` +
            buildTextRun(String(entry.item.marks), { sizeHalfPt: compactFont }) +
            `</w:p></w:tc>`
        );
      }

      saqRows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join('')}</w:tr>`);
    }

    const saqGridCols =
      `<w:gridCol w:w="${numColW}"/><w:gridCol w:w="${ansColW}"/>` +
      (opts.showMarks ? `<w:gridCol w:w="${marksColW}"/>` : '');

    blocks.push(
      `<w:tbl>` +
        `<w:tblPr>` +
        `<w:tblStyle w:val="CompactKeyTable"/>` +
        `<w:tblW w:w="${page.contentWidthTwips}" w:type="dxa"/>` +
        tableBorders +
        cellMargins +
        `</w:tblPr>` +
        `<w:tblGrid>${saqGridCols}</w:tblGrid>` +
        saqRows.join('') +
        `</w:tbl>`
    );
  }

  return blocks;
}

/**
 * Exports a FreeTST TestDocument into a valid OOXML Word document (.docx) byte array.
 */
export function exportTestToDocx(
  doc: TestDocument,
  options?: DocxExportOptions
): Uint8Array {
  const mode: DocxExportMode = options?.mode ?? 'student';
  const scope = options?.scope ?? 'active';
  const includeNotes =
    options?.includeNotes ?? (mode === 'solution' ? doc.solutionOptions.showNotes : false);

  const opts = doc.documentOptions;
  const items = scope === 'active' ? doc.items.filter((it) => it.isActive) : doc.items;

  const fontFamily = opts.fontFamily || 'Calibri';
  const fontSizePt = opts.fontSizePt || 11;
  const fontHalfPt = Math.max(12, Math.round(fontSizePt * 2));
  const keyColor = normalizeHexColor(opts.keyTextColor, 'CC0000');

  const page = resolvePageSettingsTwips(opts.pageSettings);
  const docCols = mode === 'compactKey' ? 1 : Math.max(1, Math.min(2, opts.columns || 1));
  const colSpaceTwips = 420;
  const effectiveColWidthTwips =
    docCols > 1
      ? Math.floor((page.contentWidthTwips - colSpaceTwips * (docCols - 1)) / docCols)
      : page.contentWidthTwips;

  const hasHeader =
    mode !== 'compactKey' &&
    opts.header.visible &&
    Boolean(opts.header.field1 || opts.header.field2 || opts.header.field3);
  const hasFooter =
    mode !== 'compactKey' &&
    opts.footer.visible &&
    Boolean(opts.footer.field1 || opts.footer.field2 || opts.footer.field3);

  const bodyElements: string[] = [];

  // Title Group
  bodyElements.push(...buildTitleGroupParagraphs(doc, mode, fontHalfPt));

  if (items.length === 0) {
    bodyElements.push(
      `<w:p>` +
        `<w:pPr><w:spacing w:before="120" w:after="120"/></w:pPr>` +
        buildTextRun('No questions to export.', { italic: true, color: '666666' }) +
        `</w:p>`
    );
  } else if (mode === 'compactKey') {
    bodyElements.push(...buildCompactKeyBody(items, doc, includeNotes, page, fontHalfPt, keyColor));
  } else {
    items.forEach((item, idx) => {
      bodyElements.push(
        ...buildQuestionParagraphs(
          item,
          idx + 1,
          doc,
          mode,
          includeNotes,
          effectiveColWidthTwips,
          fontHalfPt,
          keyColor
        )
      );
    });
  }

  // OOXML requires a paragraph after a trailing table before <w:sectPr>
  if (
    bodyElements.length > 0 &&
    bodyElements[bodyElements.length - 1].endsWith('</w:tbl>')
  ) {
    bodyElements.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>');
  }

  // Section properties (strict OOXML element order: headerRef/footerRef, pgSz, pgMar, cols, titlePg)
  const useTitlePg =
    (hasHeader && opts.header.startPage > 1) || (hasFooter && opts.footer.startPage > 1);
  const sectPrParts: string[] = [];
  if (hasHeader) {
    sectPrParts.push(`<w:headerReference w:type="default" r:id="rId2"/>`);
    if (useTitlePg && opts.header.startPage <= 1) {
      sectPrParts.push(`<w:headerReference w:type="first" r:id="rId2"/>`);
    }
  }
  if (hasFooter) {
    sectPrParts.push(`<w:footerReference w:type="default" r:id="rId3"/>`);
    if (useTitlePg && opts.footer.startPage <= 1) {
      sectPrParts.push(`<w:footerReference w:type="first" r:id="rId3"/>`);
    }
  }
  sectPrParts.push(
    `<w:pgSz w:w="${page.widthTwips}" w:h="${page.heightTwips}"${page.landscape ? ' w:orient="landscape"' : ''}/>`
  );
  sectPrParts.push(
    `<w:pgMar w:top="${page.marginTopTwips}" w:right="${page.marginRightTwips}" w:bottom="${page.marginBottomTwips}" w:left="${page.marginLeftTwips}" w:header="450" w:footer="450" w:gutter="0"/>`
  );
  if (docCols > 1) {
    sectPrParts.push(
      `<w:cols w:num="${docCols}" w:space="${colSpaceTwips}"${opts.columnLineVisible ? ' w:sep="1"' : ''}/>`
    );
  } else {
    sectPrParts.push(`<w:cols w:space="720"/>`);
  }
  if (useTitlePg) {
    sectPrParts.push('<w:titlePg/>');
  }

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}">` +
    `<w:body>` +
    bodyElements.join('') +
    `<w:sectPr>${sectPrParts.join('')}</w:sectPr>` +
    `</w:body>` +
    `</w:document>`;

  const files: ZipInputFile[] = [
    { name: '[Content_Types].xml', data: buildContentTypesXml(hasHeader, hasFooter) },
    { name: '_rels/.rels', data: buildRootRelsXml() },
    { name: 'word/_rels/document.xml.rels', data: buildDocumentRelsXml(hasHeader, hasFooter) },
    { name: 'word/styles.xml', data: buildStylesXml(fontFamily, fontSizePt) },
    { name: 'word/document.xml', data: documentXml },
  ];

  if (hasHeader) {
    files.push({
      name: 'word/header1.xml',
      data: buildHeaderFooterXml('w:hdr', opts.header, doc, page, fontHalfPt),
    });
  }
  if (hasFooter) {
    files.push({
      name: 'word/footer1.xml',
      data: buildHeaderFooterXml('w:ftr', opts.footer, doc, page, fontHalfPt),
    });
  }

  return createZipArchive(files);
}
