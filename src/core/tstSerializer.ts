import { plainTextToRtf, type PlainTextToRtfOptions } from './rtf';
import { hexToArgbInt } from './tstParser';
import type {
  ChoiceItem,
  DocumentOptions,
  MultipleChoiceItem,
  QuestionItem,
  ShortAnswerItem,
  TestDocument,
} from './types';

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#xD;')
    .replace(/\n/g, '&#xA;');
}

function escapeXmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function boolStr(val: boolean): string {
  return val ? 'True' : 'False';
}

function propLine(indent: string, name: string, type: string, value: string): string {
  return `${indent}<Property Name="${escapeXmlAttr(name)}" Type="${escapeXmlAttr(type)}" Value="${escapeXmlAttr(value)}" />`;
}

function generateGuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function marksAlignmentToInt(val: DocumentOptions['marksAlignment']): string {
  switch (val) {
    case 'Left':
      return '1';
    case 'Inline':
      return '2';
    default:
      return '0';
  }
}

function marksFormatToInt(val: DocumentOptions['marksFormat']): string {
  switch (val) {
    case 'Brackets':
      return '1';
    case 'Parentheses':
      return '2';
    default:
      return '0';
  }
}

function mcLetteringToInt(val: DocumentOptions['mcLettering']): string {
  switch (val) {
    case 'LowerAlpha':
      return '1';
    case 'Numeric':
      return '2';
    default:
      return '0';
  }
}

function resolveTitleFieldLabel(
  visible: boolean,
  customLabel: string | undefined,
  fallback: string
): string {
  if (!visible) return '';
  return customLabel && customLabel.trim().length > 0 ? customLabel : fallback;
}

/**
 * Updates a single `<Property Name="..." ... Value="..." />` inside an XML section string.
 */
function replacePropertyValue(sectionXml: string, propName: string, newValue: string): string {
  const escapedName = propName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    `(<Property\\s+Name="${escapedName}"\\s+Type="[^"]*"\\s+Value=")[^"]*("\\s*\\/>)`
  );
  return sectionXml.replace(
    regex,
    (_, prefix: string, suffix: string) => `${prefix}${escapeXmlAttr(newValue)}${suffix}`
  );
}

/**
 * Updates a named sub-section inside an XML block using a transform function.
 */
function updateSubSection(
  xml: string,
  tagName: string,
  updater: (section: string) => string
): string {
  const regex = new RegExp(`(<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>)`);
  if (!regex.test(xml)) return xml;
  return xml.replace(regex, (match) => updater(match));
}

interface DerivedFields {
  index: number;
  itemIndex: number;
  questionNumber: string;
  myTypeCount: number;
  myTypeCountOfTotal: string;
  myTypeAndCount: string;
  myItemCountOfTotal: string;
  myQuestionCountOfTotal: string;
  itemGuid: string;
}

function buildChoiceItemXml(choice: ChoiceItem, rtfOptions: PlainTextToRtfOptions): string {
  const raw = choice.rawProperties ?? {};
  const orderedKeys = [
    'Index',
    'Identity',
    'Key',
    'TextString',
    'TextRtf',
    'TextRtl',
    'Image',
    'SelectedKey',
    'Active',
    'Locked',
  ];

  const merged: Record<string, { type: string; value: string }> = {
    Index: { type: 'Int32', value: raw.Index?.value ?? '0' },
    Identity: { type: 'String', value: raw.Identity?.value ?? '' },
    Key: { type: 'String', value: raw.Key?.value ?? '' },
    TextString: { type: 'String', value: choice.text },
    TextRtf: { type: 'String', value: choice.text ? plainTextToRtf(choice.text, rtfOptions) : '' },
    TextRtl: { type: 'Boolean', value: raw.TextRtl?.value ?? 'False' },
    Image: { type: 'Image', value: raw.Image?.value ?? '' },
    SelectedKey: { type: 'Boolean', value: boolStr(choice.isCorrect) },
    Active: { type: 'Int32', value: String(choice.active) },
    Locked: { type: 'Boolean', value: boolStr(choice.locked) },
  };

  const lines: string[] = ['        <ChoiceItem>'];
  const emitted = new Set<string>();
  for (const key of orderedKeys) {
    const entry = merged[key];
    lines.push(propLine('          ', key, entry.type, entry.value));
    emitted.add(key);
  }
  for (const [key, entry] of Object.entries(raw)) {
    if (!emitted.has(key)) {
      lines.push(propLine('          ', key, entry.type, entry.value));
    }
  }
  lines.push('        </ChoiceItem>');
  return lines.join('\r\n');
}

