import type { TestDocument } from './types';

export function serializeTstXml(_doc: TestDocument): string {
  return '\uFEFF<?xml version="1.0" encoding="utf-8"?>\n<Test xmlns="http://www.schoolhousetech.com" />';
}
