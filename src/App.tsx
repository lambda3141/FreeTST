import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnswerSheetView } from './components/AnswerSheetView';
import { DesignView } from './components/DesignView';
import { DocumentView } from './components/DocumentView';
import { DropActionModal } from './components/DropActionModal';
import { DuplicatesModal } from './components/DuplicatesModal';
import { ExportOtherModal } from './components/ExportOtherModal';
import { ExportTxtModal } from './components/ExportTxtModal';
import { FindReplaceModal } from './components/FindReplaceModal';
import { ImportTstModal } from './components/ImportTstModal';
import { ImportTxtModal } from './components/ImportTxtModal';
import { QualityModal } from './components/QualityModal';
import { RandomizeModal } from './components/RandomizeModal';
import { SolutionView } from './components/SolutionView';
import { StatusBar } from './components/StatusBar';
import { Toolbar } from './components/Toolbar';
import { fileAdapter } from './core/fileAdapter';
import {
  deriveTstFileNameFromTxt,
  getSupportedDropKind,
  type ClassifiedDrop,
  type DroppedFileEntry,
} from './core/fileDrop';
import {
  canRedo,
  canUndo,
  clearRecoveryDraft,
  createHistoryState,
  loadRecoveryDraft,
  pushHistory,
  redoHistory,
  resetHistory,
  saveRecoveryDraft,
  undoHistory,
  type HistoryState,
  type RecoveryDraft,
} from './core/history';
import { computeAnswerKeyStats } from './core/keyStats';
import { randomizeTestDocument, type ExtendedRandomizeOptions } from './core/randomizer';
import {
  addRecentFile,
  clearRecentFiles,
  getRecentFiles,
  removeRecentFile,
  type RecentFileEntry,
} from './core/recentFiles';
import { lintTestItems } from './core/sbaLinter';
import type { TstImportFileInput } from './core/tstImporter';
import { createEmptyTestDocument, parseTstXml } from './core/tstParser';
import { serializeTstXml } from './core/tstSerializer';
import { useFileDrop } from './core/useFileDrop';
import type {
  AnswerSheetOptions,
  DocumentOptions,
  MultipleChoiceItem,
  QuestionItem,
  ShortAnswerItem,
  SolutionOptions,
  TestDocument,
  ViewMode,
} from './core/types';

type ActiveModal =
  | 'dropAction'
  | 'importTxt'
  | 'importTst'
  | 'exportTxt'
  | 'exportOther'
  | 'findReplace'
  | 'randomize'
  | 'duplicates'
  | 'quality'
  | null;

type PendingImportTask =
  | { kind: 'tst'; key: number; files: TstImportFileInput[] }
  | {
      kind: 'txt';
      key: number;
      file: { name: string; content: string };
      suggestFileName?: string;
    };

