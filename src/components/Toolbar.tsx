import { useEffect, useRef, useState } from 'react';
import type { RecentFileEntry } from '../core/recentFiles';
import type { ViewMode } from '../core/types';

export interface ToolbarProps {
  viewMode: ViewMode;
  onChangeView: (mode: ViewMode) => void;
  onNew: () => void;
  onNewWindow: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  recentFiles: RecentFileEntry[];
  onOpenRecent: (entry: RecentFileEntry) => void;
  onOpenRecentInNewWindow?: (entry: RecentFileEntry) => void;
  onClearRecentFiles: () => void;
  canOpenNewWindow?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenImportTxt: () => void;
  onOpenImportTst: () => void;
  onOpenExportTxt: () => void;
  onOpenExportOther: () => void;
  onAddMcq: () => void;
  onAddSaq: () => void;
  onDeleteSelected: () => void;
  canDelete: boolean;
  onOpenQuality: () => void;
  lintErrorCount: number;
  lintWarningCount: number;
  onOpenRandomize: () => void;
  onOpenFindReplace: () => void;
  onOpenDuplicates: () => void;
  onPrint: () => void;
}

type OpenMenu = 'file' | 'import' | 'export' | null;

const VIEW_TABS: { id: ViewMode; label: string; shortcut: string }[] = [
  { id: 'design', label: 'Design', shortcut: 'Ctrl+1' },
  { id: 'document', label: 'Document', shortcut: 'Ctrl+2' },
  { id: 'answerSheet', label: 'Answer Sheet', shortcut: 'Ctrl+3' },
  { id: 'solution', label: 'Solution', shortcut: 'Ctrl+4' },
];

