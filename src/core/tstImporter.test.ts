import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTstForImport } from './tstImporter';
import { createEmptyTestDocument, parseTstXml } from './tstParser';
import { serializeTstXml } from './tstSerializer';
import type { MultipleChoiceItem, ShortAnswerItem } from './types';

const SAQ_FILE =
  'E:\\Schoolhouse Alt\\Advances in Hemodialysis TDIA4083 8th Semester 20 SAQs Paper A.tst';
const MCQ_FILE =
  'E:\\Schoolhouse Alt\\Advances in Hemodialysis TDIA4083 8th Semester 80 MCQs Paper A.tst';

function buildMinimalTstXml(testDataInner: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<Test xmlns="http://www.schoolhousetech.com">
  <Info>
    <Application>Schoolhouse Test 6</Application>
    <VersionMajor>6</VersionMajor>
    <VersionMinor>1</VersionMinor>
    <VersionBuild>6</VersionBuild>
    <VersionRevision>0</VersionRevision>
    <FileType>Document</FileType>
  </Info>
  <TestData>
    ${testDataInner}
  </TestData>
</Test>`;
}

describe('tstImporter', () => {
  it('assigns fresh GUIDs, clears stale derived properties, and detects duplicates against existing items', () => {
    const baseDoc = createEmptyTestDocument();
    const existingSaq: ShortAnswerItem = {
      id: 'existing-saq-guid',
      type: 'ShortAnswer',
      stem: 'Define osmosis.',
      answer: 'Movement of water across a semipermeable membrane.',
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
    };
    const existingMcq: MultipleChoiceItem = {
      id: 'existing-mcq-guid',
      type: 'MultipleChoice',
      stem: 'Which organ produces EPO?',
      marks: 1,
      isActive: true,
      isSample: false,
      keepTogether: true,
      notes: '',
      level: '',
      category: '',
      group: '',
      originalIndex: 1,
      numberOfChoicesColumns: 0,
      randomActivation: false,
      randomActivationLimit: 1,
      choices: [
        { id: 'ch-1', text: 'Liver', isCorrect: false, locked: false, active: 1 },
        { id: 'ch-2', text: 'Kidney', isCorrect: true, locked: false, active: 1 },
      ],
    };
    baseDoc.items = [existingSaq, existingMcq];
    const xml = serializeTstXml(baseDoc);

    const batch = parseTstForImport(
      [{ name: 'source.tst', content: xml }],
      [existingSaq]
    );

    expect(batch.files).toHaveLength(1);
    expect(batch.files[0].error).toBeUndefined();
    expect(batch.files[0].itemCount).toBe(2);
    expect(batch.files[0].saqCount).toBe(1);
    expect(batch.files[0].mcqCount).toBe(1);
    expect(batch.entries).toHaveLength(2);

    const [saqEntry, mcqEntry] = batch.entries;
    expect(saqEntry.isDuplicateInCurrent).toBe(true);
    expect(mcqEntry.isDuplicateInCurrent).toBe(false);
    expect(saqEntry.item.id).not.toBe(existingSaq.id);
    expect(mcqEntry.item.id).not.toBe(existingMcq.id);
    expect(saqEntry.item.rawProperties?.ItemGuid).toBeUndefined();
    expect(saqEntry.item.rawProperties?.QuestionNumber).toBeUndefined();

    const importedMcq = mcqEntry.item as MultipleChoiceItem;
    expect(importedMcq.numberOfChoicesColumns).toBeGreaterThanOrEqual(1);
    expect(importedMcq.randomActivationLimit).toBeGreaterThanOrEqual(2);
    expect(importedMcq.choices.every((c) => c.active === 0)).toBe(true);
    expect(importedMcq.choices[0].id).not.toBe('ch-1');
  });

  it('reports unsupported question types and malformed files without crashing the batch', () => {
    const withUnsupported = buildMinimalTstXml(`
      <ShortAnswer>
        <Property Name="TextString1" Type="String" Value="Valid SAQ?" />
        <Property Name="TextString2" Type="String" Value="Yes." />
      </ShortAnswer>
      <TrueFalse>
        <Property Name="TextString1" Type="String" Value="Unsupported TF" />
      </TrueFalse>
      <Matching>
        <Property Name="TextString1" Type="String" Value="Unsupported Matching" />
      </Matching>
    `);

    const batch = parseTstForImport([
      { name: 'mixed.tst', content: withUnsupported },
      { name: 'broken.tst', content: '<NotATest />' },
    ]);

    expect(batch.files).toHaveLength(2);
    expect(batch.files[0].itemCount).toBe(1);
    expect(batch.files[0].skippedUnsupportedCount).toBe(2);
    expect(batch.files[0].skippedTypes).toEqual(['TrueFalse', 'Matching']);
    expect(batch.files[1].error).toContain('Invalid .tst XML');
    expect(batch.entries).toHaveLength(1);
  });

  it.runIf(existsSync(SAQ_FILE) && existsSync(MCQ_FILE))(
    'merges real SAQ and MCQ .tst files and serializes back to valid Schoolhouse XML',
    () => {
      const saqXml = readFileSync(SAQ_FILE, 'utf8');
      const mcqXml = readFileSync(MCQ_FILE, 'utf8');

      const batch = parseTstForImport([
        { name: '20 SAQs.tst', content: saqXml },
        { name: '80 MCQs.tst', content: mcqXml },
      ]);

      expect(batch.files).toHaveLength(2);
      expect(batch.files[0].saqCount).toBe(20);
      expect(batch.files[1].mcqCount).toBe(80);
      expect(batch.entries).toHaveLength(100);

      const ids = new Set(batch.entries.map((e) => e.item.id));
      expect(ids.size).toBe(100);

      const mergedDoc = createEmptyTestDocument();
      mergedDoc.items = batch.entries.map((e) => e.item);

      const serialized = serializeTstXml(mergedDoc);
      const reparsed = parseTstXml(serialized);
      expect(reparsed.items).toHaveLength(100);
      expect(reparsed.items[0].type).toBe('ShortAnswer');
      expect(reparsed.items[20].type).toBe('MultipleChoice');
    }
  );
});
