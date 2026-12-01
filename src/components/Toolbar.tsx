import type { ViewMode } from '../core/types';

export interface ToolbarProps {
  viewMode: ViewMode;
  onChangeView: (mode: ViewMode) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenImport: () => void;
  onAddMcq: () => void;
  onAddSaq: () => void;
  onDeleteSelected: () => void;
  canDelete: boolean;
  onOpenRandomize: () => void;
  onOpenFindReplace: () => void;
  onOpenDuplicates: () => void;
  onPrint: () => void;
}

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
  onOpenImport,
  onAddMcq,
  onAddSaq,
  onDeleteSelected,
  canDelete,
  onOpenRandomize,
  onOpenFindReplace,
  onOpenDuplicates,
  onPrint,
}: ToolbarProps) {
  return (
    <header className="toolbar">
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
        <button className="btn" onClick={onOpenImport} title="Import questions from .txt">
          Import .txt
        </button>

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
        <button className="btn" onClick={onPrint} title="Print or Save PDF (Ctrl+P)">
          Print/PDF
        </button>
      </div>

      <nav className="view-tabs" aria-label="Views">
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            className={`view-tab${viewMode === tab.id ? ' active' : ''}`}
            onClick={() => onChangeView(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </header>
  );
}
