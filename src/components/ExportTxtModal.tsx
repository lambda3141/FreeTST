import { useMemo, useState } from 'react';
import { fileAdapter } from '../core/fileAdapter';
import { exportQuestionsToTxt, suggestTxtFilename } from '../core/txtExporter';
import type { DocumentOptions, QuestionItem } from '../core/types';

export interface ExportTxtModalProps {
  items: QuestionItem[];
  fileName: string;
  defaultMcLettering: DocumentOptions['mcLettering'];
  onClose: () => void;
  onExported: (message: string) => void;
}

export function ExportTxtModal({
  items,
  fileName,
  defaultMcLettering,
  onClose,
  onExported,
}: ExportTxtModalProps) {
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [includeAnswers, setIncludeAnswers] = useState<boolean>(true);
  const [includeNumbers, setIncludeNumbers] = useState<boolean>(true);
  const [includeNotes, setIncludeNotes] = useState<boolean>(false);
  const [mcLettering, setMcLettering] = useState<DocumentOptions['mcLettering']>(
    defaultMcLettering === 'Numeric' ? 'UpperAlpha' : defaultMcLettering
  );
  const [copiedNotice, setCopiedNotice] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  const exportedCount = useMemo(
    () => (scope === 'active' ? items.filter((it) => it.isActive).length : items.length),
    [items, scope]
  );

  const previewText = useMemo(
    () =>
      exportQuestionsToTxt(items, {
        scope,
        includeAnswers,
        includeNumbers,
        includeNotes,
        mcLettering,
        lineEnding: '\r\n',
      }),
    [items, scope, includeAnswers, includeNumbers, includeNotes, mcLettering]
  );

  const handleCopy = async () => {
    if (!previewText) return;
    try {
      await navigator.clipboard.writeText(previewText);
      setCopiedNotice('Copied to clipboard');
      setTimeout(() => setCopiedNotice(''), 2000);
    } catch {
      setCopiedNotice('Clipboard copy unavailable');
    }
  };

  const handleSaveTxt = async () => {
    if (exportedCount === 0) return;
    setErrorMessage('');
    try {
      const suggested = suggestTxtFilename(fileName);
      const savedPath = await fileAdapter.saveTxtFileAs(previewText, suggested);
      if (!savedPath) return;
      onExported(`Exported ${exportedCount} question(s) to ${savedPath}`);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Export Questions to .txt</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="form-row">
            <label className="checkbox-label">
              Questions:
              <select
                className="select-input"
                value={scope}
                onChange={(e) => setScope(e.target.value as 'active' | 'all')}
              >
                <option value="active">
                  Active only ({items.filter((it) => it.isActive).length})
                </option>
                <option value="all">All questions ({items.length})</option>
              </select>
            </label>

            <label className="checkbox-label">
              MCQ Labels:
              <select
                className="select-input"
                value={mcLettering}
                onChange={(e) =>
                  setMcLettering(e.target.value as DocumentOptions['mcLettering'])
                }
              >
                <option value="UpperAlpha">A. B. C. D.</option>
                <option value="LowerAlpha">a. b. c. d.</option>
                <option value="Numeric">1. 2. 3. 4.</option>
              </select>
            </label>
          </div>

          <div className="form-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={includeAnswers}
                onChange={(e) => setIncludeAnswers(e.target.checked)}
              />
              Include answers (Answer: / Model answer:)
            </label>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={includeNumbers}
                onChange={(e) => setIncludeNumbers(e.target.checked)}
              />
              Include question numbers
            </label>

            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => setIncludeNotes(e.target.checked)}
              />
              Include notes
            </label>
          </div>

          <div>
            <label className="field-label" htmlFor="export-txt-preview">
              Preview ({exportedCount} question{exportedCount === 1 ? '' : 's'})
            </label>
            <textarea
              id="export-txt-preview"
              className="text-area export-preview-area"
              rows={13}
              readOnly
              value={previewText}
              placeholder="No questions to export."
            />
          </div>

          {errorMessage && <div className="warning-box">Export failed: {errorMessage}</div>}
        </div>

        <div className="modal-footer">
          {copiedNotice && (
            <span className="status-msg" style={{ marginRight: 'auto' }}>
              {copiedNotice}
            </span>
          )}
          <button className="btn" onClick={handleCopy} disabled={exportedCount === 0}>
            Copy Text
          </button>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void handleSaveTxt()}
            disabled={exportedCount === 0}
          >
            Save .txt...
          </button>
        </div>
      </div>
    </div>
  );
}
