import type { TestDocument } from './types';

export const DEFAULT_MAX_HISTORY_ENTRIES = 100;
export const DEFAULT_COALESCE_WINDOW_MS = 800;
export const RECOVERY_DRAFT_STORAGE_KEY = 'freetst.recoveryDraft.v1';

export interface HistoryState<T = TestDocument> {
  past: T[];
  present: T;
  future: T[];
  maxEntries: number;
  lastCoalesceKey: string | null;
  lastPushedAt: number;
}

export interface PushHistoryOptions {
  /**
   * Optional key identifying a continuous editing target (e.g. `item:abc:stem`).
   * Consecutive pushes with the same non-empty key within `coalesceMs` merge into
   * the current undo step instead of pushing a new snapshot.
   */
  coalesceKey?: string;
  /** Coalescing time window in milliseconds (default: 800). */
  coalesceMs?: number;
  /** Optional timestamp override in ms (defaults to `Date.now()`). */
  now?: number;
}

export interface RecoveryDraft {
  doc: TestDocument;
  fileName: string;
  filePath: string | null;
  savedAt: number;
}

/**
 * Creates a fresh undo/redo history state with the given initial document.
 */
export function createHistoryState<T = TestDocument>(
  initial: T,
  maxEntries = DEFAULT_MAX_HISTORY_ENTRIES
): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxEntries: Math.max(1, Math.floor(maxEntries)),
    lastCoalesceKey: null,
    lastPushedAt: 0,
  };
}

/**
 * Pushes a new document snapshot onto the history stack, clearing redo history.
 * When `options.coalesceKey` matches the previous push within `coalesceMs` (default 800ms),
 * the edit merges into the active undo step so rapid typing produces a single undo entry.
 */
export function pushHistory<T = TestDocument>(
  state: HistoryState<T>,
  next: T,
  options?: PushHistoryOptions
): HistoryState<T> {
  if (next === state.present) {
    return state;
  }

  const now = options?.now ?? Date.now();
  const coalesceKey = options?.coalesceKey?.trim() ? options.coalesceKey.trim() : null;
  const coalesceMs = options?.coalesceMs ?? DEFAULT_COALESCE_WINDOW_MS;

  const elapsed = now - state.lastPushedAt;
  const shouldCoalesce =
    coalesceKey !== null &&
    state.lastCoalesceKey === coalesceKey &&
    state.past.length > 0 &&
    elapsed >= 0 &&
    elapsed <= coalesceMs;

  if (shouldCoalesce) {
    return {
      ...state,
      present: next,
      future: [],
      lastCoalesceKey: coalesceKey,
      lastPushedAt: now,
    };
  }

  const nextPast = [...state.past, state.present];
  if (nextPast.length > state.maxEntries) {
    nextPast.splice(0, nextPast.length - state.maxEntries);
  }

  return {
    ...state,
    past: nextPast,
    present: next,
    future: [],
    lastCoalesceKey: coalesceKey,
    lastPushedAt: now,
  };
}

/**
 * Steps backward one snapshot in history.
 */
export function undoHistory<T = TestDocument>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) {
    return state;
  }

  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  const nextFuture = [state.present, ...state.future];
  if (nextFuture.length > state.maxEntries) {
    nextFuture.length = state.maxEntries;
  }

  return {
    ...state,
    past: nextPast,
    present: previous,
    future: nextFuture,
    lastCoalesceKey: null,
    lastPushedAt: 0,
  };
}

/**
 * Steps forward one snapshot in redo history.
 */
export function redoHistory<T = TestDocument>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) {
    return state;
  }

  const [next, ...restFuture] = state.future;
  const nextPast = [...state.past, state.present];
  if (nextPast.length > state.maxEntries) {
    nextPast.splice(0, nextPast.length - state.maxEntries);
  }

  return {
    ...state,
    past: nextPast,
    present: next,
    future: restFuture,
    lastCoalesceKey: null,
    lastPushedAt: 0,
  };
}

export function canUndo<T = TestDocument>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T = TestDocument>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}

/**
 * Resets history to a clean single snapshot (e.g., after opening or creating a file).
 */
export function resetHistory<T = TestDocument>(
  initial: T,
  maxEntries = DEFAULT_MAX_HISTORY_ENTRIES
): HistoryState<T> {
  return createHistoryState(initial, maxEntries);
}

/**
 * Persists a crash-recovery draft to localStorage.
 * Falls back to omitting `rawXmlSource` if the full document exceeds storage quota.
 */
export function saveRecoveryDraft(
  doc: TestDocument,
  fileName: string,
  filePath: string | null = null
): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }

  const payload: RecoveryDraft = {
    doc,
    fileName,
    filePath: filePath ?? null,
    savedAt: Date.now(),
  };

  try {
    localStorage.setItem(RECOVERY_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Retry without potentially large rawXmlSource (e.g. embedded thumbnail)
    try {
      const { rawXmlSource: _omitted, ...compactDoc } = doc;
      const compactPayload: RecoveryDraft = {
        doc: compactDoc,
        fileName,
        filePath: filePath ?? null,
        savedAt: payload.savedAt,
      };
      localStorage.setItem(RECOVERY_DRAFT_STORAGE_KEY, JSON.stringify(compactPayload));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Loads the persisted crash-recovery draft from localStorage, or null if absent/invalid.
 */
export function loadRecoveryDraft(): RecoveryDraft | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }

  try {
    const raw = localStorage.getItem(RECOVERY_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecoveryDraft>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.doc ||
      typeof parsed.doc !== 'object' ||
      !Array.isArray(parsed.doc.items) ||
      typeof parsed.fileName !== 'string' ||
      typeof parsed.savedAt !== 'number'
    ) {
      return null;
    }
    return {
      doc: parsed.doc,
      fileName: parsed.fileName,
      filePath: typeof parsed.filePath === 'string' ? parsed.filePath : null,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Removes any persisted crash-recovery draft from localStorage.
 */
export function clearRecoveryDraft(): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.removeItem(RECOVERY_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