function buildShortAnswerXml(
  item: ShortAnswerItem,
  derived: DerivedFields,
  rtfOptions: PlainTextToRtfOptions
): string {
  const raw = item.rawProperties ?? {};
  const defaultFontVal = `${rtfOptions.fontFamily || 'Calibri'}|${rtfOptions.fontSizePt ?? 12}`;
  const defaults: Array<[string, string, string]> = [
    ['AutoLines', 'Boolean', boolStr(item.autoLines)],
    ['ExtraLines', 'Int32', String(item.extraLines)],
    ['AnswerPictureImage', 'Image', raw.AnswerPictureImage?.value ?? ''],
    ['AnswerPictureAlignment', 'String', raw.AnswerPictureAlignment?.value ?? 'Top Left'],
    ['IsQuestion', 'Boolean', 'True'],
    ['IsSample', 'Boolean', boolStr(item.isSample)],
    ['UseLocalSettings', 'Boolean', raw.UseLocalSettings?.value ?? 'False'],
    ['IsNumberingRestart', 'Boolean', raw.IsNumberingRestart?.value ?? 'False'],
    ['NumberingRestartNumber', 'Int32', raw.NumberingRestartNumber?.value ?? '1'],
    ['NumberingLevel', 'Int32', raw.NumberingLevel?.value ?? '1'],
    ['MyInternalName', 'String', 'Short Answer'],
    ['MyTypeCount', 'Int32', String(derived.myTypeCount)],
    ['MyTypeCountOfTotal', 'String', derived.myTypeCountOfTotal],
    ['MyTypeAndCount', 'String', derived.myTypeAndCount],
    ['MyItemCountOfTotal', 'String', derived.myItemCountOfTotal],
    ['MyQuestionCountOfTotal', 'String', derived.myQuestionCountOfTotal],
    ['IsActive', 'Boolean', boolStr(item.isActive)],
    ['IsFiltered', 'Boolean', raw.IsFiltered?.value ?? 'True'],
    ['FilterShow', 'Boolean', raw.FilterShow?.value ?? 'False'],
    ['Index', 'Int32', String(derived.index)],
    ['ItemIndex', 'Int32', String(derived.itemIndex)],
    ['OriginalIndex', 'Int32', String(item.originalIndex)],
    ['Key', 'String', raw.Key?.value ?? ''],
    ['HasText', 'Boolean', boolStr(item.stem.length > 0)],
    ['HasPicture', 'String', raw.HasPicture?.value ?? 'No'],
    ['MarksValue', 'Decimal', String(item.marks)],
    ['QuestionNumber', 'String', derived.questionNumber],
    ['TextFont', 'Font', raw.TextFont?.value ?? defaultFontVal],
    ['TextColor', 'Color', raw.TextColor?.value ?? '-16777216'],
    ['ElementFont', 'Font', raw.ElementFont?.value ?? defaultFontVal],
    ['ElementColor', 'Color', raw.ElementColor?.value ?? '-16777216'],
    ['TextString1', 'String', item.stem],
    ['TextRtf1', 'String', item.stem ? plainTextToRtf(item.stem, rtfOptions) : ''],
    ['TextString2', 'String', item.answer],
    ['TextRtf2', 'String', item.answer ? plainTextToRtf(item.answer, rtfOptions) : ''],
    ['KeepTogether', 'Boolean', boolStr(item.keepTogether)],
    ['HasKeepTogether', 'Boolean', raw.HasKeepTogether?.value ?? 'True'],
    ['PictureAlignment', 'String', raw.PictureAlignment?.value ?? 'Top Left'],
    ['ReplacementLineLength', 'String', raw.ReplacementLineLength?.value ?? 'Standard'],
    ['NumberingStyle', 'Int32', raw.NumberingStyle?.value ?? '0'],
    ['NumberingBulletStyle', 'Int32', raw.NumberingBulletStyle?.value ?? '0'],
    ['NumberingBulletType', 'Int32', raw.NumberingBulletType?.value ?? '0'],
    ['PictureAlign', 'Int32', raw.PictureAlign?.value ?? '0'],
    ['Status', 'String', raw.Status?.value ?? 'Complete'],
    ['Level', 'String', item.level || '------'],
    ['Category', 'String', item.category || '------'],
    ['Group', 'String', item.group || '------'],
    ['Objective', 'String', raw.Objective?.value ?? '------'],
    ['Standard', 'String', raw.Standard?.value ?? '------'],
    ['Tag', 'String', raw.Tag?.value ?? '------'],
    ['Tag2', 'String', raw.Tag2?.value ?? '------'],
    ['Tag3', 'String', raw.Tag3?.value ?? '------'],
    ['Notes', 'String', item.notes],
    ['NumberOfActiveItems', 'Int32', raw.NumberOfActiveItems?.value ?? '4'],
    ['PictureImage', 'Image', raw.PictureImage?.value ?? ''],
    ['ItemGuid', 'String', derived.itemGuid],
    ['IsGroupingItem', 'Boolean', raw.IsGroupingItem?.value ?? 'False'],
    ['BeginSubnumbering', 'Boolean', raw.BeginSubnumbering?.value ?? 'False'],
    ['UseSubNumberingIntroduction', 'Boolean', raw.UseSubNumberingIntroduction?.value ?? 'False'],
    ['IsSubNumbering', 'Boolean', raw.IsSubNumbering?.value ?? 'False'],
    ['SubNumberingIndent', 'Int32', raw.SubNumberingIndent?.value ?? '2'],
    ['FileIndex', 'String', raw.FileIndex?.value ?? ''],
    ['FileName', 'String', raw.FileName?.value ?? ''],
    ['ImportedItemIndex', 'String', raw.ImportedItemIndex?.value ?? ''],
    ['QueuedItemGuid', 'String', raw.QueuedItemGuid?.value ?? ''],
  ];

  const lines: string[] = ['    <ShortAnswer>'];
  const emitted = new Set<string>();
  for (const [name, type, value] of defaults) {
    lines.push(propLine('      ', name, type, value));
    emitted.add(name);
  }
  for (const [name, entry] of Object.entries(raw)) {
    if (!emitted.has(name)) {
      lines.push(propLine('      ', name, entry.type, entry.value));
    }
  }
  lines.push('    </ShortAnswer>');
  return lines.join('\r\n');
}

