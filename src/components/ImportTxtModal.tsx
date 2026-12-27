import { useMemo, useState } from 'react';
import { fileAdapter } from '../core/fileAdapter';
import { importTxtQuestions } from '../core/txtImporter';
import type { QuestionItem, TxtImportFormat } from '../core/types';

export interface ImportTxtModalProps {
  initialFile?: { name: string; content: string };
  onClose: () => void;
  onImport: (items: QuestionItem[], mode: 'append' | 'replace', sourceName?: string) => void;
}

export function ImportTxtModal({ initialFile, onClose, onImport }: ImportTxtModalProps) {
  const [rawText, setRawText] = useState(() => initialFile?.content ?? '');
  const [format, setFormat] = useState<TxtImportFormat>('auto');
  const [defaultMarks, setDefaultMarks] = useState<number>(1);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [sourceName, setSourceName] = useState<string>(() => initialFile?.name ?? '');

  const preview = useMemo(() => {
    if (!rawText.trim()) return null;
    return importTxtQuestions(rawText, { format, defaultMarks });
  }, [rawText, format, defaultMarks]);

  const previewTypeCounts = useMemo(() => {
    if (!preview) return null;
    let mcq = 0;
    let saq = 0;
    for (const item of preview.items) {
      if (item.type === 'MultipleChoice') {
        mcq += 1;
      } else {
        saq += 1;
      }
    }
    return { mcq, saq };
  }, [preview]);

  const handlePickFile = async () => {
    const opened = await fileAdapter.openTxtFile();
    if (opened) {
      setRawText(opened.content);
      setSourceName(opened.name);
    }
  };

  const handleConfirm = () => {
    if (!preview || preview.items.length === 0) return;
    onImport(preview.items, importMode, sourceName || undefined);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Import Questions from .txt</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="form-row">
            <button className="btn" onClick={handlePickFile}>
              Choose .txt File...
            </button>
            {sourceName && <span>File: {sourceName}</span>}
          </div>

          <div className="form-row">
            <label className="checkbox-label">
              Format:
              <select
                className="select-input"
                value={format}
                onChange={(e) => setFormat(e.target.value as TxtImportFormat)}
              >
                <option value="auto">Auto-detect (MCQ, SAQ, or Mixed)</option>
                <option value="mixed">Mixed (MCQ + SAQ)</option>
                <option value="mcq">MCQ</option>
                <option value="saq">SAQ</option>
              </select>
            </label>

            <label className="checkbox-label">
              Default Marks:
              <input
                type="number"
                className="number-input"
                min={0}
                step={0.5}
                value={defaultMarks}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDefaultMarks(Number.isNaN(v) || v < 0 ? 0 : v);
                }}
              />
            </label>

            <label className="checkbox-label">
              Mode:
              <select
                className="select-input"
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'append' | 'replace')}
              >
                <option value="append">Append to current test</option>
                <option value="replace">Replace current questions</option>
              </select>
            </label>
          </div>

          <div>
            <label className="field-label" htmlFor="import-txt-area">
              Paste or review plain text
            </label>
            <textarea
              id="import-txt-area"
              className="text-area"
              rows={10}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste MCQ, SAQ, or mixed exam text here, or click Choose .txt File..."
            />
          </div>

          {preview && (
            <div className="editor-section">
              <div>
                Detected: <strong>{preview.detectedFormat.toUpperCase()}</strong> | Parsed:{' '}
                <strong>{preview.items.length}</strong> question(s)
                {previewTypeCounts && previewTypeCounts.mcq > 0 && previewTypeCounts.saq > 0 && (
                  <>
                    {' '}
                    (<strong>{previewTypeCounts.mcq} MCQ</strong>,{' '}
                    <strong>{previewTypeCounts.saq} SAQ</strong>)
                  </>
                )}{' '}
                | Warnings: <strong>{preview.warnings.length}</strong>
              </div>
              {preview.warnings.length > 0 && (
                <div className="warning-box">
                  {preview.warnings.map((w, idx) => (
                    <div key={idx}>
                      Line {w.lineNumber} (Block {w.blockIndex + 1}): {w.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={!preview || preview.items.length === 0}
            onClick={handleConfirm}
          >
            Import {preview ? preview.items.length : 0} Question(s)
          </button>
        </div>
      </div>
    </div>
  );
}
