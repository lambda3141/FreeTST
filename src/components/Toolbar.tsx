import { useEffect, useRef, useState } from 'react';
import type { ViewMode } from '../core/types';

export interface ToolbarProps {
  viewMode: ViewMode;
  onChangeView: (mode: ViewMode) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenImportTxt: () => void;
  onOpenImportTst: () => void;
  onOpenExportTxt: () => void;
  onAddMcq: () => void;
  onAddSaq: () => void;
  onDeleteSelected: () => void;
  canDelete: boolean;
  onOpenRandomize: () => void;
  onOpenFindReplace: () => void;
  onOpenDuplicates: () => void;
  onPrint: () => void;
}

type OpenMenu = 'import' | 'export' | null;

const VIEW_TABS: { id: ViewMode; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'document', label: 'Document' },
  { id: 'answerSheet', label: 'Answer Sheet' },
  { id: 'solution', label: 'Solution' },
];

export function Toolbar({
  viewMode,
  onChangeView,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onOpenImportTxt,
  onOpenImportTst,
  onOpenExportTxt,
  onAddMcq,
  onAddSaq,
  onDeleteSelected,
  canDelete,
  onOpenRandomize,
  onOpenFindReplace,
  onOpenDuplicates,
  onPrint,
}: ToolbarProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const toolbarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  return (
    <header className="toolbar" ref={toolbarRef}>
      <div className="toolbar-group">
        <button className="btn" onClick={onNew} title="New test document">
          New
        </button>
        <button className="btn" onClick={onOpen} title="Open .tst file (Ctrl+O)">
          Open
        </button>
        <button className="btn" onClick={onSave} title="Save .tst file (Ctrl+S)">
          Save
        </button>
        <button className="btn" onClick={onSaveAs} title="Save As .tst file">
          Save As
        </button>

        <div className="toolbar-dropdown">
          <button
            className={`btn${openMenu === 'import' ? ' btn-open' : ''}`}
            onClick={() => setOpenMenu((prev) => (prev === 'import' ? null : 'import'))}
            aria-expanded={openMenu === 'import'}
            aria-haspopup="menu"
            title="Import questions from .txt or .tst"
          >
            Import &#9662;
          </button>
          {openMenu === 'import' && (
            <div className="toolbar-menu" role="menu">
              <button
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenImportTxt();
                }}
              >
                Import from .txt...
              </button>
              <button
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenImportTst();
                }}
              >
                Import from .tst...
              </button>
            </div>
          )}
        </div>

        <div className="toolbar-dropdown">
          <button
            className={`btn${openMenu === 'export' ? ' btn-open' : ''}`}
            onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
            aria-expanded={openMenu === 'export'}
            aria-haspopup="menu"
            title="Export to .txt or Print/PDF"
          >
            Export &#9662;
          </button>
          {openMenu === 'export' && (
            <div className="toolbar-menu" role="menu">
              <button
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenExportTxt();
                }}
              >
                Export to .txt...
              </button>
              <button
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onPrint();
                }}
              >
                Print / Save PDF (Ctrl+P)
              </button>
            </div>
          )}
        </div>

        <span className="toolbar-sep" />

        <button className="btn" onClick={onAddMcq} title="Add Multiple Choice question">
          + MCQ
        </button>
        <button className="btn" onClick={onAddSaq} title="Add Short Answer question">
          + SAQ
        </button>
        <button
          className="btn btn-danger"
          onClick={onDeleteSelected}
          disabled={!canDelete}
          title="Delete selected question"
        >
          Delete
        </button>

        <span className="toolbar-sep" />

        <button className="btn" onClick={onOpenRandomize} title="Randomize questions or choices">
          Randomize
        </button>
        <button className="btn" onClick={onOpenFindReplace} title="Find and Replace (Ctrl+F)">
          Find/Replace
        </button>
        <button className="btn" onClick={onOpenDuplicates} title="Check for duplicate stems">
          Duplicates
        </button>
      </div>

      <nav className="view-tabs" aria-label="Views">
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            className={`view-tab${viewMode === tab.id ? ' active' : ''}`}
            onClick={() => {
              setOpenMenu(null);
              onChangeView(tab.id);
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </header>
  );
}