function buildMultipleChoiceXml(
  item: MultipleChoiceItem,
  derived: DerivedFields,
  rtfOptions: PlainTextToRtfOptions
): string {
  const raw = item.rawProperties ?? {};
  const defaultFontVal = `${rtfOptions.fontFamily || 'Calibri'}|${rtfOptions.fontSizePt ?? 12}`;
  const safeRandomLimit = Math.max(2, item.randomActivationLimit || item.choices.length || 4);
  const safeColumns = Math.max(1, item.numberOfChoicesColumns || 1);
  const defaults: Array<[string, string, string]> = [
    ['RandomActivation', 'Boolean', boolStr(item.randomActivation)],
    ['RandomActivationLimit', 'Int32', String(safeRandomLimit)],
    ['NumberOfChoicesColumns', 'Int32', String(safeColumns)],
    ['IsQuestion', 'Boolean', 'True'],
    ['IsSample', 'Boolean', boolStr(item.isSample)],
    ['UseLocalSettings', 'Boolean', raw.UseLocalSettings?.value ?? 'False'],
    ['IsNumberingRestart', 'Boolean', raw.IsNumberingRestart?.value ?? 'False'],
    ['NumberingRestartNumber', 'Int32', raw.NumberingRestartNumber?.value ?? '1'],
    ['NumberingLevel', 'Int32', raw.NumberingLevel?.value ?? '1'],
    ['MyInternalName', 'String', 'Multiple Choice'],
    ['MyTypeCount', 'Int32', String(derived.myTypeCount)],
    ['MyTypeCountOfTotal', 'String', derived.myTypeCountOfTotal],
    ['MyTypeAndCount', 'String', derived.myTypeAndCount],
    ['MyItemCountOfTotal', 'String', derived.myItemCountOfTotal],
    ['MyQuestionCountOfTotal', 'String', derived.myQuestionCountOfTotal],
    ['IsActive', 'Boolean', boolStr(item.isActive)],
    ['IsFiltered', 'Boolean', raw.IsFiltered?.value ?? 'True'],
    ['FilterShow', 'Boolean', raw.FilterShow?.value ?? 'False'],
    ['Index', 'Int32', String(derived.index)],
    ['ItemIndex', 'Int32', String(derived.itemIndex)],
    ['OriginalIndex', 'Int32', String(item.originalIndex)],
    ['Key', 'String', raw.Key?.value ?? ''],
    ['HasText', 'Boolean', boolStr(item.stem.length > 0)],
    ['HasPicture', 'String', raw.HasPicture?.value ?? 'No'],
    ['MarksValue', 'Decimal', String(item.marks)],
    ['QuestionNumber', 'String', derived.questionNumber],
    ['TextFont', 'Font', raw.TextFont?.value ?? defaultFontVal],
    ['TextColor', 'Color', raw.TextColor?.value ?? '-16777216'],
    ['ElementFont', 'Font', raw.ElementFont?.value ?? defaultFontVal],
    ['ElementColor', 'Color', raw.ElementColor?.value ?? '-16777216'],
    ['TextString1', 'String', item.stem],
    ['TextRtf1', 'String', item.stem ? plainTextToRtf(item.stem, rtfOptions) : ''],
    ['TextString2', 'String', raw.TextString2?.value ?? ''],
    ['TextRtf2', 'String', raw.TextRtf2?.value ?? ''],
    ['KeepTogether', 'Boolean', boolStr(item.keepTogether)],
    ['HasKeepTogether', 'Boolean', raw.HasKeepTogether?.value ?? 'True'],
    ['PictureAlignment', 'String', raw.PictureAlignment?.value ?? 'Top Left'],
    ['ReplacementLineLength', 'String', raw.ReplacementLineLength?.value ?? 'Standard'],
    ['NumberingStyle', 'Int32', raw.NumberingStyle?.value ?? '0'],
    ['NumberingBulletStyle', 'Int32', raw.NumberingBulletStyle?.value ?? '0'],
    ['NumberingBulletType', 'Int32', raw.NumberingBulletType?.value ?? '0'],
    ['PictureAlign', 'Int32', raw.PictureAlign?.value ?? '0'],
    ['Status', 'String', raw.Status?.value ?? 'Complete'],
    ['Level', 'String', item.level || '------'],
    ['Category', 'String', item.category || '------'],
    ['Group', 'String', item.group || '------'],
    ['Objective', 'String', raw.Objective?.value ?? '------'],
    ['Standard', 'String', raw.Standard?.value ?? '------'],
    ['Tag', 'String', raw.Tag?.value ?? '------'],
    ['Tag2', 'String', raw.Tag2?.value ?? '------'],
    ['Tag3', 'String', raw.Tag3?.value ?? '------'],
    ['Notes', 'String', item.notes],
    ['NumberOfActiveItems', 'Int32', String(item.choices.length)],
    ['PictureImage', 'Image', raw.PictureImage?.value ?? ''],
    ['ItemGuid', 'String', derived.itemGuid],
    ['IsGroupingItem', 'Boolean', raw.IsGroupingItem?.value ?? 'False'],
    ['BeginSubnumbering', 'Boolean', raw.BeginSubnumbering?.value ?? 'False'],
    ['UseSubNumberingIntroduction', 'Boolean', raw.UseSubNumberingIntroduction?.value ?? 'False'],
    ['IsSubNumbering', 'Boolean', raw.IsSubNumbering?.value ?? 'False'],
    ['SubNumberingIndent', 'Int32', raw.SubNumberingIndent?.value ?? '2'],
    ['FileIndex', 'String', raw.FileIndex?.value ?? ''],
    ['FileName', 'String', raw.FileName?.value ?? ''],
    ['ImportedItemIndex', 'String', raw.ImportedItemIndex?.value ?? ''],
    ['QueuedItemGuid', 'String', raw.QueuedItemGuid?.value ?? ''],
  ];

  const lines: string[] = ['    <MultipleChoice>'];
  const emitted = new Set<string>();
  for (const [name, type, value] of defaults) {
    lines.push(propLine('      ', name, type, value));
    emitted.add(name);
  }
  for (const [name, entry] of Object.entries(raw)) {
    if (!emitted.has(name)) {
      lines.push(propLine('      ', name, entry.type, entry.value));
    }
  }
  lines.push('      <Choices>');
  for (const choice of item.choices) {
    lines.push(buildChoiceItemXml(choice, rtfOptions));
  }
  lines.push('      </Choices>');
  lines.push('    </MultipleChoice>');
  return lines.join('\r\n');
}

