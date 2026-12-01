import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { plainTextToRtf, rtfToPlainText } from './rtf';
import { argbIntToHex, createEmptyTestDocument, hexToArgbInt, parseTstXml } from './tstParser';
import { serializeTstXml } from './tstSerializer';
import type { MultipleChoiceItem, ShortAnswerItem } from './types';

const SAQ_FILE =
  'E:\\Schoolhouse Alt\\Advances in Hemodialysis TDIA4083 8th Semester 20 SAQs Paper A.tst';
const MCQ_FILE =
  'E:\\Schoolhouse Alt\\Advances in Hemodialysis TDIA4083 8th Semester 80 MCQs Paper A.tst';

describe('rtf utilities', () => {
  it('round-trips plain text, special chars, newlines, and Unicode', () => {
    const input = 'Line 1 with {braces} & \\backslash\nLine 2 with μg/dL and ≥ 135/85 mmHg';
    const rtf = plainTextToRtf(input);
    expect(rtf).toContain('{\\rtf1\\ansi');
    expect(rtf).toContain('Calibri;');
    expect(rtf).toContain('\\{braces\\}');
    expect(rtf).toContain('\\\\backslash');
    expect(rtf).toContain('\\par');
    expect(rtf).toContain('\\u956?'); // μ
    expect(rtf).toContain('\\u8805?'); // ≥

    const plain = rtfToPlainText(rtf);
    expect(plain).toBe(input);
  });

  it('decodes real Schoolhouse Riched20 RTF', () => {
    const sample =
      '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat\\deflang1033{\\fonttbl{\\f0\\fnil Calibri;}}\r\n' +
      '{\\*\\generator Riched20 10.0.26100}\\viewkind4\\uc1 \r\n' +
      '\\pard\\f0\\fs24 Beta-blockers. They prevent reflex tachycardia.\\par\r\n' +
      '}\r\n';
    expect(rtfToPlainText(sample)).toBe('Beta-blockers. They prevent reflex tachycardia.');
  });
});

describe('color conversion', () => {
  it('converts signed ARGB ints to hex and back', () => {
    expect(argbIntToHex('-65536')).toBe('#ff0000');
    expect(argbIntToHex('-16777216')).toBe('#000000');
    expect(hexToArgbInt('#ff0000')).toBe(-65536);
    expect(hexToArgbInt('#000000')).toBe(-16777216);
  });
});

describe.runIf(existsSync(SAQ_FILE))('SAQ .tst file (20 ShortAnswer items)', () => {
  it('parses all 20 ShortAnswer items and document options accurately', () => {
    const rawXml = readFileSync(SAQ_FILE, 'utf8');
    const doc = parseTstXml(rawXml);
    expect(doc.rawXmlSource).toBe(rawXml);
    expect(doc.info.application).toBe('Schoolhouse Test 6');
    expect(doc.info.versionMajor).toBe(6);
    expect(doc.testOptions.serialNumber).toBe('372861961');
    expect(doc.documentOptions.columns).toBe(1);
    expect(doc.documentOptions.showMarks).toBe(true);
    expect(doc.documentOptions.answerLinesVisible).toBe(true);
    expect(doc.documentOptions.keyTextColor).toBe('#ff0000');
    expect(doc.documentOptions.pageSettings.paperSizeKind).toBe('Letter');
    expect(doc.documentOptions.pageSettings.paperWidth).toBe(850);
    expect(doc.documentOptions.pageSettings.paperHeight).toBe(1100);
    expect(doc.documentOptions.header.field1).toBe('Test');
    expect(doc.documentOptions.footer.field3).toBe('page <p>');
    expect(doc.documentOptions.titleGroup.title).toBe('Test');
    expect(doc.solutionOptions.notesLeader).toBe('Notes:');

    expect(doc.items).toHaveLength(20);
    expect(doc.items.every((item) => item.type === 'ShortAnswer')).toBe(true);

    const first = doc.items[0] as ShortAnswerItem;
    expect(first.id).toBe('ff5d8300-1cd9-4787-8afd-f99293213041');
    expect(first.stem).toBe('What are the common clinical signs and symptoms of air embolism?');
    expect(first.answer).toBe(
      'Sudden shortness of breath, coughing, chest pain, cyanosis and hypotension'
    );
    expect(first.autoLines).toBe(true);
    expect(first.marks).toBe(1);
    expect(first.rawProperties?.MyTypeAndCount?.value).toBe('Short Answer  1/20');
  });

  it('performs lossless two-way round-trip preserving untouched sections and updating edits', () => {
    const rawXml = readFileSync(SAQ_FILE, 'utf8');
    const doc = parseTstXml(rawXml);
    const first = doc.items[0] as ShortAnswerItem;
    first.stem = 'Updated SAQ stem: list signs of air embolism?';
    first.answer = 'Dyspnea, chest pain, cyanosis, hypotension.';
    doc.documentOptions.columns = 2;
    doc.documentOptions.keyTextColor = '#cc0000';
    // Remove last item to verify derived counters recalculate to /19
    doc.items.pop();

    const serialized = serializeTstXml(doc);
    expect(serialized.charCodeAt(0)).toBe(0xfeff);
    expect(serialized).toContain('<?xml version="1.0" encoding="utf-8"?>');
    expect(serialized).toContain('<Test xmlns="http://www.schoolhousetech.com">');
    expect(serialized).toContain('<Thumbnail>');
    expect(serialized).toContain('<AnswerSheetZGOptions>');
    expect(serialized).toContain('<DefaultFonts>');

    const reparsed = parseTstXml(serialized);
    expect(reparsed.items).toHaveLength(19);
    expect(reparsed.documentOptions.columns).toBe(2);
    expect(reparsed.documentOptions.keyTextColor).toBe('#cc0000');

    const reparsedFirst = reparsed.items[0] as ShortAnswerItem;
    expect(reparsedFirst.stem).toBe('Updated SAQ stem: list signs of air embolism?');
    expect(reparsedFirst.answer).toBe('Dyspnea, chest pain, cyanosis, hypotension.');
    expect(rtfToPlainText(reparsedFirst.stemRtf ?? '')).toBe(reparsedFirst.stem);
    expect(rtfToPlainText(reparsedFirst.answerRtf ?? '')).toBe(reparsedFirst.answer);
    expect(reparsedFirst.rawProperties?.MyTypeCountOfTotal?.value).toBe('1/19');
    expect(reparsedFirst.rawProperties?.MyTypeAndCount?.value).toBe('Short Answer  1/19');

    const reparsedLast = reparsed.items[18] as ShortAnswerItem;
    expect(reparsedLast.rawProperties?.Index?.value).toBe('18');
    expect(reparsedLast.rawProperties?.ItemIndex?.value).toBe('19');
    expect(reparsedLast.rawProperties?.QuestionNumber?.value).toBe('19');
    expect(reparsedLast.rawProperties?.MyQuestionCountOfTotal?.value).toBe('19/19');
  });
});

