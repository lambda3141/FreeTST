import type { QuestionItem, TestDocument } from './types';

export interface MoodleGiftExportOptions {
  scope?: 'active' | 'all';
  includeCategories?: boolean;
  includeFeedbackNotes?: boolean;
}

export interface QtiXmlExportOptions {
  scope?: 'active' | 'all';
  title?: string;
}

export interface OmrCsvExportOptions {
  scope?: 'active' | 'all';
  preset?: 'standard' | 'zipgrade';
}

function selectItems(doc: TestDocument, scope: 'active' | 'all' = 'active'): QuestionItem[] {
  return scope === 'active' ? doc.items.filter((it) => it.isActive) : doc.items;
}

function cleanMetadataValue(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (!trimmed || /^-+$/.test(trimmed)) return '';
  return trimmed;
}

/**
 * Escapes Moodle GIFT special characters: \, ~, =, #, {, }, :
 * Also encodes newlines as literal \n so multi-line text stays within one GIFT record.
 */
export function escapeGiftText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\\~=#{}:]/g, (ch) => `\\${ch}`)
    .replace(/\n/g, '\\n');
}

function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeIdToken(text: string, fallback: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `ID_${cleaned}`;
}

/**
 * Suggests a clean export filename preserving the base name and appending an optional suffix + extension.
 */
export function suggestExportFilename(
  currentFileName: string,
  ext: string,
  suffix?: string
): string {
  const cleanExt = ext.trim().replace(/^\.+/, '') || 'txt';
  const trimmed = currentFileName.trim();
  const base = trimmed
    ? trimmed.replace(/\.(tst|txt|docx|gift|xml|csv|qti)$/i, '').trim() || 'Untitled'
    : 'Untitled';
  const cleanSuffix = (suffix || '').trim();
  return cleanSuffix ? `${base} - ${cleanSuffix}.${cleanExt}` : `${base}.${cleanExt}`;
}

/**
 * Exports a TestDocument to Moodle GIFT format.
 */
export function exportToMoodleGift(
  doc: TestDocument,
  options?: MoodleGiftExportOptions
): string {
  const scope = options?.scope ?? 'active';
  const includeCategories = options?.includeCategories ?? true;
  const includeFeedbackNotes = options?.includeFeedbackNotes ?? true;
  const items = selectItems(doc, scope);

  if (items.length === 0) return '';

  const blocks: string[] = [];
  const title = doc.documentOptions.titleGroup.title?.trim();
  if (title) {
    blocks.push(`// Exported from FreeTST: ${title.replace(/[\r\n]+/g, ' ')}`);
  }

  let currentCategory: string | null = null;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const qLabel = `Q${i + 1}`;

    if (includeCategories) {
      const cat = cleanMetadataValue(item.category).replace(/[\r\n]+/g, ' ');
      if (cat && cat !== currentCategory) {
        blocks.push(`$CATEGORY: ${cat}`);
        currentCategory = cat;
      } else if (!cat && currentCategory) {
        blocks.push('$CATEGORY: Default');
        currentCategory = '';
      }
    }

    const escapedStem = escapeGiftText(item.stem.trim());
    const notesText = includeFeedbackNotes ? item.notes.trim() : '';

    if (item.type === 'MultipleChoice') {
      const lines: string[] = [`::${qLabel}:: ${escapedStem} {`];
      for (const choice of item.choices) {
        const prefix = choice.isCorrect ? '=' : '~';
        lines.push(`${prefix}${escapeGiftText(choice.text.trim())}`);
      }
      if (notesText) {
        lines.push(`####${escapeGiftText(notesText)}`);
      }
      lines.push('}');
      blocks.push(lines.join('\n'));
    } else {
      const answer = item.answer.trim();
      const lines: string[] = [`::${qLabel}:: ${escapedStem} {`];
      if (answer) {
        lines.push(`=${escapeGiftText(answer)}`);
      }
      if (notesText) {
        lines.push(`####${escapeGiftText(notesText)}`);
      }
      lines.push('}');
      blocks.push(lines.join('\n'));
    }
  }

  return blocks.join('\n\n') + '\n';
}

