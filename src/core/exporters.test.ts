import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { exportTestToDocx, resolvePageSettingsTwips } from './docxExporter';
import {
  escapeGiftText,
  exportToMoodleGift,
  exportToOmrKeyCsv,
  exportToQtiXml,
  suggestExportFilename,
} from './lmsExporters';
import { crc32, createZipArchive } from './miniZip';
import type {
  MultipleChoiceItem,
  ShortAnswerItem,
  TestDocument,
} from './types';

interface ParsedZipEntry {
  name: string;
  data: Uint8Array;
  crc32: number;
  compressionMethod: number;
  flags: number;
  localFlags: number;
}

/**
 * Independent pure-TS ZIP archive reader used to verify local headers,
 * central directory headers, EOCD record, flags, and CRC-32 integrity.
 */
function parseZipArchive(zipBytes: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  expect(zipBytes.length).toBeGreaterThanOrEqual(22);

  // Verify End of Central Directory (EOCD) at end of file (0 comment length)
  const eocdOffset = zipBytes.length - 22;
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);

  const entryCountDisk = view.getUint16(eocdOffset + 8, true);
  const entryCountTotal = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  expect(entryCountDisk).toBe(entryCountTotal);
  expect(centralDirOffset + centralDirSize).toBe(eocdOffset);

  const entries: ParsedZipEntry[] = [];
  let cdCursor = centralDirOffset;

  for (let i = 0; i < entryCountTotal; i++) {
    expect(view.getUint32(cdCursor, true)).toBe(0x02014b50);
    const flags = view.getUint16(cdCursor + 8, true);
    const compressionMethod = view.getUint16(cdCursor + 10, true);
    const expectedCrc = view.getUint32(cdCursor + 16, true);
    const compSize = view.getUint32(cdCursor + 20, true);
    const uncompSize = view.getUint32(cdCursor + 24, true);
    const nameLen = view.getUint16(cdCursor + 28, true);
    const extraLen = view.getUint16(cdCursor + 30, true);
    const commentLen = view.getUint16(cdCursor + 32, true);
    const localOffset = view.getUint32(cdCursor + 42, true);

    const name = decoder.decode(zipBytes.subarray(cdCursor + 46, cdCursor + 46 + nameLen));
    cdCursor += 46 + nameLen + extraLen + commentLen;

    // Cross-check Local File Header
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localCrc = view.getUint32(localOffset + 14, true);
    const localCompSize = view.getUint32(localOffset + 18, true);
    const localUncompSize = view.getUint32(localOffset + 22, true);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);

    expect(localMethod).toBe(compressionMethod);
    expect(localCrc).toBe(expectedCrc);
    expect(localCompSize).toBe(compSize);
    expect(localUncompSize).toBe(uncompSize);

    const localName = decoder.decode(
      zipBytes.subarray(localOffset + 30, localOffset + 30 + localNameLen)
    );
    expect(localName).toBe(name);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawData = zipBytes.slice(dataStart, dataStart + compSize);
    const data = compressionMethod === 8 ? new Uint8Array(zlib.inflateRawSync(rawData)) : rawData;

    expect(data.length).toBe(uncompSize);
    expect(crc32(data)).toBe(expectedCrc);

    entries.push({
      name,
      data,
      crc32: expectedCrc,
      compressionMethod,
      flags,
      localFlags,
    });
  }

  expect(cdCursor).toBe(centralDirOffset + centralDirSize);
  return entries;
}

