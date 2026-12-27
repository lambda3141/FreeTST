import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  clearRecoveryDraft,
  createHistoryState,
  loadRecoveryDraft,
  pushHistory,
  RECOVERY_DRAFT_STORAGE_KEY,
  redoHistory,
  resetHistory,
  saveRecoveryDraft,
  undoHistory,
} from './history';
import {
  addRecentFile,
  clearRecentFiles,
  getRecentFiles,
  RECENT_FILES_STORAGE_KEY,
  removeRecentFile,
} from './recentFiles';
import { createEmptyTestDocument } from './tstParser';
import type { TestDocument } from './types';

function makeMemoryStorage(quotaChars?: number): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      if (quotaChars !== undefined && value.length > quotaChars) {
        throw new Error('QuotaExceededError');
      }
      store.set(key, value);
    },
  };
}

function withTitle(doc: TestDocument, title: string): TestDocument {
  return {
    ...doc,
    documentOptions: {
      ...doc.documentOptions,
      titleGroup: {
        ...doc.documentOptions.titleGroup,
        title,
      },
    },
  };
}

describe('history undo/redo stack', () => {
  it('supports basic push, undo, redo, canUndo, canRedo, and reset', () => {
    const doc0 = withTitle(createEmptyTestDocument(), 'Initial');
    const doc1 = withTitle(doc0, 'Edit 1');
    const doc2 = withTitle(doc1, 'Edit 2');

    let state = createHistoryState(doc0);
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);
    expect(state.present.documentOptions.titleGroup.title).toBe('Initial');

    // No-op push of identical reference does nothing
    expect(pushHistory(state, doc0)).toBe(state);

    state = pushHistory(state, doc1, { now: 1000 });
    state = pushHistory(state, doc2, { now: 1100 });
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);
    expect(state.past).toHaveLength(2);
    expect(state.present.documentOptions.titleGroup.title).toBe('Edit 2');

    state = undoHistory(state);
    expect(state.present.documentOptions.titleGroup.title).toBe('Edit 1');
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(true);

    state = undoHistory(state);
    expect(state.present.documentOptions.titleGroup.title).toBe('Initial');
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(true);

    // Undo at bottom is a no-op
    expect(undoHistory(state)).toBe(state);

    state = redoHistory(state);
    expect(state.present.documentOptions.titleGroup.title).toBe('Edit 1');

    // Pushing a new change clears future
    const doc3 = withTitle(doc1, 'Branch Edit');
    state = pushHistory(state, doc3, { now: 2000 });
    expect(canRedo(state)).toBe(false);
    expect(state.future).toHaveLength(0);
    expect(state.present.documentOptions.titleGroup.title).toBe('Branch Edit');

    // Reset clears past & future
    const fresh = resetHistory(doc0);
    expect(canUndo(fresh)).toBe(false);
    expect(canRedo(fresh)).toBe(false);
    expect(fresh.present).toBe(doc0);
  });

  it('coalesces rapid edits with the same coalesceKey within the window and splits across keys/time/discrete actions', () => {
    const doc0 = withTitle(createEmptyTestDocument(), '');
    const docA = withTitle(doc0, 'A');
    const docAB = withTitle(doc0, 'AB');
    const docABC = withTitle(doc0, 'ABC');
    const docABCD = withTitle(doc0, 'ABCD');
    const docOther = withTitle(docABCD, 'Other Field');
    const docDiscrete = withTitle(docOther, 'Discrete');

    let state = createHistoryState(doc0);
    state = pushHistory(state, docA, { coalesceKey: 'title', now: 1000 });
    state = pushHistory(state, docAB, { coalesceKey: 'title', now: 1200 });
    state = pushHistory(state, docABC, { coalesceKey: 'title', now: 1500 });

    // All three rapid keystrokes collapsed into one undo step back to doc0
    expect(state.past).toHaveLength(1);
    expect(state.past[0].documentOptions.titleGroup.title).toBe('');
    expect(state.present.documentOptions.titleGroup.title).toBe('ABC');

    // Pause > 800ms creates a new undo entry
    state = pushHistory(state, docABCD, { coalesceKey: 'title', now: 2500 });
    expect(state.past).toHaveLength(2);
    expect(state.past[1].documentOptions.titleGroup.title).toBe('ABC');

    // Switching coalesceKey immediately creates a new entry even within 800ms
    state = pushHistory(state, docOther, { coalesceKey: 'instructions', now: 2600 });
    expect(state.past).toHaveLength(3);

    // Discrete action (no coalesceKey) immediately creates a new entry
    state = pushHistory(state, docDiscrete, { now: 2650 });
    expect(state.past).toHaveLength(4);

    // Undo resets coalescing so subsequent edits with same key don't merge
    state = undoHistory(state);
    expect(state.present.documentOptions.titleGroup.title).toBe('Other Field');
    const docPostUndo = withTitle(docOther, 'After Undo');
    state = pushHistory(state, docPostUndo, { coalesceKey: 'instructions', now: 2700 });
    expect(state.past).toHaveLength(4);
    expect(state.past[3].documentOptions.titleGroup.title).toBe('Other Field');
  });

  it('caps past snapshots at maxEntries (default 100)', () => {
    const base = createEmptyTestDocument();
    let state = createHistoryState(base);
    for (let i = 1; i <= 125; i++) {
      state = pushHistory(state, withTitle(base, `Step ${i}`), { now: i * 1000 });
    }
    expect(state.past).toHaveLength(100);
    expect(state.past[0].documentOptions.titleGroup.title).toBe('Step 25');
    expect(state.present.documentOptions.titleGroup.title).toBe('Step 125');
  });
});