export function Toolbar({
  viewMode,
  onChangeView,
  onNew,
  onNewWindow,
  onOpen,
  onSave,
  onSaveAs,
  recentFiles,
  onOpenRecent,
  onOpenRecentInNewWindow,
  onClearRecentFiles,
  canOpenNewWindow = false,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenImportTxt,
  onOpenImportTst,
  onOpenExportTxt,
  onOpenExportOther,
  onAddMcq,
  onAddSaq,
  onDeleteSelected,
  canDelete,
  onOpenQuality,
  lintErrorCount,
  lintWarningCount,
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

  const totalLintIssues = lintErrorCount + lintWarningCount;
  const qualityTooltip =
    totalLintIssues > 0
      ? `Quality & SBA Check (${lintErrorCount} error(s), ${lintWarningCount} warning(s))`
      : 'Quality & SBA Check (no issues)';

  return (
    <header className="toolbar" ref={toolbarRef}>
      <div className="toolbar-group">
        <div className="toolbar-dropdown">
          <button
            type="button"
            className={`btn${openMenu === 'file' ? ' btn-open' : ''}`}
            onClick={() => setOpenMenu((prev) => (prev === 'file' ? null : 'file'))}
            aria-expanded={openMenu === 'file'}
            aria-haspopup="menu"
            title="File menu (New, Open, Recent, Save)"
          >
            File &#9662;
          </button>
          {openMenu === 'file' && (
            <div className="toolbar-menu toolbar-menu-wide" role="menu">
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onNew();
                }}
              >
                <span>New</span>
                <span className="toolbar-menu-shortcut">Ctrl+N</span>
              </button>
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onNewWindow();
                }}
              >
                <span>New Window</span>
                <span className="toolbar-menu-shortcut">Ctrl+Shift+N</span>
              </button>
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpen();
                }}
              >
                <span>Open...</span>
                <span className="toolbar-menu-shortcut">Ctrl+O</span>
              </button>

              <div className="toolbar-menu-sep" role="separator" />

              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onSave();
                }}
              >
                <span>Save</span>
                <span className="toolbar-menu-shortcut">Ctrl+S</span>
              </button>
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onSaveAs();
                }}
              >
                <span>Save As...</span>
                <span className="toolbar-menu-shortcut">Ctrl+Shift+S</span>
              </button>

              <div className="toolbar-menu-sep" role="separator" />

              <div className="toolbar-menu-heading">Recent Files</div>
              {recentFiles.length === 0 ? (
                <div className="toolbar-menu-empty">No recent files</div>
              ) : (
                <>
                  <div className="toolbar-recent-list">
                    {recentFiles.map((entry) => (
                      <div key={entry.path} className="toolbar-recent-row">
                        <button
                          type="button"
                          className="toolbar-menu-item toolbar-recent-main"
                          role="menuitem"
                          title={entry.path}
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenRecent(entry);
                          }}
                        >
                          <span className="toolbar-recent-name">{entry.name}</span>
                        </button>
                        {canOpenNewWindow && onOpenRecentInNewWindow && (
                          <button
                            type="button"
                            className="toolbar-recent-newwin"
                            title={`Open ${entry.name} in a new window`}
                            aria-label={`Open ${entry.name} in a new window`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenu(null);
                              onOpenRecentInNewWindow(entry);
                            }}
                          >
                            &#8599;
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="toolbar-menu-item toolbar-menu-muted"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      onClearRecentFiles();
                    }}
                  >
                    <span>Clear Recent Files</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button type="button" className="btn" onClick={onSave} title="Save .tst file (Ctrl+S)">
          Save
        </button>

        <button
          type="button"
          className="btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
        >
          Undo
        </button>
        <button
          type="button"
          className="btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
        >
          Redo
        </button>

        <div className="toolbar-dropdown">
          <button
            type="button"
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
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenImportTxt();
                }}
              >
                <span>Import from .txt...</span>
              </button>
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenImportTst();
                }}
              >
                <span>Import from .tst...</span>
              </button>
            </div>
          )}
        </div>

        <div className="toolbar-dropdown">
          <button
            type="button"
            className={`btn${openMenu === 'export' ? ' btn-open' : ''}`}
            onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
            aria-expanded={openMenu === 'export'}
            aria-haspopup="menu"
            title="Export to .txt, Word, LMS, OMR, or Print/PDF"
          >
            Export &#9662;
          </button>
          {openMenu === 'export' && (
            <div className="toolbar-menu toolbar-menu-wide" role="menu">
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenExportTxt();
                }}
              >
                <span>Export to .txt...</span>
              </button>
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenExportOther();
                }}
              >
                <span>Export to Word / LMS / OMR...</span>
              </button>
              <div className="toolbar-menu-sep" role="separator" />
              <button
                type="button"
                className="toolbar-menu-item"
                role="menuitem"
                onClick={() => {
                  setOpenMenu(null);
                  onPrint();
                }}
              >
                <span>Print / Save PDF</span>
                <span className="toolbar-menu-shortcut">Ctrl+P</span>
              </button>
            </div>
          )}
        </div>

        <span className="toolbar-sep" />

        <button type="button" className="btn" onClick={onAddMcq} title="Add Multiple Choice question">
          + MCQ
        </button>
        <button type="button" className="btn" onClick={onAddSaq} title="Add Short Answer question">
          + SAQ
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={onDeleteSelected}
          disabled={!canDelete}
          title="Delete selected question"
        >
          Delete
        </button>

        <span className="toolbar-sep" />

        <button
          type="button"
          className="btn toolbar-btn-with-badge"
          onClick={onOpenQuality}
          title={qualityTooltip}
        >
          <span>Quality</span>
          {totalLintIssues > 0 && (
            <span
              className={`toolbar-badge ${lintErrorCount > 0 ? 'is-error' : 'is-warning'}`}
            >
              {totalLintIssues}
            </span>
          )}
        </button>
        <button
          type="button"
          className="btn"
          onClick={onOpenRandomize}
          title="Randomize questions/choices or generate Paper A/B/C"
        >
          Randomize
        </button>
        <button
          type="button"
          className="btn"
          onClick={onOpenFindReplace}
          title="Find and Replace (Ctrl+F)"
        >
          Find/Replace
        </button>
        <button
          type="button"
          className="btn"
          onClick={onOpenDuplicates}
          title="Check for exact and near-duplicate stems"
        >
          Duplicates
        </button>
      </div>

      <nav className="view-tabs" aria-label="Views">
        {VIEW_TABS.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={`view-tab${viewMode === tab.id ? ' active' : ''}`}
            title={`${tab.label} View (${tab.shortcut})`}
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