function buildTestDataXml(
  items: QuestionItem[],
  rtfOptions: PlainTextToRtfOptions,
  preservedUnknownNodes?: Array<{ index: number; tagName: string; rawXml: string }>
): string {
  const totalItems = items.length;
  const typeTotals: Record<string, number> = {
    MultipleChoice: 0,
    ShortAnswer: 0,
  };
  for (const item of items) {
    typeTotals[item.type] = (typeTotals[item.type] ?? 0) + 1;
  }

  const typeCounts: Record<string, number> = {
    MultipleChoice: 0,
    ShortAnswer: 0,
  };

  const unknownBySlot = new Map<number, string[]>();
  if (preservedUnknownNodes && preservedUnknownNodes.length > 0) {
    for (const node of preservedUnknownNodes) {
      const slot = Math.max(0, Math.min(totalItems, node.index));
      const list = unknownBySlot.get(slot);
      const indentedXml = `    ${node.rawXml.trimStart()}`;
      if (list) {
        list.push(indentedXml);
      } else {
        unknownBySlot.set(slot, [indentedXml]);
      }
    }
  }

  const itemXmls: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const preUnknowns = unknownBySlot.get(i);
    if (preUnknowns) {
      itemXmls.push(...preUnknowns);
    }

    const item = items[i];
    typeCounts[item.type] = (typeCounts[item.type] ?? 0) + 1;
    const typeCount = typeCounts[item.type];
    const typeTotal = typeTotals[item.type];
    const internalName = item.type === 'MultipleChoice' ? 'Multiple Choice' : 'Short Answer';

    const derived: DerivedFields = {
      index: i,
      itemIndex: i + 1,
      questionNumber: String(i + 1),
      myTypeCount: typeCount,
      myTypeCountOfTotal: `${typeCount}/${typeTotal}`,
      myTypeAndCount: `${internalName}  ${typeCount}/${typeTotal}`,
      myItemCountOfTotal: `${i + 1}/${totalItems}`,
      myQuestionCountOfTotal: `${i + 1}/${totalItems}`,
      itemGuid: item.id || generateGuid(),
    };

    if (item.type === 'ShortAnswer') {
      itemXmls.push(buildShortAnswerXml(item, derived, rtfOptions));
    } else {
      itemXmls.push(buildMultipleChoiceXml(item, derived, rtfOptions));
    }
  }

  const trailingUnknowns = unknownBySlot.get(totalItems);
  if (trailingUnknowns) {
    itemXmls.push(...trailingUnknowns);
  }

  if (itemXmls.length === 0) {
    return '  <TestData />';
  }

  return `  <TestData>\r\n${itemXmls.join('\r\n')}\r\n  </TestData>`;
}