describe('crash-recovery localStorage helpers', () => {
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('saves, loads, and clears recovery drafts cleanly', () => {
    expect(loadRecoveryDraft()).toBeNull();

    const doc = withTitle(createEmptyTestDocument(), 'Midterm Exam');
    const ok = saveRecoveryDraft(doc, 'Midterm.tst', 'E:\\Exams\\Midterm.tst');
    expect(ok).toBe(true);

    const loaded = loadRecoveryDraft();
    expect(loaded).not.toBeNull();
    expect(loaded?.fileName).toBe('Midterm.tst');
    expect(loaded?.filePath).toBe('E:\\Exams\\Midterm.tst');
    expect(loaded?.doc.documentOptions.titleGroup.title).toBe('Midterm Exam');
    expect(typeof loaded?.savedAt).toBe('number');

    clearRecoveryDraft();
    expect(loadRecoveryDraft()).toBeNull();
  });

  it('falls back to omitting huge rawXmlSource when localStorage quota is tight', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeMemoryStorage(4000),
      configurable: true,
      writable: true,
    });

    const doc = withTitle(createEmptyTestDocument(), 'Large Draft');
    doc.rawXmlSource = 'x'.repeat(10000);

    expect(saveRecoveryDraft(doc, 'Large.tst', null)).toBe(true);
    const loaded = loadRecoveryDraft();
    expect(loaded).not.toBeNull();
    expect(loaded?.doc.documentOptions.titleGroup.title).toBe('Large Draft');
    expect(loaded?.doc.rawXmlSource).toBeUndefined();
  });

  it('returns null on corrupted JSON in localStorage', () => {
    localStorage.setItem(RECOVERY_DRAFT_STORAGE_KEY, '{not valid json');
    expect(loadRecoveryDraft()).toBeNull();
  });
});

describe('recentFiles localStorage helpers', () => {
  const originalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: makeMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('dedupes case-insensitively on Windows paths, caps at 10, removes, and clears', () => {
    expect(getRecentFiles()).toEqual([]);

    addRecentFile('E:\\Work\\Exam1.tst', 'Exam1.tst');
    addRecentFile('E:\\Work\\Exam2.tst', 'Exam2.tst');
    // Re-add Exam1 with different casing & slashes — should move to top and dedupe
    addRecentFile('e:/work/exam1.tst', 'Exam1.tst');

    let list = getRecentFiles();
    expect(list).toHaveLength(2);
    expect(list[0].path).toBe('e:/work/exam1.tst');
    expect(list[1].path).toBe('E:\\Work\\Exam2.tst');

    // Add 12 more distinct files -> capped at 10
    for (let i = 3; i <= 14; i++) {
      addRecentFile(`E:\\Work\\Exam${i}.tst`, `Exam${i}.tst`);
    }
    list = getRecentFiles();
    expect(list).toHaveLength(10);
    expect(list[0].name).toBe('Exam14.tst');
    expect(list[9].name).toBe('Exam5.tst');

    // Case-insensitive removal
    removeRecentFile('e:\\work\\EXAM14.TST');
    list = getRecentFiles();
    expect(list).toHaveLength(9);
    expect(list[0].name).toBe('Exam13.tst');

    clearRecentFiles();
    expect(getRecentFiles()).toEqual([]);
  });

  it('handles corrupted localStorage safely', () => {
    localStorage.setItem(RECENT_FILES_STORAGE_KEY, 'not-json');
    expect(getRecentFiles()).toEqual([]);
  });
});
