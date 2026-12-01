import type { TxtImportFormat, TxtImportResult } from './types';

export function detectTxtFormat(_text: string): 'mcq' | 'saq' {
  return 'mcq';
}

export function importTxtQuestions(
  _text: string,
  _options?: { format?: TxtImportFormat; defaultMarks?: number }
): TxtImportResult {
  return { detectedFormat: 'mcq', items: [], warnings: [] };
}
