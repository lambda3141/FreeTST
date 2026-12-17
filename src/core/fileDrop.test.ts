import { describe, expect, it } from 'vitest';
import {
  classifyDroppedBrowserFiles,
  classifyDroppedPaths,
  deriveTstFileNameFromTxt,
  getFileBasename,
  getSupportedDropKind,
} from './fileDrop';

describe('fileDrop helpers', () => {
  it('extracts basenames from Windows and POSIX paths', () => {
    expect(getFileBasename('E:\\Schoolhouse Alt\\Paper A.tst')).toBe('Paper A.tst');
    expect(getFileBasename('/tmp/tests/quiz.txt')).toBe('quiz.txt');
    expect(getFileBasename('simple.tst')).toBe('simple.tst');
  });

  it('detects supported extensions case-insensitively', () => {
    expect(getSupportedDropKind('exam.tst')).toBe('tst');
    expect(getSupportedDropKind('EXAM.TST')).toBe('tst');
    expect(getSupportedDropKind('questions.txt')).toBe('txt');
    expect(getSupportedDropKind('Questions.TXT')).toBe('txt');
    expect(getSupportedDropKind('notes.docx')).toBeNull();
    expect(getSupportedDropKind('paper.pdf')).toBeNull();
  });

  it('classifies mixed dropped paths into tst, txt, and unsupported', () => {
    const res = classifyDroppedPaths([
      'C:\\Tests\\Midterm.tst',
      'C:\\Tests\\SAQs.TXT',
      'C:\\Tests\\Slides.pptx',
      'C:\\Tests\\Final.TST',
    ]);

    expect(res.supported).toHaveLength(3);
    expect(res.tstFiles.map((f) => f.name)).toEqual(['Midterm.tst', 'Final.TST']);
    expect(res.txtFiles.map((f) => f.name)).toEqual(['SAQs.TXT']);
    expect(res.unsupportedNames).toEqual(['Slides.pptx']);
    expect(res.tstFiles[0].path).toBe('C:\\Tests\\Midterm.tst');
  });

  it('classifies browser-dropped files with in-memory content', () => {
    const res = classifyDroppedBrowserFiles([
      { name: 'Quiz.txt', content: '1. Stem?\nA. One' },
      { name: 'image.png', content: 'binary' },
    ]);

    expect(res.supported).toHaveLength(1);
    expect(res.txtFiles[0]).toEqual({
      kind: 'txt',
      name: 'Quiz.txt',
      path: null,
      content: '1. Stem?\nA. One',
    });
    expect(res.unsupportedNames).toEqual(['image.png']);
  });

  it('derives a .tst filename from a .txt filename', () => {
    expect(deriveTstFileNameFromTxt('Nutrition 20 SAQs.txt')).toBe('Nutrition 20 SAQs.tst');
    expect(deriveTstFileNameFromTxt('E:\\Exams\\Midterm.TXT')).toBe('Midterm.tst');
    expect(deriveTstFileNameFromTxt('.txt')).toBe('Untitled.tst');
  });
});