function makeSampleDoc(): TestDocument {
  const mcq1: MultipleChoiceItem = {
    id: 'q-1',
    type: 'MultipleChoice',
    stem: 'Which organ produces erythropoietin & regulates K+ < 5.0 mEq/L?\nSelect the single best answer.',
    marks: 1,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: 'Check hemoglobin & renal panel: target ~10-12 g/dL',
    level: 'Recall',
    category: 'Renal Physiology',
    group: 'Module A',
    originalIndex: 0,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: 4,
    choices: [
      { id: 'c1', text: 'Liver', isCorrect: false, locked: false, active: 0 },
      { id: 'c2', text: 'Kidney (peritubular cells)', isCorrect: true, locked: false, active: 0 },
      { id: 'c3', text: 'Spleen', isCorrect: false, locked: false, active: 0 },
      { id: 'c4', text: 'All of the above', isCorrect: false, locked: true, active: 0 },
    ],
  };

  const saq1: ShortAnswerItem = {
    id: 'q-2',
    type: 'ShortAnswer',
    stem: 'Define:\n(a) Diffusion\n(b) Ultrafiltration',
    answer:
      '(a) Solute movement down a concentration gradient, "passive".\n(b) Fluid movement driven by hydrostatic pressure > osmotic pressure.',
    marks: 2,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: 'Award 1 mark each; accept equivalent phrasing',
    level: 'Understanding',
    category: 'Dialysis Physics',
    group: '------',
    originalIndex: 1,
    autoLines: true,
    extraLines: 1,
  };

  const mcq2: MultipleChoiceItem = {
    id: 'q-3',
    type: 'MultipleChoice',
    stem: 'Normal serum sodium is closest to:',
    marks: 1,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: '',
    level: '------',
    category: '------',
    group: '------',
    originalIndex: 2,
    numberOfChoicesColumns: 2,
    randomActivation: false,
    randomActivationLimit: 4,
    choices: [
      { id: 'c5', text: '120 mEq/L', isCorrect: false, locked: true, active: 0 },
      { id: 'c6', text: '140 mEq/L', isCorrect: true, locked: true, active: 0 },
      { id: 'c7', text: '160 mEq/L', isCorrect: false, locked: true, active: 0 },
      { id: 'c8', text: '180 mEq/L', isCorrect: false, locked: true, active: 0 },
    ],
  };

  const inactiveMcq: MultipleChoiceItem = {
    id: 'q-4',
    type: 'MultipleChoice',
    stem: 'Inactive question excluded by default',
    marks: 1,
    isActive: false,
    isSample: false,
    keepTogether: true,
    notes: 'Draft only',
    level: 'Recall',
    category: 'Drafts',
    group: '',
    originalIndex: 3,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: 4,
    choices: [
      { id: 'c9', text: 'Option A', isCorrect: true, locked: false, active: 0 },
      { id: 'c10', text: 'Option B', isCorrect: false, locked: false, active: 0 },
    ],
  };

  return {
    info: {
      application: 'FreeTST',
      versionMajor: 0,
      versionMinor: 3,
      versionBuild: 0,
      versionRevision: 0,
      fileType: 'Test',
    },
    testOptions: {
      isRightToLeft: false,
      currentTestVersion: 2,
      serialNumber: 'SN-100',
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
        paperSizeKind: 'Letter',
        paperWidth: 850,
        paperHeight: 1100,
        marginLeft: 50,
        marginRight: 50,
        marginTop: 50,
        marginBottom: 50,
        landscape: false,
      },
      header: {
        visible: true,
        startPage: 1,
        field1: 'SCMT Exam',
        field2: 'Version <V>',
        field3: 'Page <P>',
      },
      footer: {
        visible: true,
        startPage: 1,
        field1: 'Dialysis Module A',
        field2: '',
        field3: '<SN>',
      },
      titleGroup: {
        visible: true,
        title: 'Renal & Dialysis Quiz <Midterm>',
        instructions: 'Answer all questions.\nUse blue or black ink.',
        showNameLine: true,
        showDateLine: true,
        showClassLine: true,
      },
    },
    answerSheetOptions: {
      columns: 2,
      showMarks: true,
      showBubbles: true,
      header: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      footer: { visible: false, startPage: 1, field1: '', field2: '', field3: '' },
      titleGroup: {
        visible: true,
        title: '',
        instructions: '',
        showNameLine: true,
        showDateLine: true,
        showClassLine: true,
      },
    },
    solutionOptions: {
      hiddenTextColor: '#cc0000',
      hiddenTextLeader: '',
      hideShortAnswer: false,
      hideLongAnswer: false,
      hideMultiPartAnswer: false,
      showNotes: true,
      notesLeader: 'Notes:',
    },
    items: [mcq1, saq1, mcq2, inactiveMcq],
  };
}

