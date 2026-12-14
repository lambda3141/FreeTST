import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnswerSheetView } from './components/AnswerSheetView';
import { DesignView } from './components/DesignView';
import { DocumentView } from './components/DocumentView';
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
import { randomizeTestDocument } from './core/randomizer';
import { createEmptyTestDocument, parseTstXml } from './core/tstParser';
import { serializeTstXml } from './core/tstSerializer';
import type {
  MultipleChoiceItem,
  QuestionItem,
  RandomizeOptions,
  ShortAnswerItem,
  TestDocument,
  ViewMode,
} from './core/types';

type ActiveModal =
  | 'importTxt'
  | 'importTst'
  | 'exportTxt'
  | 'findReplace'
  | 'randomize'
  | 'duplicates'
  | null;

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

  // Auto-open CLI file path on mount (Tauri file association)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cliPath = await fileAdapter.getCliOpenFilePath();
      if (!cliPath || cancelled) return;
      const opened = await fileAdapter.readFileAtPath(cliPath);
      if (opened && !cancelled) {
        loadOpenedFile(opened);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadOpenedFile]);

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
      const savedPath = await fileAdapter.saveTstFile(xml, filePath);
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
  }, [doc, filePath]);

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
          onOpenImportTxt={() => setActiveModal('importTxt')}
          onOpenImportTst={() => setActiveModal('importTst')}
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

      {activeModal === 'importTxt' && (
        <ImportTxtModal
          onClose={() => setActiveModal(null)}
          onImport={(imported, mode) => handleImportItems(imported, mode, 'from .txt')}
        />
      )}

      {activeModal === 'importTst' && (
        <ImportTstModal
          existingItems={doc.items}
          onClose={() => setActiveModal(null)}
          onImport={handleImportItems}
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