describe.runIf(existsSync(MCQ_FILE))('MCQ .tst file (80 MultipleChoice items)', () => {
  it('parses all 80 MultipleChoice items and choices accurately', () => {
    const rawXml = readFileSync(MCQ_FILE, 'utf8');
    const doc = parseTstXml(rawXml);
    expect(doc.items).toHaveLength(80);
    expect(doc.items.every((item) => item.type === 'MultipleChoice')).toBe(true);
    expect(doc.documentOptions.mcColumns).toBe(2);

    const q4 = doc.items[3] as MultipleChoiceItem;
    expect(q4.id).toBe('f8ddef9d-d521-452d-a8d8-80d8a99fa57f');
    expect(q4.stem).toContain('silicon nanopore hemofilter');
    expect(q4.numberOfChoicesColumns).toBe(2);
    expect(q4.choices).toHaveLength(4);
    expect(q4.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(q4.choices[3].isCorrect).toBe(true);
    expect(q4.choices[3].text).toBe('Native arterial blood pressure.');
  });

  it('performs lossless two-way round-trip with choice edits', () => {
    const rawXml = readFileSync(MCQ_FILE, 'utf8');
    const doc = parseTstXml(rawXml);
    const q4 = doc.items[3] as MultipleChoiceItem;
    q4.choices[0].text = 'Edited distractor A';
    q4.choices[0].isCorrect = true;
    q4.choices[3].isCorrect = false;

    const serialized = serializeTstXml(doc);
    expect(serialized.charCodeAt(0)).toBe(0xfeff);
    expect(serialized).toContain('<Thumbnail>');
    expect(serialized).toContain('<AnswerSheetZGOptions>');
    expect(serialized).toContain('<DefaultFonts>');

    const reparsed = parseTstXml(serialized);
    expect(reparsed.items).toHaveLength(80);

    const rq4 = reparsed.items[3] as MultipleChoiceItem;
    expect(rq4.choices[0].text).toBe('Edited distractor A');
    expect(rq4.choices[0].isCorrect).toBe(true);
    expect(rq4.choices[3].isCorrect).toBe(false);
    expect(rtfToPlainText(rq4.choices[0].rtf ?? '')).toBe('Edited distractor A');
    expect(rq4.rawProperties?.NumberOfActiveItems?.value).toBe('4');
    expect(rq4.rawProperties?.MyTypeAndCount?.value).toBe('Multiple Choice  4/80');
  });
});

describe('fresh document serialization', () => {
  it('serializes and reparses a newly created empty document with mixed items', () => {
    const doc = createEmptyTestDocument();
    doc.items.push(
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'MultipleChoice',
        stem: 'Which ion is primarily intracellular?',
        choices: [
          { id: 'c1', text: 'Sodium', isCorrect: false, locked: false, active: 0 },
          { id: 'c2', text: 'Potassium', isCorrect: true, locked: false, active: 0 },
        ],
        numberOfChoicesColumns: 1,
        randomActivation: false,
        randomActivationLimit: 4,
        marks: 1,
        isActive: true,
        isSample: false,
        keepTogether: true,
        notes: '',
        level: '------',
        category: '------',
        group: '------',
        originalIndex: 0,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        type: 'ShortAnswer',
        stem: 'Define ultrafiltration.',
        answer: 'Convective movement of water across a semipermeable membrane.',
        autoLines: true,
        extraLines: 0,
        marks: 2,
        isActive: true,
        isSample: false,
        keepTogether: true,
        notes: 'Key concept',
        level: '------',
        category: '------',
        group: '------',
        originalIndex: 1,
      }
    );

    const xml = serializeTstXml(doc);
    expect(xml.charCodeAt(0)).toBe(0xfeff);
    const reparsed = parseTstXml(xml);
    expect(reparsed.items).toHaveLength(2);
    expect(reparsed.items[0].type).toBe('MultipleChoice');
    expect(reparsed.items[1].type).toBe('ShortAnswer');
    expect((reparsed.items[1] as ShortAnswerItem).answer).toBe(
      'Convective movement of water across a semipermeable membrane.'
    );
  });
});