describe('miniZip', () => {
  it('computes exact IEEE 802.3 CRC-32 checksums', () => {
    const encoder = new TextEncoder();
    expect(crc32(new Uint8Array(0))).toBe(0x00000000);
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926);
    if (typeof zlib.crc32 === 'function') {
      const sample = encoder.encode('FreeTST OOXML ZIP integrity check — UTF-8 ✓');
      expect(crc32(sample)).toBe(zlib.crc32(sample) >>> 0);
    }
  });

  it('builds a valid ZIP archive with magic bytes, UTF-8 flag, CRC32, and round-trips entries', () => {
    const binaryPayload = new Uint8Array([0, 1, 2, 127, 128, 255, 42]);
    const zip = createZipArchive([
      { name: 'hello.txt', data: 'Hello, FreeTST!' },
      { name: 'nested\\café-résumé.txt', data: 'UTF-8 content: α β γ ≥ ≤' },
      { name: '/bin/data.bin', data: binaryPayload },
    ]);

    // Check PK\x03\x04 local header magic bytes
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);

    const entries = parseZipArchive(zip);
    expect(entries).toHaveLength(3);

    const decoder = new TextDecoder('utf-8');
    expect(entries[0].name).toBe('hello.txt');
    expect(decoder.decode(entries[0].data)).toBe('Hello, FreeTST!');
    expect(entries[0].compressionMethod).toBe(0);
    expect(entries[0].flags & 0x0800).toBe(0x0800);
    expect(entries[0].localFlags & 0x0800).toBe(0x0800);

    expect(entries[1].name).toBe('nested/café-résumé.txt');
    expect(decoder.decode(entries[1].data)).toBe('UTF-8 content: α β γ ≥ ≤');

    expect(entries[2].name).toBe('bin/data.bin');
    expect(Array.from(entries[2].data)).toEqual(Array.from(binaryPayload));
  });
});

