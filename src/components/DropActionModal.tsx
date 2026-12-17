import { useEffect } from 'react';
import type { ClassifiedDrop } from '../core/fileDrop';

export interface DropActionModalProps {
  drop: ClassifiedDrop;
  currentFileName: string;
  canOpenNewWindow: boolean;
  canOpenInCurrentWindow: boolean;
  onImportIntoCurrent: () => void;
  onOpenInNewWindow: () => void;
  onOpenInCurrentWindow?: () => void;
  onClose: () => void;
}

export function DropActionModal({
  drop,
  currentFileName,
  canOpenNewWindow,
  canOpenInCurrentWindow,
  onImportIntoCurrent,
  onOpenInNewWindow,
  onOpenInCurrentWindow,
  onClose,
}: DropActionModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const count = drop.supported.length;
  const newWindowLabel =
    count > 1 ? `Open as New Tests (${count} Windows)` : 'Open as New Test in New Window';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog drop-action-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{count === 1 ? 'File Dropped' : `${count} Files Dropped`}</span>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            X
          </button>
        </div>

        <div className="modal-body">
          <div>
            Choose how to handle the dropped {count === 1 ? 'file' : 'files'} with{' '}
            <strong>{currentFileName}</strong>:
          </div>

          <div className="drop-file-list">
            {drop.supported.map((entry, idx) => (
              <div key={`${entry.name}-${idx}`} className="drop-file-row">
                <span className="drop-file-badge">{entry.kind.toUpperCase()}</span>
                <span className="drop-file-name" title={entry.path ?? entry.name}>
                  {entry.name}
                </span>
              </div>
            ))}
          </div>

          {drop.unsupportedNames.length > 0 && (
            <div className="warning-box">
              Ignored unsupported {drop.unsupportedNames.length === 1 ? 'file' : 'files'}:{' '}
              {drop.unsupportedNames.join(', ')}
            </div>
          )}

          <div className="drop-action-choices">
            <button
              className="btn btn-primary drop-action-btn"
              onClick={onImportIntoCurrent}
            >
              <span className="drop-action-title">Import into Current Test</span>
              <span className="drop-action-desc">
                Open the import preview to add or replace questions in {currentFileName}.
              </span>
            </button>

            <button
              className="btn drop-action-btn"
              onClick={onOpenInNewWindow}
              disabled={!canOpenNewWindow}
              title={
                canOpenNewWindow
                  ? undefined
                  : 'Opening a new window requires the FreeTST desktop app.'
              }
            >
              <span className="drop-action-title">{newWindowLabel}</span>
              <span className="drop-action-desc">
                {drop.txtFiles.length > 0 && drop.tstFiles.length === 0
                  ? 'Launch a new window and open the .txt import dialog.'
                  : 'Launch a separate FreeTST window without changing the current test.'}
              </span>
            </button>

            {canOpenInCurrentWindow && onOpenInCurrentWindow && (
              <button className="btn drop-action-btn" onClick={onOpenInCurrentWindow}>
                <span className="drop-action-title">Open in This Window</span>
                <span className="drop-action-desc">
                  Load this .tst directly into the current blank window.
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