function buildQtiParagraphs(text: string, indent: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return `${indent}<p></p>`;
  return normalized
    .split('\n')
    .map((line) => `${indent}<p>${escapeXml(line)}</p>`)
    .join('\n');
}

/**
 * Exports a TestDocument to a clean IMS QTI 2.1 XML assessment package.
 */
export function exportToQtiXml(doc: TestDocument, options?: QtiXmlExportOptions): string {
  const scope = options?.scope ?? 'active';
  const items = selectItems(doc, scope);
  const title = (options?.title ?? doc.documentOptions.titleGroup.title ?? '').trim() || 'FreeTST Assessment';
  const testId = sanitizeIdToken(title, 'FREETST_ASSESSMENT');

  const itemRefsXml = items
    .map((_, idx) => `        <assessmentItemRef identifier="Q${idx + 1}" href="#Q${idx + 1}"/>`)
    .join('\n');

  const itemsXml = items
    .map((item, idx) => {
      const qId = `Q${idx + 1}`;
      const qTitle = `Question ${idx + 1}`;
      const notes = item.notes.trim();
      const rubricXml = notes
        ? `\n        <rubricBlock view="scorer">\n${buildQtiParagraphs(notes, '          ')}\n        </rubricBlock>`
        : '';

      if (item.type === 'MultipleChoice') {
        const correctIds: string[] = [];
        const choicesXml = item.choices
          .map((choice, cIdx) => {
            const choiceId =
              cIdx < 26 ? `CHOICE_${String.fromCharCode(65 + cIdx)}` : `CHOICE_${cIdx + 1}`;
            if (choice.isCorrect) correctIds.push(choiceId);
            return `          <simpleChoice identifier="${choiceId}" fixed="${choice.locked ? 'true' : 'false'}">${escapeXml(choice.text.trim())}</simpleChoice>`;
          })
          .join('\n');

        const cardinality = correctIds.length > 1 ? 'multiple' : 'single';
        const maxChoices = Math.max(1, correctIds.length);
        const correctValuesXml =
          correctIds.length > 0
            ? `\n        <correctResponse>\n${correctIds
                .map((id) => `          <value>${id}</value>`)
                .join('\n')}\n        </correctResponse>`
            : '';

        return [
          `    <assessmentItem identifier="${qId}" title="${escapeXml(qTitle)}" adaptive="false" timeDependent="false">`,
          `      <responseDeclaration identifier="RESPONSE" cardinality="${cardinality}" baseType="identifier">${correctValuesXml}`,
          `      </responseDeclaration>`,
          `      <outcomeDeclaration identifier="SCORE" cardinality="single" baseType="float">`,
          `        <defaultValue><value>0</value></defaultValue>`,
          `      </outcomeDeclaration>`,
          `      <outcomeDeclaration identifier="MAXSCORE" cardinality="single" baseType="float">`,
          `        <defaultValue><value>${item.marks}</value></defaultValue>`,
          `      </outcomeDeclaration>`,
          `      <itemBody>`,
          buildQtiParagraphs(item.stem, '        '),
          `        <choiceInteraction responseIdentifier="RESPONSE" shuffle="false" maxChoices="${maxChoices}">`,
          choicesXml,
          `        </choiceInteraction>${rubricXml}`,
          `      </itemBody>`,
          `      <responseProcessing template="http://www.imsglobal.org/question/qti_v2p1/rptemplates/match_correct"/>`,
          `    </assessmentItem>`,
        ].join('\n');
      } else {
        const answer = item.answer.trim();
        const expectedLines = Math.max(
          2,
          (item.autoLines
            ? Math.max(2, answer.split(/\r?\n/).filter((l) => l.trim().length > 0).length + 1)
            : 2) + Math.max(0, item.extraLines || 0)
        );
        const correctResponseXml = answer
          ? `\n        <correctResponse>\n          <value>${escapeXml(answer)}</value>\n        </correctResponse>`
          : '';

        return [
          `    <assessmentItem identifier="${qId}" title="${escapeXml(qTitle)}" adaptive="false" timeDependent="false">`,
          `      <responseDeclaration identifier="RESPONSE" cardinality="single" baseType="string">${correctResponseXml}`,
          `      </responseDeclaration>`,
          `      <outcomeDeclaration identifier="SCORE" cardinality="single" baseType="float">`,
          `        <defaultValue><value>0</value></defaultValue>`,
          `      </outcomeDeclaration>`,
          `      <outcomeDeclaration identifier="MAXSCORE" cardinality="single" baseType="float">`,
          `        <defaultValue><value>${item.marks}</value></defaultValue>`,
          `      </outcomeDeclaration>`,
          `      <itemBody>`,
          buildQtiParagraphs(item.stem, '        '),
          `        <extendedTextInteraction responseIdentifier="RESPONSE" expectedLines="${expectedLines}"/>${rubricXml}`,
          `      </itemBody>`,
          `    </assessmentItem>`,
        ].join('\n');
      }
    })
    .join('\n');

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<qti-assessment-package xmlns="http://www.imsglobal.org/xsd/imsqti_v2p1" version="2.1">`,
    `  <assessmentTest identifier="${escapeXml(testId)}" title="${escapeXml(title)}">`,
    `    <outcomeDeclaration identifier="SCORE" cardinality="single" baseType="float">`,
    `      <defaultValue><value>0</value></defaultValue>`,
    `    </outcomeDeclaration>`,
    `    <testPart identifier="PART_1" navigationMode="linear" submissionMode="individual">`,
    `      <assessmentSection identifier="SECTION_1" title="${escapeXml(title)}" visible="true">`,
    itemRefsXml,
    `      </assessmentSection>`,
    `    </testPart>`,
    `  </assessmentTest>`,
    `  <assessmentItems>`,
    itemsXml,
    `  </assessmentItems>`,
    `</qti-assessment-package>`,
    '',
  ].join('\n');
}

/**
 * Exports an answer key spreadsheet as RFC-4180 CSV in either Standard or ZipGrade OMR format.
 */
export function exportToOmrKeyCsv(doc: TestDocument, options?: OmrCsvExportOptions): string {
  const scope = options?.scope ?? 'active';
  const preset = options?.preset ?? 'standard';
  const items = selectItems(doc, scope);

  const rows: string[] = [];

  if (preset === 'zipgrade') {
    rows.push('Question,Key,Points');
    let mcqNum = 0;
    const saqRows: string[] = [];

    items.forEach((item, idx) => {
      if (item.type === 'MultipleChoice') {
        mcqNum += 1;
        const letters = item.choices
          .map((c, cIdx) => (c.isCorrect ? String.fromCharCode(65 + cIdx) : null))
          .filter((v): v is string => v !== null);
        // ZipGrade expects uppercase A-E (join multiple correct letters cleanly without spaces)
        const keyVal = letters.join('');
        rows.push([mcqNum, keyVal, item.marks].map(escapeCsvCell).join(','));
      } else {
        saqRows.push(
          [`SAQ (Q${idx + 1})`, 'SAQ', item.marks].map(escapeCsvCell).join(',')
        );
      }
    });

    rows.push(...saqRows);
    return rows.join('\r\n') + '\r\n';
  }

  // Standard Key Sheet CSV
  rows.push('Question,Type,AnswerLetter,AnswerText,Marks,Category,Level,Group,Notes');

  items.forEach((item, idx) => {
    const qNum = idx + 1;
    const category = cleanMetadataValue(item.category);
    const level = cleanMetadataValue(item.level);
    const group = cleanMetadataValue(item.group);
    const notes = item.notes.trim();

    if (item.type === 'MultipleChoice') {
      const correctEntries = item.choices
        .map((c, cIdx) => ({ letter: String.fromCharCode(65 + cIdx), text: c.text.trim(), isCorrect: c.isCorrect }))
        .filter((e) => e.isCorrect);

      const answerLetter = correctEntries.map((e) => e.letter).join(', ');
      const answerText = correctEntries.map((e) => e.text).join(' | ');

      rows.push(
        [qNum, 'MCQ', answerLetter, answerText, item.marks, category, level, group, notes]
          .map(escapeCsvCell)
          .join(',')
      );
    } else {
      rows.push(
        [qNum, 'SAQ', '', item.answer.trim(), item.marks, category, level, group, notes]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  });

  return rows.join('\r\n') + '\r\n';
}