describe('docxExporter', () => {
  const xmlParser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
  });

  it('produces a valid OOXML .docx ZIP with required parts and valid XML', () => {
    const doc = makeSampleDoc();
    const docxBytes = exportTestToDocx(doc, { mode: 'student', scope: 'active' });

    const entries = parseZipArchive(docxBytes);
    const byName = new Map(entries.map((e) => [e.name, new TextDecoder('utf-8').decode(e.data)]));

    expect(byName.has('[Content_Types].xml')).toBe(true);
    expect(byName.has('_rels/.rels')).toBe(true);
    expect(byName.has('word/_rels/document.xml.rels')).toBe(true);
    expect(byName.has('word/document.xml')).toBe(true);
    expect(byName.has('word/styles.xml')).toBe(true);
    expect(byName.has('word/header1.xml')).toBe(true);
    expect(byName.has('word/footer1.xml')).toBe(true);

    for (const [name, xml] of byName.entries()) {
      expect(XMLValidator.validate(xml), `${name} must be well-formed XML`).toBe(true);
    }

    const docXml = byName.get('word/document.xml')!;
    const parsed = xmlParser.parse(docXml);
    const body = parsed['w:document']['w:body'];

    // Letter page dimensions: 850x1100 hundredths of an inch -> 12240x15840 twips
    const pgSz = body['w:sectPr']['w:pgSz'];
    expect(Number(pgSz['@_w:w'])).toBe(12240);
    expect(Number(pgSz['@_w:h'])).toBe(15840);

    // Margins: 50 hundredths -> 720 twips
    const pgMar = body['w:sectPr']['w:pgMar'];
    expect(Number(pgMar['@_w:top'])).toBe(720);
    expect(Number(pgMar['@_w:left'])).toBe(720);

    // Properly XML-escaped characters & preserved multi-line breaks
    expect(docXml).toContain('Renal &amp; Dialysis Quiz &lt;Midterm&gt;');
    expect(docXml).toContain('erythropoietin &amp; regulates K+ &lt; 5.0 mEq/L?');
    expect(docXml).toContain('<w:br/>');

    // Title group lines & marks
    expect(docXml).toContain('Name:');
    expect(docXml).toContain('Date:');
    expect(docXml).toContain('Class:');
    expect(docXml).toContain('[1]');
    expect(docXml).toContain('[2]');

    // Student paper must NOT expose SAQ model answer or inactive questions
    expect(docXml).not.toContain('Solute movement down a concentration gradient');
    expect(docXml).not.toContain('Inactive question excluded by default');
    // Blank SAQ ruled lines use bottom borders
    expect(docXml).toContain('<w:bottom w:val="single"');
  });

  it('honors A4 dimensions, landscape swap, margins, font settings, and lettering', () => {
    const doc = makeSampleDoc();
    doc.documentOptions.fontFamily = 'Times New Roman';
    doc.documentOptions.fontSizePt = 12;
    doc.documentOptions.mcLettering = 'LowerAlpha';
    doc.documentOptions.marksFormat = 'Parentheses';
    doc.documentOptions.pageSettings = {
      paperSizeKind: 'A4',
      paperWidth: 827,
      paperHeight: 1169,
      marginLeft: 100,
      marginRight: 75,
      marginTop: 80,
      marginBottom: 80,
      landscape: false,
    };

    const portraitTwips = resolvePageSettingsTwips(doc.documentOptions.pageSettings);
    expect(portraitTwips.widthTwips).toBe(11906);
    expect(portraitTwips.heightTwips).toBe(16838);

    const a4PortraitZip = parseZipArchive(exportTestToDocx(doc, { mode: 'key', scope: 'all' }));
    const portraitMap = new Map(
      a4PortraitZip.map((e) => [e.name, new TextDecoder('utf-8').decode(e.data)])
    );
    const portraitDoc = xmlParser.parse(portraitMap.get('word/document.xml')!);
    expect(Number(portraitDoc['w:document']['w:body']['w:sectPr']['w:pgSz']['@_w:w'])).toBe(11906);
    expect(Number(portraitDoc['w:document']['w:body']['w:sectPr']['w:pgSz']['@_w:h'])).toBe(16838);
    expect(Number(portraitDoc['w:document']['w:body']['w:sectPr']['w:pgMar']['@_w:left'])).toBe(1440);

    // Styles XML honors fontFamily & fontSizePt (12pt -> 24 half-points)
    const stylesXml = portraitMap.get('word/styles.xml')!;
    expect(stylesXml).toContain('w:ascii="Times New Roman"');
    expect(stylesXml).toContain('<w:sz w:val="24"/>');

    // Key mode highlights answers in keyTextColor, shows SAQ answer, uses LowerAlpha & Parentheses, includes inactive when scope='all'
    const docXml = portraitMap.get('word/document.xml')!;
    expect(docXml).toContain('w:val="CC0000"');
    expect(docXml).toContain('b. ');
    expect(docXml).toContain('(2)');
    expect(docXml).toContain('Solute movement down a concentration gradient');
    expect(docXml).toContain('Inactive question excluded by default');

    // Landscape swaps A4 width & height and emits orient="landscape"
    doc.documentOptions.pageSettings.landscape = true;
    const landZip = parseZipArchive(exportTestToDocx(doc, { mode: 'solution', includeNotes: true }));
    const landDocXml = new TextDecoder('utf-8').decode(
      landZip.find((e) => e.name === 'word/document.xml')!.data
    );
    const landParsed = xmlParser.parse(landDocXml);
    const landPgSz = landParsed['w:document']['w:body']['w:sectPr']['w:pgSz'];
    expect(Number(landPgSz['@_w:w'])).toBe(16838);
    expect(Number(landPgSz['@_w:h'])).toBe(11906);
    expect(landPgSz['@_w:orient']).toBe('landscape');
    expect(landDocXml).toContain('Check hemoglobin &amp; renal panel');
  });

  it('builds a clean multi-column Word table for compactKey mode', () => {
    const doc = makeSampleDoc();
    const bytes = exportTestToDocx(doc, { mode: 'compactKey', scope: 'active', includeNotes: true });
    const entries = parseZipArchive(bytes);
    const docXml = new TextDecoder('utf-8').decode(
      entries.find((e) => e.name === 'word/document.xml')!.data
    );

    expect(XMLValidator.validate(docXml)).toBe(true);
    const parsed = xmlParser.parse(docXml);
    const body = parsed['w:document']['w:body'];

    // Both MCQ compact key grid table and SAQ key table exist with tblGrid columns
    const tables = Array.isArray(body['w:tbl']) ? body['w:tbl'] : [body['w:tbl']];
    expect(tables.length).toBe(2);
    expect(tables[0]['w:tblGrid']['w:gridCol']).toBeDefined();
    expect(tables[1]['w:tblGrid']['w:gridCol']).toBeDefined();
    expect(docXml).toContain('Compact Answer Key');
    expect(docXml).toContain('Short Answer Model Keys');
    expect(docXml).toContain('Award 1 mark each');
  });

  it('honors global mcColumns when UseLocalSettings is False and respects UseLocalSettings when True', () => {
    const doc = makeSampleDoc();
    const mcqOnly = doc.items[0] as MultipleChoiceItem;
    // Simulate parsed .tst item with UseLocalSettings="False" and local numberOfChoicesColumns=1
    mcqOnly.numberOfChoicesColumns = 1;
    mcqOnly.rawProperties = {
      UseLocalSettings: { type: 'Boolean', value: 'False' },
    };
    doc.items = [mcqOnly];

    // Global mcColumns = 2 must override item's local 1-column value -> emits 2-col choice <w:tbl>
    doc.documentOptions.mcColumns = 2;
    const twoColEntries = parseZipArchive(exportTestToDocx(doc, { mode: 'student' }));
    const twoColXml = new TextDecoder('utf-8').decode(
      twoColEntries.find((e) => e.name === 'word/document.xml')!.data
    );
    expect(XMLValidator.validate(twoColXml)).toBe(true);
    expect(twoColXml).toContain('<w:tbl>');

    // Global mcColumns = 1 with item local=2 and UseLocalSettings="False" -> stays 1-col (no table)
    mcqOnly.numberOfChoicesColumns = 2;
    doc.documentOptions.mcColumns = 1;
    const oneColEntries = parseZipArchive(exportTestToDocx(doc, { mode: 'student' }));
    const oneColXml = new TextDecoder('utf-8').decode(
      oneColEntries.find((e) => e.name === 'word/document.xml')!.data
    );
    expect(oneColXml).not.toContain('<w:tbl>');

    // UseLocalSettings="True" with local=1 overrides global mcColumns=2 -> stays 1-col
    mcqOnly.numberOfChoicesColumns = 1;
    mcqOnly.rawProperties = {
      UseLocalSettings: { type: 'Boolean', value: 'True' },
    };
    doc.documentOptions.mcColumns = 2;
    const localOverrideEntries = parseZipArchive(exportTestToDocx(doc, { mode: 'student' }));
    const localOverrideXml = new TextDecoder('utf-8').decode(
      localOverrideEntries.find((e) => e.name === 'word/document.xml')!.data
    );
    expect(localOverrideXml).not.toContain('<w:tbl>');
  });

  it('preserves Page 1 header or footer via w:type="first" when titlePg is active for only one of them', () => {
    const doc = makeSampleDoc();
    // Schoolhouse default: header starts page 2, footer starts page 1
    doc.documentOptions.header.startPage = 2;
    doc.documentOptions.footer.startPage = 1;

    const entries1 = parseZipArchive(exportTestToDocx(doc, { mode: 'student' }));
    const xml1 = new TextDecoder('utf-8').decode(
      entries1.find((e) => e.name === 'word/document.xml')!.data
    );
    expect(XMLValidator.validate(xml1)).toBe(true);
    expect(xml1).toContain('<w:titlePg/>');
    expect(xml1).toContain('<w:headerReference w:type="default" r:id="rId2"/>');
    expect(xml1).not.toContain('<w:headerReference w:type="first"');
    expect(xml1).toContain('<w:footerReference w:type="default" r:id="rId3"/>');
    expect(xml1).toContain('<w:footerReference w:type="first" r:id="rId3"/>');
    // Refs must precede <w:pgSz
    expect(xml1.indexOf('<w:footerReference w:type="first"')).toBeLessThan(
      xml1.indexOf('<w:pgSz')
    );

    // Reverse case: header starts page 1, footer starts page 2
    doc.documentOptions.header.startPage = 1;
    doc.documentOptions.footer.startPage = 2;
    const entries2 = parseZipArchive(exportTestToDocx(doc, { mode: 'student' }));
    const xml2 = new TextDecoder('utf-8').decode(
      entries2.find((e) => e.name === 'word/document.xml')!.data
    );
    expect(XMLValidator.validate(xml2)).toBe(true);
    expect(xml2).toContain('<w:titlePg/>');
    expect(xml2).toContain('<w:headerReference w:type="first" r:id="rId2"/>');
    expect(xml2).not.toContain('<w:footerReference w:type="first"');
  });
});