function buildInfoXml(doc: TestDocument): string {
  const { info } = doc;
  return [
    '  <Info>',
    `    <Application>${escapeXmlText(info.application)}</Application>`,
    `    <VersionMajor>${info.versionMajor}</VersionMajor>`,
    `    <VersionMinor>${info.versionMinor}</VersionMinor>`,
    `    <VersionBuild>${info.versionBuild}</VersionBuild>`,
    `    <VersionRevision>${info.versionRevision}</VersionRevision>`,
    `    <FileType>${escapeXmlText(info.fileType)}</FileType>`,
    '    <DocumentInfo />',
    '  </Info>',
  ].join('\r\n');
}

function updateRawXmlWithDoc(rawXml: string, doc: TestDocument): string {
  let xml = rawXml.charCodeAt(0) === 0xfeff ? rawXml.slice(1) : rawXml;
  const rtfOptions: PlainTextToRtfOptions = {
    fontFamily: doc.documentOptions.fontFamily,
    fontSizePt: doc.documentOptions.fontSizePt,
  };
  const fontPipeVal = `${doc.documentOptions.fontFamily}|${doc.documentOptions.fontSizePt}`;
  const fontCommaVal = `${doc.documentOptions.fontFamily}, ${doc.documentOptions.fontSizePt}, Regular`;

  // Update <Info>
  xml = updateSubSection(xml, 'Info', () => buildInfoXml(doc).trimStart());

  // Update <TestOptions>
  xml = updateSubSection(xml, 'TestOptions', (section) => {
    let s = section;
    s = replacePropertyValue(s, 'IsRightToLeft', boolStr(doc.testOptions.isRightToLeft));
    s = replacePropertyValue(s, 'CurrentTestVersion', String(doc.testOptions.currentTestVersion));
    s = replacePropertyValue(s, 'SerialNumber', doc.testOptions.serialNumber);
    s = updateSubSection(s, 'DefaultFonts', (df) =>
      updateSubSection(df, 'Questions', (q) => replacePropertyValue(q, 'Font', fontPipeVal))
    );
    return s;
  });

  // Update <DocumentOptions>
  xml = updateSubSection(xml, 'DocumentOptions', (section) => {
    let s = section;
    const d = doc.documentOptions;

    s = updateSubSection(s, 'Layout', (layout) => {
      let l = layout;
      l = replacePropertyValue(l, 'Columns', String(Math.max(0, d.columns - 1)));
      l = replacePropertyValue(l, 'ColumnLineVisible', boolStr(d.columnLineVisible));
      l = replacePropertyValue(l, 'MarksVisible', boolStr(d.showMarks));
      l = replacePropertyValue(l, 'MarksAlignment', marksAlignmentToInt(d.marksAlignment));
      l = replacePropertyValue(l, 'MarksFormat', marksFormatToInt(d.marksFormat));
      l = replacePropertyValue(l, 'AnswerLinesVisible', boolStr(d.answerLinesVisible));
      l = replacePropertyValue(l, 'KeyTextColor', String(hexToArgbInt(d.keyTextColor, -65536)));
      l = replacePropertyValue(l, 'EditQuestionNumberingFont', fontCommaVal);
      return l;
    });

    s = updateSubSection(s, 'QuestionItems', (qi) => {
      let q = qi;
      q = replacePropertyValue(q, 'MCColumns', String(Math.max(0, d.mcColumns - 1)));
      q = replacePropertyValue(q, 'MCLettering', mcLetteringToInt(d.mcLettering));
      q = replacePropertyValue(q, 'MCAnswerCirclesVisible', boolStr(d.mcAnswerCirclesVisible));
      return q;
    });

    s = updateSubSection(s, 'PageSettings', (ps) => {
      let p = ps;
      p = replacePropertyValue(p, 'PaperSizeKind', d.pageSettings.paperSizeKind);
      p = replacePropertyValue(p, 'PaperWidth', String(d.pageSettings.paperWidth));
      p = replacePropertyValue(p, 'PaperHeight', String(d.pageSettings.paperHeight));
      p = replacePropertyValue(p, 'MarginLeft', String(d.pageSettings.marginLeft));
      p = replacePropertyValue(p, 'MarginRight', String(d.pageSettings.marginRight));
      p = replacePropertyValue(p, 'MarginTop', String(d.pageSettings.marginTop));
      p = replacePropertyValue(p, 'MarginBottom', String(d.pageSettings.marginBottom));
      p = replacePropertyValue(p, 'Landscape', boolStr(d.pageSettings.landscape));
      return p;
    });

    s = updateSubSection(s, 'DocumentHeader', (hdr) => {
      let h = hdr;
      h = replacePropertyValue(h, 'Visible', boolStr(d.header.visible));
      h = replacePropertyValue(h, 'StartPage', String(d.header.startPage));
      h = replacePropertyValue(h, 'Field1', d.header.field1);
      h = replacePropertyValue(h, 'Field2', d.header.field2);
      h = replacePropertyValue(h, 'Field3', d.header.field3);
      return h;
    });

    s = updateSubSection(s, 'DocumentFooter', (ftr) => {
      let f = ftr;
      f = replacePropertyValue(f, 'Visible', boolStr(d.footer.visible));
      f = replacePropertyValue(f, 'StartPage', String(d.footer.startPage));
      f = replacePropertyValue(f, 'Field1', d.footer.field1);
      f = replacePropertyValue(f, 'Field2', d.footer.field2);
      f = replacePropertyValue(f, 'Field3', d.footer.field3);
      return f;
    });

    s = updateSubSection(s, 'DocumentTitleGroup', (tg) => {
      let t = tg;
      t = replacePropertyValue(t, 'Visible', boolStr(d.titleGroup.visible));
      t = replacePropertyValue(t, 'TitleText', d.titleGroup.title);
      t = replacePropertyValue(t, 'InstructionsText', d.titleGroup.instructions);
      t = replacePropertyValue(
        t,
        'Field1',
        resolveTitleFieldLabel(d.titleGroup.showNameLine, d.titleGroup.field1Label, 'Name:')
      );
      t = replacePropertyValue(
        t,
        'Field2',
        resolveTitleFieldLabel(d.titleGroup.showClassLine, d.titleGroup.field2Label, 'Class:')
      );
      t = replacePropertyValue(
        t,
        'Field3',
        resolveTitleFieldLabel(d.titleGroup.showDateLine, d.titleGroup.field3Label, '<D>')
      );
      return t;
    });

    return s;
  });

  // Update <AnswerSheetOptions>
  xml = updateSubSection(xml, 'AnswerSheetOptions', (section) => {
    let s = section;
    const a = doc.answerSheetOptions;

    s = updateSubSection(s, 'Layout', (layout) => {
      let l = layout;
      l = replacePropertyValue(l, 'Columns', String(Math.max(0, a.columns - 1)));
      l = replacePropertyValue(l, 'MarksVisible', boolStr(a.showMarks));
      l = replacePropertyValue(l, 'LabelsInBubbles', boolStr(a.showBubbles));
      return l;
    });

    s = updateSubSection(s, 'AnswerSheetHeader', (hdr) => {
      let h = hdr;
      h = replacePropertyValue(h, 'Visible', boolStr(a.header.visible));
      h = replacePropertyValue(h, 'StartPage', String(a.header.startPage));
      h = replacePropertyValue(h, 'Field1', a.header.field1);
      h = replacePropertyValue(h, 'Field2', a.header.field2);
      h = replacePropertyValue(h, 'Field3', a.header.field3);
      return h;
    });

    s = updateSubSection(s, 'AnswerSheetFooter', (ftr) => {
      let f = ftr;
      f = replacePropertyValue(f, 'Visible', boolStr(a.footer.visible));
      f = replacePropertyValue(f, 'StartPage', String(a.footer.startPage));
      f = replacePropertyValue(f, 'Field1', a.footer.field1);
      f = replacePropertyValue(f, 'Field2', a.footer.field2);
      f = replacePropertyValue(f, 'Field3', a.footer.field3);
      return f;
    });

    s = updateSubSection(s, 'AnswerSheetTitleGroup', (tg) => {
      let t = tg;
      t = replacePropertyValue(t, 'Visible', boolStr(a.titleGroup.visible));
      t = replacePropertyValue(t, 'TitleText', a.titleGroup.title);
      t = replacePropertyValue(t, 'InstructionsText', a.titleGroup.instructions);
      t = replacePropertyValue(
        t,
        'Field1',
        resolveTitleFieldLabel(a.titleGroup.showNameLine, a.titleGroup.field1Label, 'Name:')
      );
      t = replacePropertyValue(
        t,
        'Field2',
        resolveTitleFieldLabel(a.titleGroup.showClassLine, a.titleGroup.field2Label, 'Class:')
      );
      t = replacePropertyValue(
        t,
        'Field3',
        resolveTitleFieldLabel(a.titleGroup.showDateLine, a.titleGroup.field3Label, '<D>')
      );
      return t;
    });

    return s;
  });

  // Update <SolutionOptions>
  xml = updateSubSection(xml, 'SolutionOptions', (section) => {
    let s = section;
    const sol = doc.solutionOptions;
    s = replacePropertyValue(
      s,
      'HiddenTextColor',
      String(hexToArgbInt(sol.hiddenTextColor, -14774017))
    );
    s = replacePropertyValue(s, 'HiddenTextLeader', sol.hiddenTextLeader);
    s = replacePropertyValue(s, 'HideShortAnswer', boolStr(sol.hideShortAnswer));
    s = replacePropertyValue(s, 'HideLongAnswer', boolStr(sol.hideLongAnswer));
    s = replacePropertyValue(s, 'HideMultiPartAnswer', boolStr(sol.hideMultiPartAnswer));
    s = replacePropertyValue(s, 'ShowNotes', boolStr(sol.showNotes));
    s = replacePropertyValue(s, 'NotesLeader', sol.notesLeader);
    return s;
  });

  // Rebuild <TestData> (using replacer callback so `$` sequences in item text never corrupt XML)
  const newTestData = buildTestDataXml(doc.items, rtfOptions, doc.preservedUnknownNodes);
  if (/<TestData\b[^>]*>[\s\S]*?<\/TestData>/.test(xml)) {
    xml = xml.replace(/  ?<TestData\b[^>]*>[\s\S]*?<\/TestData>/, () => newTestData);
  } else if (/<TestData\s*\/>/.test(xml)) {
    xml = xml.replace(/  ?<TestData\s*\/>/, () => newTestData);
  } else {
    xml = xml.replace('</Test>', () => `${newTestData}\r\n</Test>`);
  }

  return `\uFEFF${xml}`;
}

