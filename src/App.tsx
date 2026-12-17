import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnswerSheetView } from './components/AnswerSheetView';
import { DesignView } from './components/DesignView';
import { DocumentView } from './components/DocumentView';
import { DropActionModal } from './components/DropActionModal';
import { DuplicatesModal } from './components/DuplicatesModal';
import { ExportTxtModal } from './components/ExportTxtModal';
import { FindReplaceModal } from './components/FindReplaceModal';
import { ImportTstModal } from './components/ImportTstModal';
import { ImportTxtModal } from './components/ImportTxtModal';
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
import { randomizeTestDocument } from './core/randomizer';
import type { TstImportFileInput } from './core/tstImporter';
import { createEmptyTestDocument, parseTstXml } from './core/tstParser';
import { serializeTstXml } from './core/tstSerializer';
import { useFileDrop } from './core/useFileDrop';
import type {
  MultipleChoiceItem,
  QuestionItem,
  RandomizeOptions,
  ShortAnswerItem,
  TestDocument,
  ViewMode,
} from './core/types';

type ActiveModal =
  | 'dropAction'
  | 'importTxt'
  | 'importTst'
  | 'exportTxt'
  | 'findReplace'
  | 'randomize'
  | 'duplicates'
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

export default function App() {
  const [doc, setDoc] = useState<TestDocument>(() => createEmptyTestDocument());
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
  const importTaskSeqRef = useRef<number>(1);
  const importConfirmedRef = useRef<boolean>(false);

  const handleChangeView = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    if (mode !== 'document') {
      setIsDocFullscreen(false);
    }
  }, []);

  const mutateDoc = useCallback((updater: (prev: TestDocument) => TestDocument) => {
    setDoc((prev) => updater(prev));
    setIsDirty(true);
  }, []);

  const loadOpenedFile = useCallback(
    (opened: { path: string | null; name: string; content: string }) => {
      try {
        const parsed = parseTstXml(opened.content);
        setDoc(parsed);
        setFilePath(opened.path);
        setFileName(opened.name);
        setIsDirty(false);
        setSelectedId(parsed.items[0]?.id ?? null);
        setStatusMessage(`Opened ${opened.name} (${parsed.items.length} questions)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setStatusMessage(`Failed to open file: ${msg}`);
      }
    },
    []
  );

  // Auto-open CLI or new-window startup file on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cliPath = await fileAdapter.getCliOpenFilePath();
      if (!cliPath || cancelled) return;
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

  // Keep OS window title synced with current test name and dirty state
  useEffect(() => {
    const title = `FreeTST - ${fileName}${isDirty ? ' *' : ''}`;
    void fileAdapter.setWindowTitle(title);
  }, [fileName, isDirty]);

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

  const handleNew = useCallback(() => {
    if (isDirty && !window.confirm('Discard unsaved changes and start a new test?')) {
      return;
    }
    const empty = createEmptyTestDocument();
    setDoc(empty);
    setFilePath(null);
    setFileName('Untitled.tst');
    setIsDirty(false);
    setSelectedId(null);
    handleChangeView('design');
    setStatusMessage('Created new test document');
  }, [isDirty, handleChangeView]);

  const handleOpen = useCallback(async () => {
    const opened = await fileAdapter.openTstFile();
    if (!opened) return;
    loadOpenedFile(opened);
  }, [loadOpenedFile]);

  const handleSave = useCallback(async () => {
    try {
      const xml = serializeTstXml(doc);
      const savedPath = filePath
        ? await fileAdapter.saveTstFile(xml, filePath)
        : await fileAdapter.saveTstFileAs(xml, fileName);
      if (!savedPath) return;
      setFilePath(savedPath);
      const parts = savedPath.split(/[\\/]/);
      setFileName(parts[parts.length - 1] || savedPath);
      setIsDirty(false);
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
      setFilePath(savedPath);
      const parts = savedPath.split(/[\\/]/);
      setFileName(parts[parts.length - 1] || savedPath);
      setIsDirty(false);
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

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDocFullscreen && activeModal === null) {
        e.preventDefault();
        setIsDocFullscreen(false);
        return;
      }
      if (e.key === 'F11' && viewMode === 'document' && activeModal === null) {
        e.preventDefault();
        setIsDocFullscreen((prev) => !prev);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'o') {
        e.preventDefault();
        void handleOpen();
      } else if (key === 's') {
        e.preventDefault();
        void handleSave();
      } else if (key === 'f') {
        e.preventDefault();
        setActiveModal('findReplace');
      } else if (key === 'p') {
        e.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleOpen, handleSave, handlePrint, isDocFullscreen, activeModal, viewMode]);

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

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    const idx = doc.items.findIndex((it) => it.id === selectedId);
    if (idx < 0) return;
    const nextItems = doc.items.filter((it) => it.id !== selectedId);
    mutateDoc((prev) => ({ ...prev, items: nextItems }));
    const nextSelected = nextItems[Math.min(idx, nextItems.length - 1)]?.id ?? null;
    setSelectedId(nextSelected);
  }, [doc.items, mutateDoc, selectedId]);

  const handleUpdateItem = useCallback(
    (id: string, updater: (item: QuestionItem) => QuestionItem) => {
      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((it) => (it.id === id ? updater(it) : it)),
      }));
    },
    [mutateDoc]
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
    (options: RandomizeOptions) => {
      mutateDoc((prev) => randomizeTestDocument(prev, options));
      setStatusMessage(`Randomized (seed ${options.seed})`);
    },
    [mutateDoc]
  );

  const handleReplaceAll = useCallback(
    (findText: string, replaceText: string, matchCase: boolean): number => {
      let totalCount = 0;
      mutateDoc((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          const stemRes = replaceTextInString(item.stem, findText, replaceText, matchCase);
          const notesRes = replaceTextInString(item.notes, findText, replaceText, matchCase);
          totalCount += stemRes.count + notesRes.count;

          if (item.type === 'MultipleChoice') {
            const choices = item.choices.map((c) => {
              const cRes = replaceTextInString(c.text, findText, replaceText, matchCase);
              totalCount += cRes.count;
              return cRes.count > 0 ? { ...c, text: cRes.value } : c;
            });
            return { ...item, stem: stemRes.value, notes: notesRes.value, choices };
          } else {
            const ansRes = replaceTextInString(item.answer, findText, replaceText, matchCase);
            totalCount += ansRes.count;
            return { ...item, stem: stemRes.value, notes: notesRes.value, answer: ansRes.value };
          }
        }),
      }));
      return totalCount;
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

  const stats = useMemo(() => {
    const active = doc.items.filter((it) => it.isActive);
    const totalMarks = active.reduce((sum, it) => sum + (Number(it.marks) || 0), 0);
    return {
      totalItems: doc.items.length,
      activeItems: active.length,
      totalMarks,
    };
  }, [doc.items]);

  const hideAppChrome = viewMode === 'document' && isDocFullscreen;

  return (
    <div className="app-shell">
      {!hideAppChrome && (
        <Toolbar
          viewMode={viewMode}
          onChangeView={handleChangeView}
          onNew={handleNew}
          onOpen={() => void handleOpen()}
          onSave={() => void handleSave()}
          onSaveAs={() => void handleSaveAs()}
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
          onAddMcq={handleAddMcq}
          onAddSaq={handleAddSaq}
          onDeleteSelected={handleDeleteSelected}
          canDelete={selectedId !== null}
          onOpenRandomize={() => setActiveModal('randomize')}
          onOpenFindReplace={() => setActiveModal('findReplace')}
          onOpenDuplicates={() => setActiveModal('duplicates')}
          onPrint={handlePrint}
        />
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
            onUpdateDocOptions={(updater) =>
              mutateDoc((prev) => ({
                ...prev,
                documentOptions: updater(prev.documentOptions),
              }))
            }
          />
        )}

        {viewMode === 'answerSheet' && (
          <AnswerSheetView
            doc={doc}
            showAnswerKey={showAnswerKey}
            onToggleAnswerKey={setShowAnswerKey}
            onUpdateAnswerSheetOptions={(updater) =>
              mutateDoc((prev) => ({
                ...prev,
                answerSheetOptions: updater(prev.answerSheetOptions),
              }))
            }
          />
        )}

        {viewMode === 'solution' && (
          <SolutionView
            doc={doc}
            onUpdateSolutionOptions={(updater) =>
              mutateDoc((prev) => ({
                ...prev,
                solutionOptions: updater(prev.solutionOptions),
              }))
            }
            onUpdateDocOptions={(updater) =>
              mutateDoc((prev) => ({
                ...prev,
                documentOptions: updater(prev.documentOptions),
              }))
            }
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

      {activeModal === 'findReplace' && (
        <FindReplaceModal
          items={doc.items}
          onClose={() => setActiveModal(null)}
          onJumpToItem={handleJumpToItem}
          onReplaceAll={handleReplaceAll}
        />
      )}

      {activeModal === 'randomize' && (
        <RandomizeModal
          currentVersion={doc.testOptions.currentTestVersion}
          onClose={() => setActiveModal(null)}
          onRandomize={handleRandomize}
        />
      )}

      {activeModal === 'duplicates' && (
        <DuplicatesModal
          items={doc.items}
          onClose={() => setActiveModal(null)}
          onJumpToItem={handleJumpToItem}
        />
      )}
    </div>
  );
}