describe('lmsExporters', () => {
  it('suggests clean export filenames with extensions and optional suffixes', () => {
    expect(suggestExportFilename('80 MCQs Paper A.tst', 'docx')).toBe('80 MCQs Paper A.docx');
    expect(suggestExportFilename('80 MCQs Paper A.TST', '.docx', 'Answer Key')).toBe(
      '80 MCQs Paper A - Answer Key.docx'
    );
    expect(suggestExportFilename('3. Acute Kidney Injury.tst', 'gift')).toBe(
      '3. Acute Kidney Injury.gift'
    );
    expect(suggestExportFilename('', 'csv', 'ZipGrade Key')).toBe('Untitled - ZipGrade Key.csv');
    expect(suggestExportFilename('Quiz.v2', 'xml', 'QTI')).toBe('Quiz.v2 - QTI.xml');
  });

  it('escapes all Moodle GIFT special characters and exports categories, MCQs, SAQs, and feedback notes', () => {
    expect(escapeGiftText('C:\\path ~50% = {a:b} #1\nline2')).toBe(
      'C\\:\\\\path \\~50% \\= \\{a\\:b\\} \\#1\\nline2'
    );

    const doc = makeSampleDoc();
    const gift = exportToMoodleGift(doc, {
      scope: 'active',
      includeCategories: true,
      includeFeedbackNotes: true,
    });

    // Category headers emitted for real categories and not for '------'
    expect(gift).toContain('$CATEGORY: Renal Physiology');
    expect(gift).toContain('$CATEGORY: Dialysis Physics');
    expect(gift).not.toContain('$CATEGORY: ------');
    expect(gift).not.toContain('Inactive question excluded by default');

    // MCQ syntax with escaped colon/special chars & feedback notes
    expect(gift).toContain('::Q1:: Which organ produces erythropoietin & regulates K+ < 5.0 mEq/L?\\nSelect the single best answer. {');
    expect(gift).toContain('~Liver');
    expect(gift).toContain('=Kidney (peritubular cells)');
    expect(gift).toContain('####Check hemoglobin & renal panel\\: target \\~10-12 g/dL');

    // SAQ syntax
    expect(gift).toContain('::Q2:: Define\\:\\n(a) Diffusion\\n(b) Ultrafiltration {');
    expect(gift).toContain('=(a) Solute movement down a concentration gradient, "passive".\\n(b) Fluid movement driven by hydrostatic pressure > osmotic pressure.');

    // Disabling categories and feedback notes suppresses both
    const bareGift = exportToMoodleGift(doc, {
      scope: 'all',
      includeCategories: false,
      includeFeedbackNotes: false,
    });
    expect(bareGift).not.toContain('$CATEGORY:');
    expect(bareGift).not.toContain('####');
    expect(bareGift).toContain('::Q4:: Inactive question excluded by default');
  });

  it('does not emit duplicate $CATEGORY: Default headers for consecutive uncategorized items', () => {
    const doc = makeSampleDoc();
    doc.items.push({
      ...doc.items[2],
      id: 'q-5',
      stem: 'Second uncategorized question',
      category: '',
    });
    const gift = exportToMoodleGift(doc, { scope: 'active', includeCategories: true });
    const defaultMatches = gift.match(/\$CATEGORY: Default/g) ?? [];
    expect(defaultMatches).toHaveLength(1);
  });

  it('exports valid IMS QTI 2.1 XML parseable by fast-xml-parser', () => {
    const doc = makeSampleDoc();
    const xml = exportToQtiXml(doc, { scope: 'active', title: 'Renal & Dialysis <Final>' });

    expect(XMLValidator.validate(xml)).toBe(true);

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
    });
    const parsed = parser.parse(xml);

    const pkg = parsed['qti-assessment-package'];
    expect(pkg['@_version']).toBe('2.1');
    expect(pkg.assessmentTest['@_title']).toBe('Renal & Dialysis <Final>');

    const items = pkg.assessmentItems.assessmentItem;
    expect(Array.isArray(items)).toBe(true);
    expect(items).toHaveLength(3);

    // Q1 is MCQ with choiceInteraction & correctResponse CHOICE_B
    expect(items[0]['@_identifier']).toBe('Q1');
    expect(items[0].responseDeclaration.correctResponse.value).toBe('CHOICE_B');
    const choices = items[0].itemBody.choiceInteraction.simpleChoice;
    expect(choices).toHaveLength(4);
    expect(choices[3]['@_fixed']).toBe('true');

    // Q2 is SAQ with extendedTextInteraction & rubricBlock for notes
    expect(items[1]['@_identifier']).toBe('Q2');
    expect(items[1].responseDeclaration['@_baseType']).toBe('string');
    expect(items[1].itemBody.extendedTextInteraction['@_responseIdentifier']).toBe('RESPONSE');
    expect(items[1].itemBody.rubricBlock['@_view']).toBe('scorer');
  });

  it('exports RFC-4180 Standard and ZipGrade OMR CSV key sheets', () => {
    const doc = makeSampleDoc();

    const stdCsv = exportToOmrKeyCsv(doc, { scope: 'active', preset: 'standard' });
    const stdLines = stdCsv.trimEnd().split('\r\n');

    expect(stdLines[0]).toBe(
      'Question,Type,AnswerLetter,AnswerText,Marks,Category,Level,Group,Notes'
    );
    expect(stdLines[1]).toBe(
      '1,MCQ,B,Kidney (peritubular cells),1,Renal Physiology,Recall,Module A,Check hemoglobin & renal panel: target ~10-12 g/dL'
    );
    // SAQ answer has comma, quotes, and newline -> properly RFC-4180 quoted
    expect(stdCsv).toContain(
      '"(a) Solute movement down a concentration gradient, ""passive"".\n(b) Fluid movement driven by hydrostatic pressure > osmotic pressure."'
    );
    // Placeholder '------' metadata cleaned to empty columns
    expect(stdCsv).toContain('3,MCQ,B,140 mEq/L,1,,,,');

    const zgCsv = exportToOmrKeyCsv(doc, { scope: 'active', preset: 'zipgrade' });
    const zgLines = zgCsv.trimEnd().split('\r\n');
    expect(zgLines[0]).toBe('Question,Key,Points');
    expect(zgLines[1]).toBe('1,B,1');
    expect(zgLines[2]).toBe('2,B,1');
    expect(zgLines[3]).toBe('SAQ (Q2),SAQ,2');
  });
});