async function readDroppedEntryContent(entry: DroppedFileEntry): Promise<string> {
  if (entry.content !== undefined) return entry.content;
  if (!entry.path) {
    throw new Error(`No file path available for ${entry.name}`);
  }
  const opened = await fileAdapter.readFileAtPath(entry.path);
  if (!opened) {
    throw new Error(`Could not read ${entry.name}`);
  }
  return opened.content;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createNewMcq(index: number): MultipleChoiceItem {
  return {
    id: makeId(),
    type: 'MultipleChoice',
    stem: '',
    marks: 1,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: '',
    level: '',
    category: '',
    group: '',
    originalIndex: index,
    numberOfChoicesColumns: 1,
    randomActivation: false,
    randomActivationLimit: 4,
    choices: [
      { id: makeId(), text: '', isCorrect: true, locked: false, active: 0 },
      { id: makeId(), text: '', isCorrect: false, locked: false, active: 0 },
      { id: makeId(), text: '', isCorrect: false, locked: false, active: 0 },
      { id: makeId(), text: '', isCorrect: false, locked: false, active: 0 },
    ],
  };
}

function createNewSaq(index: number): ShortAnswerItem {
  return {
    id: makeId(),
    type: 'ShortAnswer',
    stem: '',
    answer: '',
    marks: 1,
    isActive: true,
    isSample: false,
    keepTogether: true,
    notes: '',
    level: '',
    category: '',
    group: '',
    originalIndex: index,
    autoLines: true,
    extraLines: 0,
  };
}

function cloneQuestionItem(source: QuestionItem, originalIndex: number): QuestionItem {
  const newId = makeId();
  let clonedRaw: QuestionItem['rawProperties'];
  if (source.rawProperties) {
    clonedRaw = {};
    for (const [k, v] of Object.entries(source.rawProperties)) {
      if (k === 'ItemGuid') continue;
      clonedRaw[k] = { ...v };
    }
  }

  if (source.type === 'MultipleChoice') {
    return {
      ...source,
      id: newId,
      originalIndex,
      rawProperties: clonedRaw,
      choices: source.choices.map((c) => ({
        ...c,
        id: makeId(),
        rawProperties: c.rawProperties
          ? Object.fromEntries(
              Object.entries(c.rawProperties).map(([k, v]) => [k, { ...v }])
            )
          : undefined,
      })),
    };
  }

  return {
    ...source,
    id: newId,
    originalIndex,
    rawProperties: clonedRaw,
  };
}

function inferItemCoalesceKey(prev: QuestionItem, next: QuestionItem): string | undefined {
  if (prev.type !== next.type) return undefined;
  if (
    prev.isActive !== next.isActive ||
    prev.isSample !== next.isSample ||
    prev.keepTogether !== next.keepTogether ||
    prev.marks !== next.marks
  ) {
    return undefined;
  }

  const changedFields: string[] = [];
  if (prev.stem !== next.stem) {
    // Uppercase quick-fix on negative stem words -> keep discrete
    if (
      prev.stem.length === next.stem.length &&
      prev.stem.toLowerCase() === next.stem.toLowerCase()
    ) {
      return undefined;
    }
    changedFields.push('stem');
  }
  if (prev.notes !== next.notes) changedFields.push('notes');
  if (prev.category !== next.category) changedFields.push('category');
  if (prev.level !== next.level) changedFields.push('level');
  if (prev.group !== next.group) changedFields.push('group');

  if (prev.type === 'ShortAnswer' && next.type === 'ShortAnswer') {
    if (prev.autoLines !== next.autoLines || prev.extraLines !== next.extraLines) {
      return undefined;
    }
    if (prev.answer !== next.answer) changedFields.push('answer');
  } else if (prev.type === 'MultipleChoice' && next.type === 'MultipleChoice') {
    if (
      prev.numberOfChoicesColumns !== next.numberOfChoicesColumns ||
      prev.randomActivation !== next.randomActivation ||
      prev.randomActivationLimit !== next.randomActivationLimit ||
      prev.choices.length !== next.choices.length
    ) {
      return undefined;
    }
    for (let i = 0; i < prev.choices.length; i++) {
      const pc = prev.choices[i];
      const nc = next.choices[i];
      if (pc.id !== nc.id || pc.isCorrect !== nc.isCorrect || pc.locked !== nc.locked) {
        return undefined;
      }
      if (pc.text !== nc.text) {
        changedFields.push(`choice:${nc.id}`);
      }
    }
  }

  return changedFields.length === 1 ? `item:${prev.id}:${changedFields[0]}` : undefined;
}

function inferDocOptionsCoalesceKey(
  prev: DocumentOptions,
  next: DocumentOptions
): string | undefined {
  if (
    prev.columns !== next.columns ||
    prev.columnLineVisible !== next.columnLineVisible ||
    prev.showMarks !== next.showMarks ||
    prev.marksAlignment !== next.marksAlignment ||
    prev.marksFormat !== next.marksFormat ||
    prev.answerLinesVisible !== next.answerLinesVisible ||
    prev.keyTextColor !== next.keyTextColor ||
    prev.mcColumns !== next.mcColumns ||
    prev.mcLettering !== next.mcLettering ||
    prev.mcAnswerCirclesVisible !== next.mcAnswerCirclesVisible ||
    prev.fontFamily !== next.fontFamily ||
    prev.fontSizePt !== next.fontSizePt ||
    prev.pageSettings !== next.pageSettings ||
    prev.titleGroup.visible !== next.titleGroup.visible ||
    prev.titleGroup.showNameLine !== next.titleGroup.showNameLine ||
    prev.titleGroup.showDateLine !== next.titleGroup.showDateLine ||
    prev.titleGroup.showClassLine !== next.titleGroup.showClassLine ||
    prev.header.visible !== next.header.visible ||
    prev.header.startPage !== next.header.startPage ||
    prev.footer.visible !== next.footer.visible ||
    prev.footer.startPage !== next.footer.startPage
  ) {
    return undefined;
  }

  const diffs: string[] = [];
  if (prev.titleGroup.title !== next.titleGroup.title) diffs.push('doc:title');
  if (prev.titleGroup.instructions !== next.titleGroup.instructions) diffs.push('doc:instructions');
  if (prev.header.field1 !== next.header.field1) diffs.push('doc:header:1');
  if (prev.header.field2 !== next.header.field2) diffs.push('doc:header:2');
  if (prev.header.field3 !== next.header.field3) diffs.push('doc:header:3');
  if (prev.footer.field1 !== next.footer.field1) diffs.push('doc:footer:1');
  if (prev.footer.field2 !== next.footer.field2) diffs.push('doc:footer:2');
  if (prev.footer.field3 !== next.footer.field3) diffs.push('doc:footer:3');
  return diffs.length === 1 ? diffs[0] : undefined;
}

function inferAnswerSheetOptionsCoalesceKey(
  prev: AnswerSheetOptions,
  next: AnswerSheetOptions
): string | undefined {
  if (
    prev.columns !== next.columns ||
    prev.showMarks !== next.showMarks ||
    prev.showBubbles !== next.showBubbles ||
    prev.titleGroup.visible !== next.titleGroup.visible ||
    prev.titleGroup.showNameLine !== next.titleGroup.showNameLine ||
    prev.titleGroup.showDateLine !== next.titleGroup.showDateLine ||
    prev.titleGroup.showClassLine !== next.titleGroup.showClassLine ||
    prev.header.visible !== next.header.visible ||
    prev.header.startPage !== next.header.startPage ||
    prev.footer.visible !== next.footer.visible ||
    prev.footer.startPage !== next.footer.startPage
  ) {
    return undefined;
  }

  const diffs: string[] = [];
  if (prev.titleGroup.title !== next.titleGroup.title) diffs.push('as:title');
  if (prev.titleGroup.instructions !== next.titleGroup.instructions) diffs.push('as:instructions');
  if (prev.header.field1 !== next.header.field1) diffs.push('as:header:1');
  if (prev.header.field2 !== next.header.field2) diffs.push('as:header:2');
  if (prev.header.field3 !== next.header.field3) diffs.push('as:header:3');
  if (prev.footer.field1 !== next.footer.field1) diffs.push('as:footer:1');
  if (prev.footer.field2 !== next.footer.field2) diffs.push('as:footer:2');
  if (prev.footer.field3 !== next.footer.field3) diffs.push('as:footer:3');
  return diffs.length === 1 ? diffs[0] : undefined;
}

function inferSolutionOptionsCoalesceKey(
  prev: SolutionOptions,
  next: SolutionOptions
): string | undefined {
  if (
    prev.hiddenTextColor !== next.hiddenTextColor ||
    prev.hideShortAnswer !== next.hideShortAnswer ||
    prev.hideLongAnswer !== next.hideLongAnswer ||
    prev.hideMultiPartAnswer !== next.hideMultiPartAnswer ||
    prev.showNotes !== next.showNotes
  ) {
    return undefined;
  }

  const diffs: string[] = [];
  if (prev.notesLeader !== next.notesLeader) diffs.push('sol:notesLeader');
  if (prev.hiddenTextLeader !== next.hiddenTextLeader) diffs.push('sol:hiddenTextLeader');
  return diffs.length === 1 ? diffs[0] : undefined;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function replaceTextInString(
  source: string,
  findText: string,
  replaceText: string,
  matchCase: boolean
): { value: string; count: number } {
  const regex = new RegExp(escapeRegExp(findText), matchCase ? 'g' : 'gi');
  let count = 0;
  const value = source.replace(regex, () => {
    count += 1;
    return replaceText;
  });
  return { value, count };
}

function formatDraftTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return '';
  }
}

