import { useEffect, useMemo, useState } from 'react';
import {
  exportTestToDocx,
  resolvePageSettingsTwips,
  type DocxExportMode,
} from '../core/docxExporter';
import { fileAdapter } from '../core/fileAdapter';
import {
  exportToMoodleGift,
  exportToOmrKeyCsv,
  exportToQtiXml,
  suggestExportFilename,
} from '../core/lmsExporters';
import type { TestDocument } from '../core/types';
import '../styles/export-modal.css';

export interface ExportOtherModalProps {
  doc: TestDocument;
  fileName: string;
  onClose: () => void;
  onExported: (message: string) => void;
}

type ExportFormat = 'docx' | 'gift' | 'qti' | 'csv';

const DOCX_MODE_LABELS: Record<DocxExportMode, string> = {
  student: 'Student Paper',
  key: 'Answer Key',
  solution: 'Solution',
  compactKey: 'Compact Key Grid',
};

const DOCX_MODE_SUFFIXES: Record<DocxExportMode, string | undefined> = {
  student: undefined,
  key: 'Answer Key',
  solution: 'Solution',
  compactKey: 'Compact Key',
};

export function ExportOtherModal({
  doc,
  fileName,
  onClose,
  onExported,
}: ExportOtherModalProps) {
  const [format, setFormat] = useState<ExportFormat>('docx');
  const [scope, setScope] = useState<'active' | 'all'>('active');

  // Word (.docx) options
  const [docxMode, setDocxMode] = useState<DocxExportMode>('student');
  const [docxIncludeNotes, setDocxIncludeNotes] = useState<boolean>(false);

  // Moodle GIFT options
  const [giftIncludeCategories, setGiftIncludeCategories] = useState<boolean>(true);
  const [giftIncludeFeedbackNotes, setGiftIncludeFeedbackNotes] = useState<boolean>(true);

  // QTI 2.1 options
  const [qtiTitle, setQtiTitle] = useState<string>(
    () => doc.documentOptions.titleGroup.title?.trim() || fileName.replace(/\.tst$/i, '') || 'FreeTST Assessment'
  );

  // OMR / ZipGrade CSV options
  const [csvPreset, setCsvPreset] = useState<'standard' | 'zipgrade'>('standard');

  const [copiedNotice, setCopiedNotice] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeCount = useMemo(
    () => doc.items.filter((it) => it.isActive).length,
    [doc.items]
  );

  const selectedItems = useMemo(
    () => (scope === 'active' ? doc.items.filter((it) => it.isActive) : doc.items),
    [doc.items, scope]
  );

  const stats = useMemo(() => {
    let mcq = 0;
    let saq = 0;
    let totalMarks = 0;
    for (const item of selectedItems) {
      totalMarks += item.marks || 0;
      if (item.type === 'MultipleChoice') mcq += 1;
      else saq += 1;
    }
    return { total: selectedItems.length, mcq, saq, totalMarks };
  }, [selectedItems]);

  const suggestedName = useMemo(() => {
    if (format === 'docx') {
      return suggestExportFilename(fileName, 'docx', DOCX_MODE_SUFFIXES[docxMode]);
    }
    if (format === 'gift') {
      return suggestExportFilename(fileName, 'gift');
    }
    if (format === 'qti') {
      return suggestExportFilename(fileName, 'xml', 'QTI');
    }
    return suggestExportFilename(
      fileName,
      'csv',
      csvPreset === 'zipgrade' ? 'ZipGrade Key' : 'Answer Key'
    );
  }, [format, fileName, docxMode, csvPreset]);

  const previewText = useMemo(() => {
    if (format === 'gift') {
      return exportToMoodleGift(doc, {
        scope,
        includeCategories: giftIncludeCategories,
        includeFeedbackNotes: giftIncludeFeedbackNotes,
      });
    }
    if (format === 'qti') {
      return exportToQtiXml(doc, {
        scope,
        title: qtiTitle,
      });
    }
    if (format === 'csv') {
      return exportToOmrKeyCsv(doc, {
        scope,
        preset: csvPreset,
      });
    }
    return '';
  }, [
    format,
    doc,
    scope,
    giftIncludeCategories,
    giftIncludeFeedbackNotes,
    qtiTitle,
    csvPreset,
  ]);

  const pageSummary = useMemo(() => {
    const ps = doc.documentOptions.pageSettings;
    const twips = resolvePageSettingsTwips(ps);
    const wIn = (twips.widthTwips / 1440).toFixed(2);
    const hIn = (twips.heightTwips / 1440).toFixed(2);
    const orient = twips.landscape ? 'Landscape' : 'Portrait';
    const marginTop = (twips.marginTopTwips / 1440).toFixed(2);
    const marginRight = (twips.marginRightTwips / 1440).toFixed(2);
    const marginBottom = (twips.marginBottomTwips / 1440).toFixed(2);
    const marginLeft = (twips.marginLeftTwips / 1440).toFixed(2);
    const margins =
      marginTop === marginBottom && marginLeft === marginRight
        ? `T/B ${marginTop}", L/R ${marginLeft}"`
        : `T ${marginTop}", R ${marginRight}", B ${marginBottom}", L ${marginLeft}"`;
    return {
      paper: `${ps.paperSizeKind || 'Letter'} (${wIn}" x ${hIn}", ${orient})`,
      margins,
    };
  }, [doc.documentOptions.pageSettings]);

  const handleDocxModeChange = (nextMode: DocxExportMode) => {
    setDocxMode(nextMode);
    if (nextMode === 'solution') {
      setDocxIncludeNotes(doc.solutionOptions.showNotes);
    } else if (nextMode === 'student') {
      setDocxIncludeNotes(false);
    }
  };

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

  const handleSave = async () => {
    if (stats.total === 0 || isSaving) return;
    setErrorMessage('');
    setIsSaving(true);
    try {
      if (format === 'docx') {
        const bytes = exportTestToDocx(doc, {
          mode: docxMode,
          scope,
          includeNotes: docxIncludeNotes,
        });
        const savedPath = await fileAdapter.saveBinaryFileAs(
          bytes,
          suggestedName,
          'Word Document',
          ['docx']
        );
        if (!savedPath) return;
        onExported(
          `Exported ${stats.total} question(s) (${DOCX_MODE_LABELS[docxMode]}) to ${savedPath}`
        );
        onClose();
        return;
      }

      const filterMeta =
        format === 'gift'
          ? { name: 'Moodle GIFT', extensions: ['gift', 'txt'], label: 'Moodle GIFT' }
          : format === 'qti'
            ? { name: 'IMS QTI XML', extensions: ['xml'], label: 'QTI 2.1 XML' }
            : { name: 'CSV Spreadsheet', extensions: ['csv'], label: 'CSV' };

      const savedPath = await fileAdapter.saveTextFileAs(
        previewText,
        suggestedName,
        filterMeta.name,
        filterMeta.extensions
      );
      if (!savedPath) return;
      onExported(`Exported ${stats.total} question(s) (${filterMeta.label}) to ${savedPath}`);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const saveButtonLabel =
    format === 'docx'
      ? 'Save .docx...'
      : format === 'gift'
        ? 'Save .gift...'
        : format === 'qti'
          ? 'Save .xml...'
          : 'Save .csv...';

  const opts = doc.documentOptions;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog modal-wide export-other-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span>Export Test (Word / LMS / OMR)</span>
          <button className="modal-close" onClick={onClose} aria-label="Close">
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="export-format-tabs" role="tablist" aria-label="Export format">
            <button
              type="button"
              role="tab"
              aria-selected={format === 'docx'}
              className={`export-format-tab${format === 'docx' ? ' active' : ''}`}
              onClick={() => {
                setFormat('docx');
                setErrorMessage('');
              }}
            >
              <span>Word Document</span>
              <span className="export-format-ext">.docx</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={format === 'gift'}
              className={`export-format-tab${format === 'gift' ? ' active' : ''}`}
              onClick={() => {
                setFormat('gift');
                setErrorMessage('');
              }}
            >
              <span>Moodle GIFT</span>
              <span className="export-format-ext">.gift</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={format === 'qti'}
              className={`export-format-tab${format === 'qti' ? ' active' : ''}`}
              onClick={() => {
                setFormat('qti');
                setErrorMessage('');
              }}
            >
              <span>QTI 2.1 XML</span>
              <span className="export-format-ext">.xml</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={format === 'csv'}
              className={`export-format-tab${format === 'csv' ? ' active' : ''}`}
              onClick={() => {
                setFormat('csv');
                setErrorMessage('');
              }}
            >
              <span>OMR / ZipGrade</span>
              <span className="export-format-ext">.csv</span>
            </button>
          </div>

          <div className="export-options-box">
            <div className="export-options-row">
              <label className="checkbox-label">
                Questions:
                <select
                  className="select-input"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as 'active' | 'all')}
                >
                  <option value="active">Active only ({activeCount})</option>
                  <option value="all">All questions ({doc.items.length})</option>
                </select>
              </label>

              {format === 'docx' && (
                <>
                  <label className="checkbox-label">
                    Document Mode:
                    <select
                      className="select-input"
                      value={docxMode}
                      onChange={(e) => handleDocxModeChange(e.target.value as DocxExportMode)}
                    >
                      <option value="student">Student Paper</option>
                      <option value="key">Answer Key</option>
                      <option value="solution">Solution</option>
                      <option value="compactKey">Compact Key Grid</option>
                    </select>
                  </label>

                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={docxIncludeNotes}
                      onChange={(e) => setDocxIncludeNotes(e.target.checked)}
                    />
                    Include notes
                  </label>
                </>
              )}

              {format === 'gift' && (
                <>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={giftIncludeCategories}
                      onChange={(e) => setGiftIncludeCategories(e.target.checked)}
                    />
                    Include $CATEGORY: headers
                  </label>

                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={giftIncludeFeedbackNotes}
                      onChange={(e) => setGiftIncludeFeedbackNotes(e.target.checked)}
                    />
                    Include notes as feedback (#notes)
                  </label>
                </>
              )}

              {format === 'csv' && (
                <label className="checkbox-label">
                  CSV Preset:
                  <select
                    className="select-input"
                    value={csvPreset}
                    onChange={(e) => setCsvPreset(e.target.value as 'standard' | 'zipgrade')}
                  >
                    <option value="standard">Standard Key Sheet (full metadata)</option>
                    <option value="zipgrade">ZipGrade Key CSV (Question,Key,Points)</option>
                  </select>
                </label>
              )}
            </div>

            {format === 'qti' && (
              <div className="export-options-row">
                <label className="checkbox-label" style={{ flex: 1 }}>
                  Assessment Title:
                  <input
                    type="text"
                    className="text-input export-title-input"
                    value={qtiTitle}
                    onChange={(e) => setQtiTitle(e.target.value)}
                    placeholder="FreeTST Assessment"
                  />
                </label>
              </div>
            )}

            {format === 'csv' && csvPreset === 'zipgrade' && stats.saq > 0 && (
              <div className="export-hint-note">
                ZipGrade CSV numbers MCQs sequentially (1..{stats.mcq}) with uppercase A–E keys;{' '}
                {stats.saq} SAQ item{stats.saq === 1 ? '' : 's'} will be listed below as manual-grading rows.
              </div>
            )}
          </div>

          <div>
            <div className="export-preview-meta">
              <span className="field-label" style={{ marginBottom: 0 }}>
                {format === 'docx'
                  ? `Word Document Summary (${stats.total} question${stats.total === 1 ? '' : 's'})`
                  : `Live Preview (${stats.total} question${stats.total === 1 ? '' : 's'}, ${stats.mcq} MCQ / ${stats.saq} SAQ)`}
              </span>
              <span className="export-filename-badge" title={suggestedName}>
                {suggestedName}
              </span>
            </div>

            {format === 'docx' ? (
              <div className="export-docx-summary">
                <div className="export-docx-grid">
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Mode</span>
                    <span className="export-docx-v">{DOCX_MODE_LABELS[docxMode]}</span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Questions</span>
                    <span className="export-docx-v">
                      {stats.total} ({stats.mcq} MCQ, {stats.saq} SAQ) — {stats.totalMarks} marks
                    </span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Page Size</span>
                    <span className="export-docx-v">{pageSummary.paper}</span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Margins</span>
                    <span className="export-docx-v">{pageSummary.margins}</span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Typography</span>
                    <span className="export-docx-v">
                      {opts.fontFamily || 'Calibri'} {opts.fontSizePt || 11}pt
                    </span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Layout</span>
                    <span className="export-docx-v">
                      {docxMode === 'compactKey'
                        ? 'Multi-column Answer Grid Table'
                        : `${opts.columns} column${opts.columns === 1 ? '' : 's'}, MCQ ${opts.mcLettering}`}
                    </span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Marks &amp; Notes</span>
                    <span className="export-docx-v">
                      {opts.showMarks ? `Marks: ${opts.marksFormat}` : 'Marks hidden'} |{' '}
                      {docxIncludeNotes ? 'Notes included' : 'Notes hidden'}
                    </span>
                  </div>
                  <div className="export-docx-kv">
                    <span className="export-docx-k">Title / Header</span>
                    <span className="export-docx-v">
                      {opts.titleGroup.title?.trim() || '(Untitled)'}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="export-docx-sample-title">
                    Included Items Preview (first {Math.min(6, selectedItems.length)} of{' '}
                    {selectedItems.length})
                  </div>
                  <div className="export-docx-sample-list">
                    {selectedItems.length === 0 ? (
                      <div className="export-docx-more">No questions selected for export.</div>
                    ) : (
                      <>
                        {selectedItems.slice(0, 6).map((item, idx) => {
                          const keySummary =
                            item.type === 'MultipleChoice'
                              ? item.choices
                                  .map((c, cIdx) => {
                                    if (!c.isCorrect) return null;
                                    if (opts.mcLettering === 'LowerAlpha') {
                                      return String.fromCharCode(97 + cIdx);
                                    }
                                    if (opts.mcLettering === 'Numeric') {
                                      return String(cIdx + 1);
                                    }
                                    return String.fromCharCode(65 + cIdx);
                                  })
                                  .filter(Boolean)
                                  .join(', ') || '—'
                              : item.answer.trim().split(/\r?\n/)[0] || '(no answer)';
                          return (
                            <div key={item.id} className="export-docx-sample-row">
                              <span className="export-docx-sample-num">{idx + 1}.</span>
                              <span
                                className={`export-type-pill${
                                  item.type === 'ShortAnswer' ? ' is-saq' : ''
                                }`}
                              >
                                {item.type === 'MultipleChoice' ? 'MCQ' : 'SAQ'}
                              </span>
                              <span className="export-docx-sample-stem">
                                {item.stem.trim().replace(/\s+/g, ' ') || '(empty stem)'}
                              </span>
                              {docxMode !== 'student' && (
                                <span className="export-docx-sample-key" title={keySummary}>
                                  Key: {keySummary}
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {selectedItems.length > 6 && (
                          <div className="export-docx-more">
                            ...and {selectedItems.length - 6} more question
                            {selectedItems.length - 6 === 1 ? '' : 's'}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <textarea
                id="export-other-preview"
                className="text-area export-preview-area"
                rows={13}
                readOnly
                value={previewText}
                placeholder="No questions to export."
              />
            )}
          </div>

          {errorMessage && <div className="warning-box">Export failed: {errorMessage}</div>}
        </div>

        <div className="modal-footer">
          {copiedNotice && (
            <span className="status-msg" style={{ marginRight: 'auto' }}>
              {copiedNotice}
            </span>
          )}
          {format !== 'docx' && (
            <button
              type="button"
              className="btn"
              onClick={() => void handleCopy()}
              disabled={stats.total === 0 || !previewText}
            >
              Copy Text
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleSave()}
            disabled={stats.total === 0 || isSaving}
          >
            {isSaving ? 'Saving...' : saveButtonLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
