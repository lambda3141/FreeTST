import { XMLParser } from 'fast-xml-parser';
import type {
  AnswerSheetOptions,
  ChoiceItem,
  DocumentOptions,
  HeaderFooterConfig,
  MultipleChoiceItem,
  PageSettings,
  QuestionItem,
  ShortAnswerItem,
  SolutionOptions,
  TestDocument,
  TestInfo,
  TestOptions,
  TitleGroupConfig,
} from './types';

export type RawPropertyMap = Record<string, { type: string; value: string }>;

interface XmlPropertyNode {
  '@_Name'?: string;
  '@_Type'?: string;
  '@_Value'?: string;
}

/**
 * Converts a .NET signed 32-bit ARGB integer (e.g. -65536 for #ff0000) to a #rrggbb hex string.
 */
export function argbIntToHex(value: string | number | undefined, fallback = '#000000'): string {
  if (value === undefined || value === '') return fallback;
  const num = typeof value === 'number' ? value : parseInt(value, 10);
  if (Number.isNaN(num)) return fallback;
  const rgb = (num >>> 0) & 0xffffff;
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/**
 * Converts a #rrggbb hex string to a .NET signed 32-bit ARGB integer (alpha = 0xFF).
 */
export function hexToArgbInt(hex: string, fallback = -16777216): number {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  const rgb = parseInt(cleaned, 16);
  return (0xff000000 | rgb) | 0;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const lower = value.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  return fallback;
}

function parseIntSafe(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

function parseFloatSafe(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = parseFloat(value);
  return Number.isNaN(n) ? fallback : n;
}

function decodeXmlEntities(value: string): string {
  if (!value.includes('&')) return value;
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractProperties(container: Record<string, unknown> | undefined): RawPropertyMap {
  const map: RawPropertyMap = {};
  if (!container) return map;
  const props = container.Property;
  const list: XmlPropertyNode[] = Array.isArray(props) ? props : props ? [props as XmlPropertyNode] : [];
  for (const p of list) {
    const name = p['@_Name'];
    if (name !== undefined) {
      map[name] = {
        type: p['@_Type'] ?? 'String',
        value: decodeXmlEntities(p['@_Value'] ?? ''),
      };
    }
  }
  return map;
}

function parseFontSpec(value: string | undefined): { fontFamily: string; fontSizePt: number } {
  if (!value) return { fontFamily: 'Calibri', fontSizePt: 12 };
  // Format 1: "Calibri|12"
  if (value.includes('|')) {
    const [family, size] = value.split('|');
    return {
      fontFamily: family.trim() || 'Calibri',
      fontSizePt: parseFloatSafe(size, 12),
    };
  }
  // Format 2: "Calibri, 12, Regular"
  const parts = value.split(',').map((s) => s.trim());
  return {
    fontFamily: parts[0] || 'Calibri',
    fontSizePt: parseFloatSafe(parts[1], 12),
  };
}

function parseHeaderFooter(
  node: Record<string, unknown> | undefined,
  defaults: HeaderFooterConfig
): HeaderFooterConfig {
  const props = extractProperties(node);
  return {
    visible: parseBool(props.Visible?.value, defaults.visible),
    startPage: parseIntSafe(props.StartPage?.value, defaults.startPage),
    field1: props.Field1?.value ?? defaults.field1,
    field2: props.Field2?.value ?? defaults.field2,
    field3: props.Field3?.value ?? defaults.field3,
  };
}

function parseTitleGroup(
  node: Record<string, unknown> | undefined,
  defaults: TitleGroupConfig
): TitleGroupConfig {
  const props = extractProperties(node);
  const f1 = props.Field1?.value;
  const f2 = props.Field2?.value;
  const f3 = props.Field3?.value;
  return {
    visible: parseBool(props.Visible?.value, defaults.visible),
    title: props.TitleText?.value ?? defaults.title,
    instructions: props.InstructionsText?.value ?? defaults.instructions,
    showNameLine: f1 !== undefined ? f1.trim().length > 0 : defaults.showNameLine,
    showClassLine: f2 !== undefined ? f2.trim().length > 0 : defaults.showClassLine,
    showDateLine: f3 !== undefined ? f3.trim().length > 0 : defaults.showDateLine,
    field1Label: f1 !== undefined && f1.trim().length > 0 ? f1 : undefined,
    field2Label: f2 !== undefined && f2.trim().length > 0 ? f2 : undefined,
    field3Label: f3 !== undefined && f3.trim().length > 0 ? f3 : undefined,
  };
}

function parsePageSettings(
  node: Record<string, unknown> | undefined,
  defaults: PageSettings
): PageSettings {
  const props = extractProperties(node);
  return {
    paperSizeKind: props.PaperSizeKind?.value || defaults.paperSizeKind,
    paperWidth: parseIntSafe(props.PaperWidth?.value, defaults.paperWidth),
    paperHeight: parseIntSafe(props.PaperHeight?.value, defaults.paperHeight),
    marginLeft: parseIntSafe(props.MarginLeft?.value, defaults.marginLeft),
    marginRight: parseIntSafe(props.MarginRight?.value, defaults.marginRight),
    marginTop: parseIntSafe(props.MarginTop?.value, defaults.marginTop),
    marginBottom: parseIntSafe(props.MarginBottom?.value, defaults.marginBottom),
    landscape: parseBool(props.Landscape?.value, defaults.landscape),
  };
}

function parseMarksAlignment(val: string | undefined): DocumentOptions['marksAlignment'] {
  switch (val) {
    case '1':
      return 'Left';
    case '2':
      return 'Inline';
    default:
      return 'Right';
  }
}

function parseMarksFormat(val: string | undefined): DocumentOptions['marksFormat'] {
  switch (val) {
    case '1':
      return 'Brackets';
    case '2':
      return 'Parentheses';
    default:
      return 'Horizontal';
  }
}

function parseMcLettering(val: string | undefined): DocumentOptions['mcLettering'] {
  switch (val) {
    case '1':
      return 'LowerAlpha';
    case '2':
      return 'Numeric';
    default:
      return 'UpperAlpha';
  }
}

/**
 * Creates a clean, empty TestDocument with Schoolhouse Test 6 defaults.
 */
export function createEmptyTestDocument(): TestDocument {
  const defaultPageSettings: PageSettings = {
    paperSizeKind: 'Letter',
    paperWidth: 850,
    paperHeight: 1100,
    marginLeft: 100,
    marginRight: 100,
    marginTop: 100,
    marginBottom: 100,
    landscape: false,
  };

  const defaultDocHeader: HeaderFooterConfig = {
    visible: true,
    startPage: 2,
    field1: 'Test',
    field2: '',
    field3: '<D>',
  };

  const defaultDocFooter: HeaderFooterConfig = {
    visible: true,
    startPage: 1,
    field1: '',
    field2: '',
    field3: 'page <p>',
  };

  const defaultTitleGroup: TitleGroupConfig = {
    visible: true,
    title: 'Test',
    instructions:
      'Please use a pencil to complete the test. Print your name on the Name line above. Read the instructions for each section carefully.',
    showNameLine: true,
    showDateLine: true,
    showClassLine: true,
  };

  return {
    info: {
      application: 'Schoolhouse Test 6',
      versionMajor: 6,
      versionMinor: 1,
      versionBuild: 6,
      versionRevision: 0,
      fileType: 'Document',
    },
    testOptions: {
      isRightToLeft: false,
      currentTestVersion: 1,
      serialNumber: '0',
    },
    documentOptions: {
      columns: 1,
      columnLineVisible: true,
      showMarks: true,
      marksAlignment: 'Right',
      marksFormat: 'Horizontal',
      answerLinesVisible: true,
      keyTextColor: '#ff0000',
      mcColumns: 1,
      mcLettering: 'UpperAlpha',
      mcAnswerCirclesVisible: true,
      fontFamily: 'Calibri',
      fontSizePt: 12,
      pageSettings: { ...defaultPageSettings },
      header: { ...defaultDocHeader },
      footer: { ...defaultDocFooter },
      titleGroup: { ...defaultTitleGroup },
    },
    answerSheetOptions: {
      columns: 2,
      showMarks: true,
      showBubbles: true,
      header: {
        visible: true,
        startPage: 2,
        field1: 'Answer Sheet',
        field2: '',
        field3: '<D>',
      },
      footer: { ...defaultDocFooter },
      titleGroup: { ...defaultTitleGroup },
    },
    solutionOptions: {
      hiddenTextColor: '#1e90ff',
      hiddenTextLeader: '*',
      hideShortAnswer: false,
      hideLongAnswer: false,
      hideMultiPartAnswer: false,
      showNotes: false,
      notesLeader: 'Notes:',
    },
    items: [],
  };
}

interface OrderedNode {
  [tagName: string]: OrderedNode[] | Record<string, string> | string | undefined;
  ':@'?: Record<string, string>;
}

function extractOrderedProperties(children: OrderedNode[]): RawPropertyMap {
  const map: RawPropertyMap = {};
  for (const child of children) {
    if ('Property' in child && child[':@']) {
      const attrs = child[':@'];
      const name = attrs['@_Name'];
      if (name !== undefined) {
        map[name] = {
          type: attrs['@_Type'] ?? 'String',
          value: decodeXmlEntities(attrs['@_Value'] ?? ''),
        };
      }
    }
  }
  return map;
}

function parseChoiceItemsOrdered(itemChildren: OrderedNode[], itemId: string): ChoiceItem[] {
  const choices: ChoiceItem[] = [];
  for (const child of itemChildren) {
    if ('Choices' in child && Array.isArray(child.Choices)) {
      let choiceIdx = 0;
      for (const cNode of child.Choices) {
        if ('ChoiceItem' in cNode && Array.isArray(cNode.ChoiceItem)) {
          const props = extractOrderedProperties(cNode.ChoiceItem);
          const identity = props.Identity?.value;
          choices.push({
            id: identity && identity.length > 0 ? identity : `${itemId}-choice-${choiceIdx}`,
            text: props.TextString?.value ?? '',
            rtf: props.TextRtf?.value ?? undefined,
            isCorrect: parseBool(props.SelectedKey?.value, false),
            locked: parseBool(props.Locked?.value, false),
            active: parseIntSafe(props.Active?.value, 0),
            rawProperties: props,
          });
          choiceIdx++;
        }
      }
    }
  }
  return choices;
}

interface RawXmlElement {
  tagName: string;
  rawXml: string;
}

function skipXmlQuotedString(xml: string, pos: number): number {
  const quote = xml[pos];
  pos++;
  while (pos < xml.length && xml[pos] !== quote) {
    pos++;
  }
  return pos < xml.length ? pos + 1 : pos;
}

function findTagEnd(xml: string, start: number): number {
  let pos = start;
  while (pos < xml.length) {
    const ch = xml[pos];
    if (ch === '"' || ch === "'") {
      pos = skipXmlQuotedString(xml, pos);
    } else if (ch === '>') {
      return pos + 1;
    } else {
      pos++;
    }
  }
  return xml.length;
}

function extractDirectXmlElements(innerXml: string): RawXmlElement[] {
  const elements: RawXmlElement[] = [];
  let pos = 0;
  const len = innerXml.length;

  while (pos < len) {
    const lt = innerXml.indexOf('<', pos);
    if (lt === -1) break;
    pos = lt;

    if (innerXml.startsWith('<!--', pos)) {
      const end = innerXml.indexOf('-->', pos + 4);
      pos = end === -1 ? len : end + 3;
      continue;
    }

    if (innerXml.startsWith('<?', pos)) {
      const end = innerXml.indexOf('?>', pos + 2);
      pos = end === -1 ? len : end + 2;
      continue;
    }

    if (innerXml.startsWith('<![CDATA[', pos)) {
      const end = innerXml.indexOf(']]>', pos + 9);
      pos = end === -1 ? len : end + 3;
      continue;
    }

    if (innerXml[pos + 1] === '/') {
      const end = innerXml.indexOf('>', pos + 2);
      pos = end === -1 ? len : end + 1;
      continue;
    }

    const tagMatch = innerXml.slice(pos + 1).match(/^([A-Za-z_][\w:.-]*)/);
    if (!tagMatch) {
      pos++;
      continue;
    }

    const tagName = tagMatch[1];
    const start = pos;
    const openEnd = findTagEnd(innerXml, pos + 1 + tagName.length);

    if (openEnd >= 2 && innerXml[openEnd - 2] === '/') {
      elements.push({
        tagName,
        rawXml: innerXml.slice(start, openEnd),
      });
      pos = openEnd;
      continue;
    }

    let depth = 1;
    let cur = openEnd;
    while (cur < len && depth > 0) {
      const nextLt = innerXml.indexOf('<', cur);
      if (nextLt === -1) {
        cur = len;
        break;
      }
      cur = nextLt;

      if (innerXml.startsWith('<!--', cur)) {
        const end = innerXml.indexOf('-->', cur + 4);
        cur = end === -1 ? len : end + 3;
      } else if (innerXml.startsWith('<![CDATA[', cur)) {
        const end = innerXml.indexOf(']]>', cur + 9);
        cur = end === -1 ? len : end + 3;
      } else if (innerXml.startsWith('<?', cur)) {
        const end = innerXml.indexOf('?>', cur + 2);
        cur = end === -1 ? len : end + 2;
      } else if (innerXml[cur + 1] === '/') {
        const end = findTagEnd(innerXml, cur + 2);
        depth--;
        cur = end;
      } else {
        const innerTagMatch = innerXml.slice(cur + 1).match(/^([A-Za-z_][\w:.-]*)/);
        if (!innerTagMatch) {
          cur++;
        } else {
          const end = findTagEnd(innerXml, cur + 1 + innerTagMatch[1].length);
          const isSelfClosing = end >= 2 && innerXml[end - 2] === '/';
          if (!isSelfClosing) {
            depth++;
          }
          cur = end;
        }
      }
    }

    elements.push({
      tagName,
      rawXml: innerXml.slice(start, cur),
    });
    pos = cur;
  }

  return elements;
}

function parseTestDataOrdered(xml: string): {
  items: QuestionItem[];
  preservedUnknownNodes: Array<{ index: number; tagName: string; rawXml: string }>;
} {
  const match = xml.match(/<TestData\b[^>]*>([\s\S]*?)<\/TestData>/);
  if (!match) return { items: [], preservedUnknownNodes: [] };

  const orderedParser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
  });

  const rawElements = extractDirectXmlElements(match[1]);
  const items: QuestionItem[] = [];
  const preservedUnknownNodes: Array<{ index: number; tagName: string; rawXml: string }> = [];

  for (const el of rawElements) {
    if (el.tagName === 'ShortAnswer') {
      const parsed = orderedParser.parse(el.rawXml) as OrderedNode[];
      const child = parsed.find((n) => 'ShortAnswer' in n);
      if (!child || !Array.isArray(child.ShortAnswer)) continue;
      const props = extractOrderedProperties(child.ShortAnswer);
      const id = props.ItemGuid?.value || `sa-${items.length + 1}`;
      const sa: ShortAnswerItem = {
        id,
        type: 'ShortAnswer',
        stem: props.TextString1?.value ?? '',
        stemRtf: props.TextRtf1?.value ?? undefined,
        answer: props.TextString2?.value ?? '',
        answerRtf: props.TextRtf2?.value ?? undefined,
        autoLines: parseBool(props.AutoLines?.value, true),
        extraLines: parseIntSafe(props.ExtraLines?.value, 0),
        marks: parseFloatSafe(props.MarksValue?.value, 1),
        isActive: parseBool(props.IsActive?.value, true),
        isSample: parseBool(props.IsSample?.value, false),
        keepTogether: parseBool(props.KeepTogether?.value, true),
        notes: props.Notes?.value ?? '',
        level: props.Level?.value ?? '------',
        category: props.Category?.value ?? '------',
        group: props.Group?.value ?? '------',
        originalIndex: parseIntSafe(props.OriginalIndex?.value, 0),
        rawProperties: props,
      };
      items.push(sa);
    } else if (el.tagName === 'MultipleChoice') {
      const parsed = orderedParser.parse(el.rawXml) as OrderedNode[];
      const child = parsed.find((n) => 'MultipleChoice' in n);
      if (!child || !Array.isArray(child.MultipleChoice)) continue;
      const props = extractOrderedProperties(child.MultipleChoice);
      const id = props.ItemGuid?.value || `mc-${items.length + 1}`;
      const choices = parseChoiceItemsOrdered(child.MultipleChoice, id);
      const mc: MultipleChoiceItem = {
        id,
        type: 'MultipleChoice',
        stem: props.TextString1?.value ?? '',
        stemRtf: props.TextRtf1?.value ?? undefined,
        choices,
        numberOfChoicesColumns: parseIntSafe(props.NumberOfChoicesColumns?.value, 1),
        randomActivation: parseBool(props.RandomActivation?.value, false),
        randomActivationLimit: parseIntSafe(props.RandomActivationLimit?.value, 4),
        marks: parseFloatSafe(props.MarksValue?.value, 1),
        isActive: parseBool(props.IsActive?.value, true),
        isSample: parseBool(props.IsSample?.value, false),
        keepTogether: parseBool(props.KeepTogether?.value, true),
        notes: props.Notes?.value ?? '',
        level: props.Level?.value ?? '------',
        category: props.Category?.value ?? '------',
        group: props.Group?.value ?? '------',
        originalIndex: parseIntSafe(props.OriginalIndex?.value, 0),
        rawProperties: props,
      };
      items.push(mc);
    } else {
      preservedUnknownNodes.push({
        index: items.length,
        tagName: el.tagName,
        rawXml: el.rawXml,
      });
    }
  }

  return { items, preservedUnknownNodes };
}

/**
 * Parses a Schoolhouse Test (.tst) XML string into a structured TestDocument.
 * Preserves `rawXmlSource` for lossless two-way serialization.
 */
export function parseTstXml(xml: string): TestDocument {
  const cleanXml = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    isArray: (tagName) =>
      tagName === 'Property' ||
      tagName === 'ShortAnswer' ||
      tagName === 'MultipleChoice' ||
      tagName === 'ChoiceItem',
  });

  const root = parser.parse(cleanXml) as { Test?: Record<string, unknown> };
  const test = root?.Test;
  if (!test) {
    throw new Error('Invalid .tst XML: missing <Test> root element.');
  }

  const defaults = createEmptyTestDocument();

  // <Info>
  const infoNode = test.Info as Record<string, string> | undefined;
  const info: TestInfo = {
    application: infoNode?.Application ?? defaults.info.application,
    versionMajor: parseIntSafe(infoNode?.VersionMajor, defaults.info.versionMajor),
    versionMinor: parseIntSafe(infoNode?.VersionMinor, defaults.info.versionMinor),
    versionBuild: parseIntSafe(infoNode?.VersionBuild, defaults.info.versionBuild),
    versionRevision: parseIntSafe(infoNode?.VersionRevision, defaults.info.versionRevision),
    fileType: infoNode?.FileType ?? defaults.info.fileType,
  };

  // <TestOptions>
  const testOptsNode = test.TestOptions as Record<string, unknown> | undefined;
  const testOptsProps = extractProperties(testOptsNode);
  const testOptions: TestOptions = {
    isRightToLeft: parseBool(testOptsProps.IsRightToLeft?.value, defaults.testOptions.isRightToLeft),
    currentTestVersion: parseIntSafe(
      testOptsProps.CurrentTestVersion?.value,
      defaults.testOptions.currentTestVersion
    ),
    serialNumber: testOptsProps.SerialNumber?.value ?? defaults.testOptions.serialNumber,
  };

  // <DocumentOptions>
  const docOptsNode = test.DocumentOptions as Record<string, unknown> | undefined;
  const layoutProps = extractProperties(docOptsNode?.Layout as Record<string, unknown> | undefined);
  const qItemsProps = extractProperties(docOptsNode?.QuestionItems as Record<string, unknown> | undefined);
  const defaultFontsNode = testOptsNode?.DefaultFonts as Record<string, unknown> | undefined;
  const questionsFontProps = extractProperties(
    defaultFontsNode?.Questions as Record<string, unknown> | undefined
  );
  const fontSpec = parseFontSpec(
    questionsFontProps.Font?.value ?? layoutProps.EditQuestionNumberingFont?.value
  );

  const documentOptions: DocumentOptions = {
    columns: parseIntSafe(layoutProps.Columns?.value, 0) + 1,
    columnLineVisible: parseBool(
      layoutProps.ColumnLineVisible?.value,
      defaults.documentOptions.columnLineVisible
    ),
    showMarks: parseBool(layoutProps.MarksVisible?.value, defaults.documentOptions.showMarks),
    marksAlignment: parseMarksAlignment(layoutProps.MarksAlignment?.value),
    marksFormat: parseMarksFormat(layoutProps.MarksFormat?.value),
    answerLinesVisible: parseBool(
      layoutProps.AnswerLinesVisible?.value,
      defaults.documentOptions.answerLinesVisible
    ),
    keyTextColor: argbIntToHex(layoutProps.KeyTextColor?.value, defaults.documentOptions.keyTextColor),
    mcColumns: parseIntSafe(qItemsProps.MCColumns?.value, 0) + 1,
    mcLettering: parseMcLettering(qItemsProps.MCLettering?.value),
    mcAnswerCirclesVisible: parseBool(
      qItemsProps.MCAnswerCirclesVisible?.value,
      defaults.documentOptions.mcAnswerCirclesVisible
    ),
    fontFamily: fontSpec.fontFamily,
    fontSizePt: fontSpec.fontSizePt,
    pageSettings: parsePageSettings(
      docOptsNode?.PageSettings as Record<string, unknown> | undefined,
      defaults.documentOptions.pageSettings
    ),
    header: parseHeaderFooter(
      docOptsNode?.DocumentHeader as Record<string, unknown> | undefined,
      defaults.documentOptions.header
    ),
    footer: parseHeaderFooter(
      docOptsNode?.DocumentFooter as Record<string, unknown> | undefined,
      defaults.documentOptions.footer
    ),
    titleGroup: parseTitleGroup(
      docOptsNode?.DocumentTitleGroup as Record<string, unknown> | undefined,
      defaults.documentOptions.titleGroup
    ),
  };

  // <AnswerSheetOptions>
  const ansOptsNode = test.AnswerSheetOptions as Record<string, unknown> | undefined;
  const ansLayoutProps = extractProperties(ansOptsNode?.Layout as Record<string, unknown> | undefined);
  const answerSheetOptions: AnswerSheetOptions = {
    columns: parseIntSafe(ansLayoutProps.Columns?.value, 1) + 1,
    showMarks: parseBool(ansLayoutProps.MarksVisible?.value, defaults.answerSheetOptions.showMarks),
    showBubbles: parseBool(
      ansLayoutProps.LabelsInBubbles?.value,
      defaults.answerSheetOptions.showBubbles
    ),
    header: parseHeaderFooter(
      ansOptsNode?.AnswerSheetHeader as Record<string, unknown> | undefined,
      defaults.answerSheetOptions.header
    ),
    footer: parseHeaderFooter(
      ansOptsNode?.AnswerSheetFooter as Record<string, unknown> | undefined,
      defaults.answerSheetOptions.footer
    ),
    titleGroup: parseTitleGroup(
      ansOptsNode?.AnswerSheetTitleGroup as Record<string, unknown> | undefined,
      defaults.answerSheetOptions.titleGroup
    ),
  };

  // <SolutionOptions>
  const solOptsProps = extractProperties(test.SolutionOptions as Record<string, unknown> | undefined);
  const solutionOptions: SolutionOptions = {
    hiddenTextColor: argbIntToHex(
      solOptsProps.HiddenTextColor?.value,
      defaults.solutionOptions.hiddenTextColor
    ),
    hiddenTextLeader: solOptsProps.HiddenTextLeader?.value ?? defaults.solutionOptions.hiddenTextLeader,
    hideShortAnswer: parseBool(
      solOptsProps.HideShortAnswer?.value,
      defaults.solutionOptions.hideShortAnswer
    ),
    hideLongAnswer: parseBool(
      solOptsProps.HideLongAnswer?.value,
      defaults.solutionOptions.hideLongAnswer
    ),
    hideMultiPartAnswer: parseBool(
      solOptsProps.HideMultiPartAnswer?.value,
      defaults.solutionOptions.hideMultiPartAnswer
    ),
    showNotes: parseBool(solOptsProps.ShowNotes?.value, defaults.solutionOptions.showNotes),
    notesLeader: solOptsProps.NotesLeader?.value ?? defaults.solutionOptions.notesLeader,
  };

  // <TestData> (order-preserving, capturing any unsupported elements)
  const { items, preservedUnknownNodes } = parseTestDataOrdered(cleanXml);

  return {
    info,
    testOptions,
    documentOptions,
    answerSheetOptions,
    solutionOptions,
    items,
    rawXmlSource: xml,
    ...(preservedUnknownNodes.length > 0 ? { preservedUnknownNodes } : {}),
  };
}