function buildFreshXml(doc: TestDocument): string {
  const d = doc.documentOptions;
  const a = doc.answerSheetOptions;
  const sol = doc.solutionOptions;
  const fontVal = `${d.fontFamily}|${d.fontSizePt}`;
  const rtfOptions: PlainTextToRtfOptions = {
    fontFamily: d.fontFamily,
    fontSizePt: d.fontSizePt,
  };

  const lines: string[] = [
    '\uFEFF<?xml version="1.0" encoding="utf-8"?>',
    '<!--Company Website: http://www.schoolhousetech.com-->',
    '<!--Company E-mail: support@schoolhousetech.com-->',
    '<!--Modifying this generated file will probably render it invalid.-->',
    '<Test xmlns="http://www.schoolhousetech.com">',
    buildInfoXml(doc),
    '  <TestOptions>',
    propLine('    ', 'IsRightToLeft', 'Boolean', boolStr(doc.testOptions.isRightToLeft)),
    propLine('    ', 'AlternateTextProcessing', 'Int32', '0'),
    propLine('    ', 'CurrentTestVersion', 'Int32', String(doc.testOptions.currentTestVersion)),
    propLine('    ', 'SerialNumber', 'String', doc.testOptions.serialNumber),
    '    <DefaultFonts>',
    '      <Questions>',
    propLine('        ', 'Font', 'Font', fontVal),
    propLine('        ', 'Color', 'Color', '-16777216'),
    '      </Questions>',
    '    </DefaultFonts>',
    '  </TestOptions>',
    '  <DocumentOptions>',
    '    <Layout>',
    propLine('      ', 'KeyTextColor', 'Color', String(hexToArgbInt(d.keyTextColor, -65536))),
    propLine('      ', 'AnswerLinesVisible', 'Boolean', boolStr(d.answerLinesVisible)),
    propLine('      ', 'Columns', 'DocumentColumnEnumeration', String(Math.max(0, d.columns - 1))),
    propLine('      ', 'ColumnLineVisible', 'Boolean', boolStr(d.columnLineVisible)),
    propLine('      ', 'MarksVisible', 'Boolean', boolStr(d.showMarks)),
    propLine('      ', 'MarksAlignment', 'AlignmentEnumeration', marksAlignmentToInt(d.marksAlignment)),
    propLine('      ', 'MarksFormat', 'FormatEnumeration', marksFormatToInt(d.marksFormat)),
    '    </Layout>',
    '    <QuestionItems>',
    propLine('      ', 'MCColumns', 'SixColumnEnumeration', String(Math.max(0, d.mcColumns - 1))),
    propLine(
      '      ',
      'MCLettering',
      'MultipleChoiceLetteringFormatEnumeration',
      mcLetteringToInt(d.mcLettering)
    ),
    propLine('      ', 'MCAnswerCirclesVisible', 'Boolean', boolStr(d.mcAnswerCirclesVisible)),
    '    </QuestionItems>',
    '    <PageSettings>',
    propLine('      ', 'PaperSizeKind', 'String', d.pageSettings.paperSizeKind),
    propLine('      ', 'PaperWidth', 'Int32', String(d.pageSettings.paperWidth)),
    propLine('      ', 'PaperHeight', 'Int32', String(d.pageSettings.paperHeight)),
    propLine('      ', 'Landscape', 'Boolean', boolStr(d.pageSettings.landscape)),
    propLine('      ', 'MarginLeft', 'Int32', String(d.pageSettings.marginLeft)),
    propLine('      ', 'MarginTop', 'Int32', String(d.pageSettings.marginTop)),
    propLine('      ', 'MarginBottom', 'Int32', String(d.pageSettings.marginBottom)),
    propLine('      ', 'MarginRight', 'Int32', String(d.pageSettings.marginRight)),
    '    </PageSettings>',
    '    <DocumentHeader>',
    propLine('      ', 'Visible', 'Boolean', boolStr(d.header.visible)),
    propLine('      ', 'StartPage', 'Int32', String(d.header.startPage)),
    propLine('      ', 'Field1', 'String', d.header.field1),
    propLine('      ', 'Field2', 'String', d.header.field2),
    propLine('      ', 'Field3', 'String', d.header.field3),
    '    </DocumentHeader>',
    '    <DocumentFooter>',
    propLine('      ', 'Visible', 'Boolean', boolStr(d.footer.visible)),
    propLine('      ', 'StartPage', 'Int32', String(d.footer.startPage)),
    propLine('      ', 'Field1', 'String', d.footer.field1),
    propLine('      ', 'Field2', 'String', d.footer.field2),
    propLine('      ', 'Field3', 'String', d.footer.field3),
    '    </DocumentFooter>',
    '    <DocumentTitleGroup>',
    propLine('      ', 'Visible', 'Boolean', boolStr(d.titleGroup.visible)),
    propLine('      ', 'TitleText', 'String', d.titleGroup.title),
    propLine('      ', 'InstructionsText', 'String', d.titleGroup.instructions),
    propLine(
      '      ',
      'Field1',
      'String',
      resolveTitleFieldLabel(d.titleGroup.showNameLine, d.titleGroup.field1Label, 'Name:')
    ),
    propLine(
      '      ',
      'Field2',
      'String',
      resolveTitleFieldLabel(d.titleGroup.showClassLine, d.titleGroup.field2Label, 'Class:')
    ),
    propLine(
      '      ',
      'Field3',
      'String',
      resolveTitleFieldLabel(d.titleGroup.showDateLine, d.titleGroup.field3Label, '<D>')
    ),
    '    </DocumentTitleGroup>',
    '  </DocumentOptions>',
    '  <AnswerSheetOptions>',
    '    <Layout>',
    propLine('      ', 'Columns', 'FourColumnEnumeration', String(Math.max(0, a.columns - 1))),
    propLine('      ', 'MarksVisible', 'Boolean', boolStr(a.showMarks)),
    propLine('      ', 'LabelsInBubbles', 'Boolean', boolStr(a.showBubbles)),
    '    </Layout>',
    '    <AnswerSheetHeader>',
    propLine('      ', 'Visible', 'Boolean', boolStr(a.header.visible)),
    propLine('      ', 'StartPage', 'Int32', String(a.header.startPage)),
    propLine('      ', 'Field1', 'String', a.header.field1),
    propLine('      ', 'Field2', 'String', a.header.field2),
    propLine('      ', 'Field3', 'String', a.header.field3),
    '    </AnswerSheetHeader>',
    '    <AnswerSheetFooter>',
    propLine('      ', 'Visible', 'Boolean', boolStr(a.footer.visible)),
    propLine('      ', 'StartPage', 'Int32', String(a.footer.startPage)),
    propLine('      ', 'Field1', 'String', a.footer.field1),
    propLine('      ', 'Field2', 'String', a.footer.field2),
    propLine('      ', 'Field3', 'String', a.footer.field3),
    '    </AnswerSheetFooter>',
    '    <AnswerSheetTitleGroup>',
    propLine('      ', 'Visible', 'Boolean', boolStr(a.titleGroup.visible)),
    propLine('      ', 'TitleText', 'String', a.titleGroup.title),
    propLine('      ', 'InstructionsText', 'String', a.titleGroup.instructions),
    propLine(
      '      ',
      'Field1',
      'String',
      resolveTitleFieldLabel(a.titleGroup.showNameLine, a.titleGroup.field1Label, 'Name:')
    ),
    propLine(
      '      ',
      'Field2',
      'String',
      resolveTitleFieldLabel(a.titleGroup.showClassLine, a.titleGroup.field2Label, 'Class:')
    ),
    propLine(
      '      ',
      'Field3',
      'String',
      resolveTitleFieldLabel(a.titleGroup.showDateLine, a.titleGroup.field3Label, '<D>')
    ),
    '    </AnswerSheetTitleGroup>',
    '  </AnswerSheetOptions>',
    '  <SolutionOptions>',
    propLine(
      '    ',
      'HiddenTextColor',
      'Color',
      String(hexToArgbInt(sol.hiddenTextColor, -14774017))
    ),
    propLine('    ', 'HiddenTextLeader', 'String', sol.hiddenTextLeader),
    propLine('    ', 'HideShortAnswer', 'Boolean', boolStr(sol.hideShortAnswer)),
    propLine('    ', 'HideLongAnswer', 'Boolean', boolStr(sol.hideLongAnswer)),
    propLine('    ', 'HideMultiPartAnswer', 'Boolean', boolStr(sol.hideMultiPartAnswer)),
    propLine('    ', 'ShowNotes', 'Boolean', boolStr(sol.showNotes)),
    propLine('    ', 'NotesLeader', 'String', sol.notesLeader),
    '  </SolutionOptions>',
    buildTestDataXml(doc.items, rtfOptions, doc.preservedUnknownNodes),
    '</Test>',
  ];

  return lines.join('\r\n');
}

/**
 * Serializes a TestDocument back into a Schoolhouse Test (.tst) XML string
 * with UTF-8 BOM, recalculated derived fields, synced RTF, and preserved untouched sections.
 */
export function serializeTstXml(doc: TestDocument): string {
  if (doc.rawXmlSource && doc.rawXmlSource.includes('<Test')) {
    return updateRawXmlWithDoc(doc.rawXmlSource, doc);
  }
  return buildFreshXml(doc);
}
