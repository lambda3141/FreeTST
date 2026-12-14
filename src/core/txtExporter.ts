import type { DocumentOptions, QuestionItem } from './types';

export interface TxtExportOptions {
  scope?: 'active' | 'all';
  includeAnswers?: boolean;
  includeNumbers?: boolean;
  includeNotes?: boolean;
  mcLettering?: DocumentOptions['mcLettering'];
  lineEnding?: '\r\n' | '\n';
}

function normalizeLineEndings(text: string, eol: '\r\n' | '\n'): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, eol);
}

function formatChoiceLabel(idx: number, lettering: DocumentOptions['mcLettering']): string {
  if (lettering === 'LowerAlpha') return String.fromCharCode(97 + idx);
  if (lettering === 'Numeric') return String(idx + 1);
  return String.fromCharCode(65 + idx);
}

export function suggestTxtFilename(currentFileName: string): string {
  const trimmed = currentFileName.trim();
  if (!trimmed) return 'Untitled.txt';
  if (/\.tst$/i.test(trimmed)) {
    return trimmed.replace(/\.tst$/i, '.txt');
  }
  if (/\.txt$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}.txt`;
}

export function exportQuestionsToTxt(
  items: QuestionItem[],
  options?: TxtExportOptions
): string {
  const scope = options?.scope ?? 'active';
  const includeAnswers = options?.includeAnswers ?? true;
  const includeNumbers = options?.includeNumbers ?? true;
  const includeNotes = options?.includeNotes ?? false;
  const mcLettering = options?.mcLettering ?? 'UpperAlpha';
  const eol = options?.lineEnding ?? '\r\n';

  const selected = scope === 'active' ? items.filter((it) => it.isActive) : items;
  const blocks: string[] = [];

  for (let i = 0; i < selected.length; i++) {
    const item = selected[i];
    const num = i + 1;
    const stemBody = normalizeLineEndings(item.stem.trim(), eol);
    const stemLine = includeNumbers ? `${num}. ${stemBody}` : stemBody;

    if (item.type === 'MultipleChoice') {
      const lines: string[] = [stemLine];
      const correctLabels: string[] = [];

      item.choices.forEach((choice, cIdx) => {
        const label = formatChoiceLabel(cIdx, mcLettering);
        const choiceText = normalizeLineEndings(choice.text.trim(), eol);
        lines.push(`${label}. ${choiceText}`);
        if (choice.isCorrect) {
          correctLabels.push(mcLettering === 'LowerAlpha' ? label.toUpperCase() : label);
        }
      });

      if (includeAnswers && correctLabels.length > 0) {
        lines.push(`Answer: ${correctLabels.join(', ')}`);
      }

      if (includeNotes && item.notes.trim()) {
        lines.push(`Notes: ${normalizeLineEndings(item.notes.trim(), eol)}`);
      }

      blocks.push(lines.join(eol));
    } else {
      const parts: string[] = [stemLine];

      if (includeAnswers) {
        const answerText = normalizeLineEndings(item.answer.trim(), eol);
        if (answerText) {
          parts.push(`Model answer:${eol}${answerText}`);
        } else {
          parts.push('Model answer:');
        }
      }

      if (includeNotes && item.notes.trim()) {
        parts.push(`Notes: ${normalizeLineEndings(item.notes.trim(), eol)}`);
      }

      blocks.push(parts.join(`${eol}${eol}`));
    }
  }

  return blocks.join(`${eol}${eol}`);
}