export default function App() {
  const [history, setHistory] = useState<HistoryState<TestDocument>>(() =>
    createHistoryState(createEmptyTestDocument())
  );
  const doc = history.present;

  const [filePath, setFilePath] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('Untitled.tst');
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ViewMode>('design');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAnswerKey, setShowAnswerKey] = useState<boolean>(false);
  const [isDocFullscreen, setIsDocFullscreen] = useState<boolean>(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [pendingDrop, setPendingDrop] = useState<ClassifiedDrop | null>(null);
  const [currentImportTask, setCurrentImportTask] = useState<PendingImportTask | null>(null);
  const [pendingImportQueue, setPendingImportQueue] = useState<PendingImportTask[]>([]);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => getRecentFiles());
  const [recoveryDraft, setRecoveryDraft] = useState<RecoveryDraft | null>(null);

  const importTaskSeqRef = useRef<number>(1);
  const importConfirmedRef = useRef<boolean>(false);
  const isDirtyRef = useRef<boolean>(isDirty);
  isDirtyRef.current = isDirty;
  const allowCloseRef = useRef<boolean>(false);
  const closePromptOpenRef = useRef<boolean>(false);

  const handleChangeView = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    if (mode !== 'document') {
      setIsDocFullscreen(false);
    }
  }, []);

  const mutateDoc = useCallback(
    (updater: (prev: TestDocument) => TestDocument, coalesceKey?: string) => {
      setHistory((prev) => {
        const nextDoc = updater(prev.present);
        if (nextDoc === prev.present) return prev;
        return pushHistory(prev, nextDoc, coalesceKey ? { coalesceKey } : undefined);
      });
      setIsDirty(true);
    },
    []
  );

  // Keep selectedId pointing at a valid item (e.g. after undo/redo or bulk deletion)
  useEffect(() => {
    if (selectedId && !doc.items.some((it) => it.id === selectedId)) {
      setSelectedId(doc.items[0]?.id ?? null);
    }
  }, [doc.items, selectedId]);

  const undoAvailable = canUndo(history);
  const redoAvailable = canRedo(history);

  const handleUndo = useCallback(() => {
    if (!undoAvailable) return;
    setHistory((prev) => undoHistory(prev));
    setIsDirty(true);
    setStatusMessage('Undid last change');
  }, [undoAvailable]);

  const handleRedo = useCallback(() => {
    if (!redoAvailable) return;
    setHistory((prev) => redoHistory(prev));
    setIsDirty(true);
    setStatusMessage('Redid change');
  }, [redoAvailable]);

  const loadOpenedFile = useCallback(
    (opened: { path: string | null; name: string; content: string }) => {
      try {
        const parsed = parseTstXml(opened.content);
        clearRecoveryDraft();
        setRecoveryDraft(null);
        setHistory(resetHistory(parsed));
        setFilePath(opened.path);
        setFileName(opened.name);
        setIsDirty(false);
        setSelectedId(parsed.items[0]?.id ?? null);
        if (opened.path) {
          setRecentFiles(addRecentFile(opened.path, opened.name));
        }
        const preservedCount = parsed.preservedUnknownNodes?.length ?? 0;
        const preservedNote =
          preservedCount > 0
            ? ` (${preservedCount} non-MCQ/SAQ item${preservedCount === 1 ? '' : 's'} preserved for save)`
            : '';
        setStatusMessage(`Opened ${opened.name} (${parsed.items.length} questions)${preservedNote}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setStatusMessage(`Failed to open file: ${msg}`);
      }
    },
    []
  );

  // Auto-open CLI / startup file on mount; otherwise check for crash-recovery draft
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cliPath = await fileAdapter.getCliOpenFilePath();
      if (cancelled) return;
      if (!cliPath) {
        const draft = loadRecoveryDraft();
        if (draft) {
          setRecoveryDraft(draft);
        }
        return;
      }
      try {
        const opened = await fileAdapter.readFileAtPath(cliPath);
        if (!opened || cancelled) return;
        if (getSupportedDropKind(opened.name) === 'txt') {
          const key = importTaskSeqRef.current++;
          importConfirmedRef.current = false;
          setCurrentImportTask({
            kind: 'txt',
            key,
            file: { name: opened.name, content: opened.content },
            suggestFileName: deriveTstFileNameFromTxt(opened.name),
          });
          setPendingImportQueue([]);
          setActiveModal('importTxt');
          setStatusMessage(`Loaded ${opened.name} for import`);
        } else {
          loadOpenedFile(opened);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setStatusMessage(`Failed to open file: ${msg}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadOpenedFile]);

  // Debounced crash-recovery autosave while dirty (never overwrite an unacknowledged draft)
  useEffect(() => {
    if (!isDirty || recoveryDraft !== null) return;
    const timer = window.setTimeout(() => {
      saveRecoveryDraft(doc, fileName, filePath);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [doc, fileName, filePath, isDirty, recoveryDraft]);

  // Keep OS window title synced with current test name and dirty state
  useEffect(() => {
    const title = `FreeTST - ${fileName}${isDirty ? ' *' : ''}`;
    void fileAdapter.setWindowTitle(title);
  }, [fileName, isDirty]);

  // Window close guard (native Tauri onCloseRequested + browser beforeunload)
  useEffect(() => {
    if (fileAdapter.isNative()) {
      let unlisten: (() => void) | null = null;
      let cancelled = false;

      (async () => {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window');
          const appWindow = getCurrentWindow();
          const stop = await appWindow.onCloseRequested(async (event) => {
            if (allowCloseRef.current || !isDirtyRef.current) {
              return;
            }
            event.preventDefault();
            if (closePromptOpenRef.current) return;
            closePromptOpenRef.current = true;
            try {
              const confirmed = await fileAdapter.confirmAction(
                'You have unsaved changes. Close without saving?',
                'Unsaved Changes'
              );
              if (confirmed) {
                clearRecoveryDraft();
                allowCloseRef.current = true;
                await appWindow.close();
              }
            } finally {
              closePromptOpenRef.current = false;
            }
          });

          if (cancelled) {
            stop();
          } else {
            unlisten = stop;
          }
        } catch {
          // Ignore if Tauri window API is unavailable
        }
      })();

      return () => {
        cancelled = true;
        if (unlisten) unlisten();
      };
    }

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const handleRestoreDraft = useCallback(() => {
    if (!recoveryDraft) return;
    setHistory(resetHistory(recoveryDraft.doc));
    setFileName(recoveryDraft.fileName);
    setFilePath(recoveryDraft.filePath);
    setIsDirty(true);
    setSelectedId(recoveryDraft.doc.items[0]?.id ?? null);
    setRecoveryDraft(null);
    handleChangeView('design');
    setStatusMessage(`Restored unsaved draft: ${recoveryDraft.fileName}`);
  }, [recoveryDraft, handleChangeView]);

  const handleDiscardDraft = useCallback(() => {
    clearRecoveryDraft();
    setRecoveryDraft(null);
    setStatusMessage('Discarded recovery draft');
  }, []);

  const handleDropFiles = useCallback((classified: ClassifiedDrop) => {
    if (classified.supported.length === 0) {
      setStatusMessage('Only .tst and .txt files can be dropped into FreeTST');
      return;
    }
    setPendingDrop(classified);
    setActiveModal('dropAction');
  }, []);

  const dragOverlay = useFileDrop({
    disabled: activeModal !== null,
    onDropFiles: handleDropFiles,
  });

  const handleDropImportIntoCurrent = useCallback(async () => {
    if (!pendingDrop) return;
    const drop = pendingDrop;
    setPendingDrop(null);
    setActiveModal(null);

    try {
      const tasks: PendingImportTask[] = [];

      if (drop.tstFiles.length > 0) {
        const loadedTst: TstImportFileInput[] = [];
        for (const entry of drop.tstFiles) {
          const content = await readDroppedEntryContent(entry);
          loadedTst.push({ name: entry.name, content });
        }
        tasks.push({
          kind: 'tst',
          key: importTaskSeqRef.current++,
          files: loadedTst,
        });
      }

      for (const entry of drop.txtFiles) {
        const content = await readDroppedEntryContent(entry);
        tasks.push({
          kind: 'txt',
          key: importTaskSeqRef.current++,
          file: { name: entry.name, content },
        });
      }

      if (tasks.length === 0) return;
      const [first, ...rest] = tasks;
      importConfirmedRef.current = false;
      setCurrentImportTask(first);
      setPendingImportQueue(rest);
      setActiveModal(first.kind === 'tst' ? 'importTst' : 'importTxt');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Failed to read dropped file: ${msg}`);
    }
  }, [pendingDrop]);

  const handleDropOpenInNewWindow = useCallback(async () => {
    if (!pendingDrop) return;
    const drop = pendingDrop;
    setPendingDrop(null);
    setActiveModal(null);

    let openedCount = 0;
    const errors: string[] = [];
    for (const entry of drop.supported) {
      if (!entry.path) {
        errors.push(`${entry.name} (no file path)`);
        continue;
      }
      try {
        await fileAdapter.openFileInNewWindow(entry.path);
        openedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${entry.name}: ${msg}`);
      }
    }

    if (errors.length > 0) {
      setStatusMessage(`Failed to open in new window: ${errors.join('; ')}`);
    } else if (openedCount === 1) {
      setStatusMessage(`Opened ${drop.supported[0].name} in a new window`);
    } else if (openedCount > 1) {
      setStatusMessage(`Opened ${openedCount} files in new windows`);
    }
  }, [pendingDrop]);

  const handleDropOpenInCurrentWindow = useCallback(async () => {
    if (!pendingDrop || pendingDrop.tstFiles.length !== 1) return;
    const entry = pendingDrop.tstFiles[0];
    setPendingDrop(null);
    setActiveModal(null);

    try {
      const content = await readDroppedEntryContent(entry);
      loadOpenedFile({ path: entry.path, name: entry.name, content });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Failed to open file: ${msg}`);
    }
  }, [pendingDrop, loadOpenedFile]);

  const handleCloseImportModal = useCallback(() => {
    const confirmed = importConfirmedRef.current;
    importConfirmedRef.current = false;

    if (confirmed && pendingImportQueue.length > 0) {
      const [next, ...rest] = pendingImportQueue;
      setCurrentImportTask(next);
      setPendingImportQueue(rest);
      setActiveModal(next.kind === 'tst' ? 'importTst' : 'importTxt');
      return;
    }

    setCurrentImportTask(null);
    setPendingImportQueue([]);
    setActiveModal(null);
  }, [pendingImportQueue]);

  const handleNew = useCallback(async () => {
    if (isDirty) {
      const confirmed = await fileAdapter.confirmAction(
        'You have unsaved changes. Discard them and start a new test?',
        'Unsaved Changes'
      );
      if (!confirmed) return;
    }
    const empty = createEmptyTestDocument();
    clearRecoveryDraft();
    setRecoveryDraft(null);
    setHistory(resetHistory(empty));
    setFilePath(null);
    setFileName('Untitled.tst');
    setIsDirty(false);
    setSelectedId(null);
    handleChangeView('design');
    setStatusMessage('Created new test document');
  }, [isDirty, handleChangeView]);

  const handleNewBlankWindow = useCallback(async () => {
    try {
      await fileAdapter.openNewBlankWindow();
      setStatusMessage('Opened new FreeTST window');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Failed to open new window: ${msg}`);
    }
  }, []);

  const handleOpen = useCallback(async () => {
    if (isDirty) {
      const confirmed = await fileAdapter.confirmAction(
        'You have unsaved changes. Discard them and open another test?',
        'Unsaved Changes'
      );
      if (!confirmed) return;
    }
    const opened = await fileAdapter.openTstFile();
    if (!opened) return;
    loadOpenedFile(opened);
  }, [isDirty, loadOpenedFile]);

  const handleOpenRecent = useCallback(
    async (entry: RecentFileEntry) => {
      if (isDirty) {
        const confirmed = await fileAdapter.confirmAction(
          `You have unsaved changes. Discard them and open "${entry.name}"?`,
          'Unsaved Changes'
        );
        if (!confirmed) return;
      }
      try {
        const opened = await fileAdapter.readFileAtPath(entry.path);
        if (!opened) {
          setRecentFiles(removeRecentFile(entry.path));
          setStatusMessage(`Could not open ${entry.name} (removed from recent files)`);
          return;
        }
        loadOpenedFile(opened);
      } catch (err) {
        setRecentFiles(removeRecentFile(entry.path));
        const msg = err instanceof Error ? err.message : String(err);
        setStatusMessage(`Could not open ${entry.name} (removed from recent): ${msg}`);
      }
    },
    [isDirty, loadOpenedFile]
  );

  const handleOpenRecentInNewWindow = useCallback(async (entry: RecentFileEntry) => {
    try {
      await fileAdapter.openFileInNewWindow(entry.path);
      setStatusMessage(`Opened ${entry.name} in a new window`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Failed to open ${entry.name} in new window: ${msg}`);
    }
  }, []);

  const handleClearRecentFiles = useCallback(() => {
    clearRecentFiles();
    setRecentFiles([]);
    setStatusMessage('Cleared recent files');
  }, []);

  const handleSave = useCallback(async () => {
    try {
      const xml = serializeTstXml(doc);
      const savedPath = filePath
        ? await fileAdapter.saveTstFile(xml, filePath)
        : await fileAdapter.saveTstFileAs(xml, fileName);
      if (!savedPath) return;
      const parts = savedPath.split(/[\\/]/);
      const nextName = parts[parts.length - 1] || savedPath;
      setFilePath(fileAdapter.isNative() ? savedPath : filePath);
      setFileName(nextName);
      setIsDirty(false);
      clearRecoveryDraft();
      setRecoveryDraft(null);
      if (fileAdapter.isNative()) {
        setRecentFiles(addRecentFile(savedPath, nextName));
      }
      setStatusMessage(`Saved ${savedPath}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Save failed: ${msg}`);
    }
  }, [doc, filePath, fileName]);

  const handleSaveAs = useCallback(async () => {
    try {
      const xml = serializeTstXml(doc);
      const savedPath = await fileAdapter.saveTstFileAs(xml, fileName);
      if (!savedPath) return;
      const parts = savedPath.split(/[\\/]/);
      const nextName = parts[parts.length - 1] || savedPath;
      setFilePath(fileAdapter.isNative() ? savedPath : null);
      setFileName(nextName);
      setIsDirty(false);
      clearRecoveryDraft();
      setRecoveryDraft(null);
      if (fileAdapter.isNative()) {
        setRecentFiles(addRecentFile(savedPath, nextName));
      }
      setStatusMessage(`Saved as ${savedPath}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage(`Save As failed: ${msg}`);
    }
  }, [doc, fileName]);

  const handlePrint = useCallback(() => {
    if (viewMode === 'design') {
      setViewMode('document');
      setTimeout(() => window.print(), 80);
    } else {
      window.print();
    }
  }, [viewMode]);

  const handleAddMcq = useCallback(() => {
    const newItem = createNewMcq(doc.items.length);
    mutateDoc((prev) => ({ ...prev, items: [...prev.items, newItem] }));
    setSelectedId(newItem.id);
    setViewMode('design');
  }, [doc.items.length, mutateDoc]);

  const handleAddSaq = useCallback(() => {
    const newItem = createNewSaq(doc.items.length);
    mutateDoc((prev) => ({ ...prev, items: [...prev.items, newItem] }));
    setSelectedId(newItem.id);
    setViewMode('design');
  }, [doc.items.length, mutateDoc]);

  const handleInsertItemAfter = useCallback(
    (afterId: string | null, type: 'MultipleChoice' | 'ShortAnswer') => {
      const newItem =
        type === 'MultipleChoice' ? createNewMcq(doc.items.length) : createNewSaq(doc.items.length);
      mutateDoc((prev) => {
        if (!afterId) {
          return { ...prev, items: [...prev.items, newItem] };
        }
        const idx = prev.items.findIndex((it) => it.id === afterId);
        if (idx < 0) {
          return { ...prev, items: [...prev.items, newItem] };
        }
        const copy = [...prev.items];
        copy.splice(idx + 1, 0, newItem);
        return { ...prev, items: copy };
      });
      setSelectedId(newItem.id);
      setViewMode('design');
    },
    [doc.items.length, mutateDoc]
  );

  const handleDuplicateItem = useCallback(
    (id: string) => {
      const idx = doc.items.findIndex((it) => it.id === id);
      if (idx < 0) return;
      const cloned = cloneQuestionItem(doc.items[idx], doc.items.length);
      mutateDoc((prev) => {
        const curIdx = prev.items.findIndex((it) => it.id === id);
        if (curIdx < 0) return prev;
        const copy = [...prev.items];
        copy.splice(curIdx + 1, 0, cloned);
        return { ...prev, items: copy };
      });
      setSelectedId(cloned.id);
      setStatusMessage(`Duplicated question #${idx + 1}`);
    },
    [doc.items, mutateDoc]
  );

  const handleDeleteItemById = useCallback(
    (id: string) => {
      const idx = doc.items.findIndex((it) => it.id === id);
      if (idx < 0) return;
      const nextItems = doc.items.filter((it) => it.id !== id);
      mutateDoc((prev) => ({ ...prev, items: prev.items.filter((it) => it.id !== id) }));
      if (selectedId === id) {
        const nextSelected = nextItems[Math.min(idx, nextItems.length - 1)]?.id ?? null;
        setSelectedId(nextSelected);
      }
      setStatusMessage(`Deleted question #${idx + 1}`);
    },
    [doc.items, mutateDoc, selectedId]
  );

  const handleDeactivateItemById = useCallback(
    (id: string) => {
      const idx = doc.items.findIndex((it) => it.id === id);
      if (idx < 0) return;
      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((it) => (it.id === id ? { ...it, isActive: false } : it)),
      }));
      setStatusMessage(`Deactivated question #${idx + 1}`);
    },
    [doc.items, mutateDoc]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    handleDeleteItemById(selectedId);
  }, [handleDeleteItemById, selectedId]);

  const handleBulkDelete = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const remaining = doc.items.filter((it) => !idSet.has(it.id));
      const removedCount = doc.items.length - remaining.length;
      if (removedCount === 0) return;

      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.filter((it) => !idSet.has(it.id)),
      }));

      if (selectedId && idSet.has(selectedId)) {
        const prevIdx = doc.items.findIndex((it) => it.id === selectedId);
        const nextSelected =
          remaining[Math.min(Math.max(0, prevIdx), remaining.length - 1)]?.id ?? null;
        setSelectedId(nextSelected);
      }
      setStatusMessage(`Deleted ${removedCount} question(s)`);
    },
    [doc.items, mutateDoc, selectedId]
  );

  const handleBulkSetActive = useCallback(
    (ids: string[], isActive: boolean) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((it) => (idSet.has(it.id) ? { ...it, isActive } : it)),
      }));
      setStatusMessage(`${isActive ? 'Activated' : 'Deactivated'} ${ids.length} question(s)`);
    },
    [mutateDoc]
  );

  const handleUpdateItem = useCallback(
    (id: string, updater: (item: QuestionItem) => QuestionItem) => {
      setHistory((prev) => {
        const prevItem = prev.present.items.find((it) => it.id === id);
        if (!prevItem) return prev;
        const nextItem = updater(prevItem);
        if (nextItem === prevItem) return prev;
        const coalesceKey = inferItemCoalesceKey(prevItem, nextItem);
        const nextDoc: TestDocument = {
          ...prev.present,
          items: prev.present.items.map((it) => (it.id === id ? nextItem : it)),
        };
        return pushHistory(prev, nextDoc, coalesceKey ? { coalesceKey } : undefined);
      });
      setIsDirty(true);
    },
    []
  );

  const handleMoveItem = useCallback(
    (id: string, direction: 'up' | 'down') => {
      mutateDoc((prev) => {
        const idx = prev.items.findIndex((it) => it.id === id);
        if (idx < 0) return prev;
        const target = direction === 'up' ? idx - 1 : idx + 1;
        if (target < 0 || target >= prev.items.length) return prev;
        const copy = [...prev.items];
        const [moved] = copy.splice(idx, 1);
        copy.splice(target, 0, moved);
        return { ...prev, items: copy };
      });
    },
    [mutateDoc]
  );

  const handleReorderItem = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      mutateDoc((prev) => {
        const fromIdx = prev.items.findIndex((it) => it.id === fromId);
        const toIdx = prev.items.findIndex((it) => it.id === toId);
        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
        const copy = [...prev.items];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return { ...prev, items: copy };
      });
    },
    [mutateDoc]
  );

  const handleBulkSetMarks = useCallback(
    (marks: number) => {
      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((it) => ({ ...it, marks })),
      }));
      setStatusMessage(`Set marks to ${marks} for all questions`);
    },
    [mutateDoc]
  );

  const handleBulkSetMarksScoped = useCallback(
    (marks: number, scope: 'all' | 'selected' | 'mcq' | 'saq', selectedIds: string[]) => {
      const selectedSet = new Set(selectedIds);
      const matchesScope = (it: QuestionItem): boolean => {
        if (scope === 'all') return true;
        if (scope === 'selected') return selectedSet.has(it.id);
        if (scope === 'mcq') return it.type === 'MultipleChoice';
        return it.type === 'ShortAnswer';
      };

      const affectedCount = doc.items.filter(matchesScope).length;
      if (affectedCount === 0) return;

      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((it) => (matchesScope(it) ? { ...it, marks } : it)),
      }));

      const scopeLabel =
        scope === 'all'
          ? 'all questions'
          : scope === 'selected'
            ? `${affectedCount} selected question(s)`
            : scope === 'mcq'
              ? `${affectedCount} MCQ(s)`
              : `${affectedCount} SAQ(s)`;
      setStatusMessage(`Set marks to ${marks} for ${scopeLabel}`);
    },
    [doc.items, mutateDoc]
  );

  const handleUpdateDocOptions = useCallback(
    (updater: (opts: DocumentOptions) => DocumentOptions) => {
      setHistory((prev) => {
        const prevOpts = prev.present.documentOptions;
        const nextOpts = updater(prevOpts);
        if (nextOpts === prevOpts) return prev;
        const coalesceKey = inferDocOptionsCoalesceKey(prevOpts, nextOpts);
        return pushHistory(
          prev,
          { ...prev.present, documentOptions: nextOpts },
          coalesceKey ? { coalesceKey } : undefined
        );
      });
      setIsDirty(true);
    },
    []
  );

  const handleUpdateAnswerSheetOptions = useCallback(
    (updater: (opts: AnswerSheetOptions) => AnswerSheetOptions) => {
      setHistory((prev) => {
        const prevOpts = prev.present.answerSheetOptions;
        const nextOpts = updater(prevOpts);
        if (nextOpts === prevOpts) return prev;
        const coalesceKey = inferAnswerSheetOptionsCoalesceKey(prevOpts, nextOpts);
        return pushHistory(
          prev,
          { ...prev.present, answerSheetOptions: nextOpts },
          coalesceKey ? { coalesceKey } : undefined
        );
      });
      setIsDirty(true);
    },
    []
  );

  const handleUpdateSolutionOptions = useCallback(
    (updater: (opts: SolutionOptions) => SolutionOptions) => {
      setHistory((prev) => {
        const prevOpts = prev.present.solutionOptions;
        const nextOpts = updater(prevOpts);
        if (nextOpts === prevOpts) return prev;
        const coalesceKey = inferSolutionOptionsCoalesceKey(prevOpts, nextOpts);
        return pushHistory(
          prev,
          { ...prev.present, solutionOptions: nextOpts },
          coalesceKey ? { coalesceKey } : undefined
        );
      });
      setIsDirty(true);
    },
    []
  );

  const handleImportItems = useCallback(
    (imported: QuestionItem[], mode: 'append' | 'replace', sourceSummary?: string) => {
      mutateDoc((prev) => {
        const baseIndex = mode === 'replace' ? 0 : prev.items.length;
        const reindexed = imported.map((item, idx) => ({
          ...item,
          originalIndex: baseIndex + idx,
        }));
        return {
          ...prev,
          items: mode === 'replace' ? reindexed : [...prev.items, ...reindexed],
        };
      });
      if (imported.length > 0) {
        setSelectedId(imported[0].id);
      }
      handleChangeView('design');
      setStatusMessage(
        sourceSummary
          ? `Imported ${imported.length} question(s) ${sourceSummary}`
          : `Imported ${imported.length} question(s)`
      );
    },
    [mutateDoc, handleChangeView]
  );

  const handleRandomize = useCallback(
    (options: ExtendedRandomizeOptions) => {
      mutateDoc((prev) => randomizeTestDocument(prev, options));
      setStatusMessage(`Randomized (seed ${options.seed})`);
    },
    [mutateDoc]
  );

  const handleReplaceAll = useCallback(
    (findText: string, replaceText: string, matchCase: boolean): number => {
      if (!findText) return 0;
      let totalCount = 0;
      const nextItems: QuestionItem[] = doc.items.map((item) => {
        const stemRes = replaceTextInString(item.stem, findText, replaceText, matchCase);
        const notesRes = replaceTextInString(item.notes, findText, replaceText, matchCase);
        let itemCount = stemRes.count + notesRes.count;

        if (item.type === 'MultipleChoice') {
          let choicesChanged = false;
          const choices = item.choices.map((c) => {
            const cRes = replaceTextInString(c.text, findText, replaceText, matchCase);
            if (cRes.count > 0) {
              itemCount += cRes.count;
              choicesChanged = true;
              return { ...c, text: cRes.value };
            }
            return c;
          });
          totalCount += itemCount;
          if (itemCount === 0) return item;
          return {
            ...item,
            stem: stemRes.value,
            notes: notesRes.value,
            choices: choicesChanged ? choices : item.choices,
          };
        } else {
          const ansRes = replaceTextInString(item.answer, findText, replaceText, matchCase);
          itemCount += ansRes.count;
          totalCount += itemCount;
          if (itemCount === 0) return item;
          return {
            ...item,
            stem: stemRes.value,
            notes: notesRes.value,
            answer: ansRes.value,
          };
        }
      });

      if (totalCount === 0) {
        return 0;
      }

      mutateDoc((prev) => ({
        ...prev,
        items: nextItems,
      }));
      setStatusMessage(`Replaced ${totalCount} occurrence(s)`);
      return totalCount;
    },
    [doc.items, mutateDoc]
  );

  const handleApplyQualityFixes = useCallback(
    (updater: (items: QuestionItem[]) => QuestionItem[], message: string) => {
      mutateDoc((prev) => ({
        ...prev,
        items: updater(prev.items),
      }));
      setStatusMessage(message);
    },
    [mutateDoc]
  );

  const handleJumpToItem = useCallback(
    (id: string) => {
      setSelectedId(id);
      handleChangeView('design');
    },
    [handleChangeView]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeModal !== null) return;

      if (e.key === 'Escape' && isDocFullscreen) {
        e.preventDefault();
        setIsDocFullscreen(false);
        return;
      }
      if (e.key === 'F11' && viewMode === 'document') {
        e.preventDefault();
        setIsDocFullscreen((prev) => !prev);
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();

      if (key === 'n') {
        e.preventDefault();
        if (e.shiftKey) {
          void handleNewBlankWindow();
        } else {
          void handleNew();
        }
        return;
      }
      if (key === 'o' && !e.shiftKey) {
        e.preventDefault();
        void handleOpen();
        return;
      }
      if (key === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          void handleSaveAs();
        } else {
          void handleSave();
        }
        return;
      }
      if (key === 'z') {
        const target = e.target as HTMLElement | null;
        if (target?.classList.contains('design-search-input')) return;
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (key === 'y' && !e.shiftKey) {
        const target = e.target as HTMLElement | null;
        if (target?.classList.contains('design-search-input')) return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (key === 'd' && !e.shiftKey && viewMode === 'design' && selectedId !== null) {
        e.preventDefault();
        handleDuplicateItem(selectedId);
        return;
      }
      if (key === 'f' && !e.shiftKey) {
        e.preventDefault();
        setActiveModal('findReplace');
        return;
      }
      if (key === 'p' && !e.shiftKey) {
        e.preventDefault();
        handlePrint();
        return;
      }
      if (!e.shiftKey) {
        if (key === '1') {
          e.preventDefault();
          handleChangeView('design');
        } else if (key === '2') {
          e.preventDefault();
          handleChangeView('document');
        } else if (key === '3') {
          e.preventDefault();
          handleChangeView('answerSheet');
        } else if (key === '4') {
          e.preventDefault();
          handleChangeView('solution');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeModal,
    isDocFullscreen,
    viewMode,
    selectedId,
    handleNew,
    handleNewBlankWindow,
    handleOpen,
    handleSave,
    handleSaveAs,
    handleUndo,
    handleRedo,
    handleDuplicateItem,
    handlePrint,
    handleChangeView,
  ]);

  const stats = useMemo(() => {
    const active = doc.items.filter((it) => it.isActive);
    const totalMarks = active.reduce((sum, it) => sum + (Number(it.marks) || 0), 0);
    return {
      totalItems: doc.items.length,
      activeItems: active.length,
      totalMarks,
    };
  }, [doc.items]);

  const lintSummary = useMemo(() => lintTestItems(doc.items), [doc.items]);
  const keyStats = useMemo(() => computeAnswerKeyStats(doc.items), [doc.items]);

  const hideAppChrome = viewMode === 'document' && isDocFullscreen;

  return (
    <div className="app-shell">
      {!hideAppChrome && (
        <Toolbar
          viewMode={viewMode}
          onChangeView={handleChangeView}
          onNew={() => void handleNew()}
          onNewWindow={() => void handleNewBlankWindow()}
          onOpen={() => void handleOpen()}
          onSave={() => void handleSave()}
          onSaveAs={() => void handleSaveAs()}
          recentFiles={recentFiles}
          onOpenRecent={(entry) => void handleOpenRecent(entry)}
          onOpenRecentInNewWindow={(entry) => void handleOpenRecentInNewWindow(entry)}
          onClearRecentFiles={handleClearRecentFiles}
          canOpenNewWindow={fileAdapter.isNative()}
          canUndo={undoAvailable}
          canRedo={redoAvailable}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onOpenImportTxt={() => {
            importConfirmedRef.current = false;
            setCurrentImportTask(null);
            setPendingImportQueue([]);
            setActiveModal('importTxt');
          }}
          onOpenImportTst={() => {
            importConfirmedRef.current = false;
            setCurrentImportTask(null);
            setPendingImportQueue([]);
            setActiveModal('importTst');
          }}
          onOpenExportTxt={() => setActiveModal('exportTxt')}
          onOpenExportOther={() => setActiveModal('exportOther')}
          onAddMcq={handleAddMcq}
          onAddSaq={handleAddSaq}
          onDeleteSelected={handleDeleteSelected}
          canDelete={selectedId !== null}
          onOpenQuality={() => setActiveModal('quality')}
          lintErrorCount={lintSummary.errorCount}
          lintWarningCount={lintSummary.warningCount}
          onOpenRandomize={() => setActiveModal('randomize')}
          onOpenFindReplace={() => setActiveModal('findReplace')}
          onOpenDuplicates={() => setActiveModal('duplicates')}
          onPrint={handlePrint}
        />
      )}

      {!hideAppChrome && recoveryDraft && (
        <div className="recovery-banner" role="status">
          <span className="recovery-banner-text">
            <strong>Unsaved draft found:</strong> {recoveryDraft.fileName} (
            {recoveryDraft.doc.items.length} question
            {recoveryDraft.doc.items.length === 1 ? '' : 's'}
            {recoveryDraft.savedAt ? `, saved ${formatDraftTime(recoveryDraft.savedAt)}` : ''})
          </span>
          <div className="recovery-banner-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={handleRestoreDraft}>
              Restore Draft
            </button>
            <button type="button" className="btn btn-sm" onClick={handleDiscardDraft}>
              Discard
            </button>
          </div>
        </div>
      )}

      <main className="main-area">
        {viewMode === 'design' && (
          <DesignView
            items={doc.items}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onUpdateItem={handleUpdateItem}
            onMoveItem={handleMoveItem}
            onBulkSetMarks={handleBulkSetMarks}
            onAddMcq={handleAddMcq}
            onAddSaq={handleAddSaq}
            onInsertItemAfter={handleInsertItemAfter}
            onDuplicateItem={handleDuplicateItem}
            onReorderItem={handleReorderItem}
            onBulkDelete={handleBulkDelete}
            onBulkSetActive={handleBulkSetActive}
            onBulkSetMarksScoped={handleBulkSetMarksScoped}
            onOpenQualityModal={() => setActiveModal('quality')}
          />
        )}

        {viewMode === 'document' && (
          <DocumentView
            doc={doc}
            fileName={fileName}
            showAnswerKey={showAnswerKey}
            onToggleAnswerKey={setShowAnswerKey}
            isFullscreen={isDocFullscreen}
            onToggleFullscreen={setIsDocFullscreen}
            onUpdateDocOptions={handleUpdateDocOptions}
          />
        )}

        {viewMode === 'answerSheet' && (
          <AnswerSheetView
            doc={doc}
            showAnswerKey={showAnswerKey}
            onToggleAnswerKey={setShowAnswerKey}
            onUpdateAnswerSheetOptions={handleUpdateAnswerSheetOptions}
          />
        )}

        {viewMode === 'solution' && (
          <SolutionView
            doc={doc}
            onUpdateSolutionOptions={handleUpdateSolutionOptions}
            onUpdateDocOptions={handleUpdateDocOptions}
          />
        )}
      </main>

      {!hideAppChrome && (
        <StatusBar
          fileName={fileName}
          isDirty={isDirty}
          version={doc.testOptions.currentTestVersion}
          totalItems={stats.totalItems}
          activeItems={stats.activeItems}
          totalMarks={stats.totalMarks}
          statusMessage={statusMessage}
          lintErrorCount={lintSummary.errorCount}
          lintWarningCount={lintSummary.warningCount}
          onOpenQuality={() => setActiveModal('quality')}
          keyStats={keyStats}
        />
      )}

      {dragOverlay.active && (
        <div
          className={`drop-overlay${dragOverlay.hasSupported ? '' : ' is-invalid'}`}
          aria-live="polite"
        >
          <div className="drop-overlay-box">
            <div className="drop-overlay-title">
              {dragOverlay.hasSupported
                ? 'Drop .tst or .txt file to import or open in a new window'
                : 'Unsupported file type'}
            </div>
            <div className="drop-overlay-sub">
              {dragOverlay.hasSupported
                ? dragOverlay.fileNames.length > 0
                  ? dragOverlay.fileNames.join(', ')
                  : 'Release to choose how to open or import'
                : 'Only .tst and .txt files are supported'}
            </div>
          </div>
        </div>
      )}

      {activeModal === 'dropAction' && pendingDrop && (
        <DropActionModal
          drop={pendingDrop}
          currentFileName={fileName}
          canOpenNewWindow={
            fileAdapter.isNative() && pendingDrop.supported.every((f) => Boolean(f.path))
          }
          canOpenInCurrentWindow={
            filePath === null &&
            doc.items.length === 0 &&
            !isDirty &&
            pendingDrop.supported.length === 1 &&
            pendingDrop.tstFiles.length === 1
          }
          onImportIntoCurrent={() => void handleDropImportIntoCurrent()}
          onOpenInNewWindow={() => void handleDropOpenInNewWindow()}
          onOpenInCurrentWindow={() => void handleDropOpenInCurrentWindow()}
          onClose={() => {
            setPendingDrop(null);
            setActiveModal(null);
          }}
        />
      )}

      {activeModal === 'importTxt' && (
        <ImportTxtModal
          key={currentImportTask?.kind === 'txt' ? currentImportTask.key : 'manual-txt'}
          initialFile={currentImportTask?.kind === 'txt' ? currentImportTask.file : undefined}
          onClose={handleCloseImportModal}
          onImport={(imported, mode, sourceName) => {
            importConfirmedRef.current = true;
            if (
              currentImportTask?.kind === 'txt' &&
              currentImportTask.suggestFileName &&
              filePath === null &&
              doc.items.length === 0
            ) {
              setFileName(currentImportTask.suggestFileName);
            }
            const label = sourceName ? `from ${sourceName}` : 'from .txt';
            handleImportItems(imported, mode, label);
          }}
        />
      )}

      {activeModal === 'importTst' && (
        <ImportTstModal
          key={currentImportTask?.kind === 'tst' ? currentImportTask.key : 'manual-tst'}
          existingItems={doc.items}
          initialFiles={currentImportTask?.kind === 'tst' ? currentImportTask.files : undefined}
          onClose={handleCloseImportModal}
          onImport={(imported, mode, sourceSummary) => {
            importConfirmedRef.current = true;
            handleImportItems(imported, mode, sourceSummary);
          }}
        />
      )}

      {activeModal === 'exportTxt' && (
        <ExportTxtModal
          items={doc.items}
          fileName={fileName}
          defaultMcLettering={doc.documentOptions.mcLettering}
          onClose={() => setActiveModal(null)}
          onExported={setStatusMessage}
        />
      )}

      {activeModal === 'exportOther' && (
        <ExportOtherModal
          doc={doc}
          fileName={fileName}
          onClose={() => setActiveModal(null)}
          onExported={setStatusMessage}
        />
      )}

      {activeModal === 'findReplace' && (
        <FindReplaceModal
          items={doc.items}
          onClose={() => setActiveModal(null)}
          onJumpToItem={handleJumpToItem}
          onReplaceAll={handleReplaceAll}
        />
      )}

      {activeModal === 'quality' && (
        <QualityModal
          items={doc.items}
          onClose={() => setActiveModal(null)}
          onJumpToItem={handleJumpToItem}
          onApplyFixes={handleApplyQualityFixes}
        />
      )}

      {activeModal === 'randomize' && (
        <RandomizeModal
          currentVersion={doc.testOptions.currentTestVersion}
          doc={doc}
          fileName={fileName}
          onStatusMessage={setStatusMessage}
          onClose={() => setActiveModal(null)}
          onRandomize={handleRandomize}
        />
      )}

      {activeModal === 'duplicates' && (
        <DuplicatesModal
          items={doc.items}
          onClose={() => setActiveModal(null)}
          onJumpToItem={handleJumpToItem}
          onDeleteItem={handleDeleteItemById}
          onDeactivateItem={handleDeactivateItemById}
        />
      )}
    </div>
  );
}
