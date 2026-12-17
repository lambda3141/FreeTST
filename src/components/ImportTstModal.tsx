import { useMemo, useState } from 'react';
import { fileAdapter } from '../core/fileAdapter';
import {
  parseTstForImport,
  type TstImportBatchResult,
  type TstImportFileInput,
} from '../core/tstImporter';
import type { QuestionItem } from '../core/types';

export interface ImportTstModalProps {
  existingItems: QuestionItem[];
  initialFiles?: TstImportFileInput[];
  onClose: () => void;
  onImport: (items: QuestionItem[], mode: 'append' | 'replace', sourceSummary?: string) => void;
}

type TypeFilter = 'all' | 'MultipleChoice' | 'ShortAnswer';

export function ImportTstModal({
  existingItems,
  initialFiles,
  onClose,
  onImport,
}: ImportTstModalProps) {
  const [loadedFiles, setLoadedFiles] = useState<TstImportFileInput[]>(() => initialFiles ?? []);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [activeOnly, setActiveOnly] = useState<boolean>(false);
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());

  const batch: TstImportBatchResult | null = useMemo(() => {
    if (loadedFiles.length === 0) return null;
    return parseTstForImport(loadedFiles, existingItems);
  }, [loadedFiles, existingItems]);

  const visibleEntries = useMemo(() => {
    if (!batch) return [];
    return batch.entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.item.type !== typeFilter) return false;
      if (activeOnly && !entry.item.isActive) return false;
      if (skipDuplicates && entry.isDuplicateInCurrent) return false;
      return true;
    });
  }, [batch, typeFilter, activeOnly, skipDuplicates]);

  const selectedEntries = useMemo(
    () => visibleEntries.filter((entry) => !excludedIds.has(entry.item.id)),
    [visibleEntries, excludedIds]
  );

  const handlePickFiles = async () => {
    const opened = await fileAdapter.openTstFiles();
    if (opened.length === 0) return;
    setLoadedFiles(opened.map((f) => ({ name: f.name, content: f.content })));
    setExcludedIds(new Set());
  };

  const handleAddMoreFiles = async () => {
    const opened = await fileAdapter.openTstFiles();
    if (opened.length === 0) return;
    setLoadedFiles((prev) => [
      ...prev,
      ...opened.map((f) => ({ name: f.name, content: f.content })),
    ]);
  };

  const toggleItem = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      for (const entry of visibleEntries) {
        next.delete(entry.item.id);
      }
      return next;
    });
  };

  const handleDeselectAllVisible = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      for (const entry of visibleEntries) {
        next.add(entry.item.id);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    if (selectedEntries.length === 0) return;
    const items = selectedEntries.map((entry) => entry.item);
    const fileLabel =
      loadedFiles.length === 1 ? loadedFiles[0].name : `${loadedFiles.length} .tst files`;
    onImport(items, importMode, `from ${fileLabel}`);
    onClose();
  };

  const duplicateCount = useMemo(
    () => (batch ? batch.entries.filter((e) => e.isDuplicateInCurrent).length : 0),
    [batch]
  );

  const showSourceColumn = loadedFiles.length > 1;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Import Questions from .tst</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="form-row">
            <button className="btn" onClick={handlePickFiles}>
              Choose .tst File(s)...
            </button>
            {loadedFiles.length > 0 && (
              <button className="btn" onClick={handleAddMoreFiles}>
                + Add More .tst...
              </button>
            )}
            <label className="checkbox-label" style={{ marginLeft: 'auto' }}>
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

          {batch && (
            <>
              <div className="editor-section">
                {batch.files.map((file, idx) => (
                  <div key={`${file.fileName}-${idx}`} className="import-file-row">
                    <span>
                      <strong>{file.fileName}</strong>
                      {file.error ? (
                        <span className="import-error"> — {file.error}</span>
                      ) : (
                        <>
                          {' '}
                          ({file.itemCount} question{file.itemCount === 1 ? '' : 's'}:{' '}
                          {file.mcqCount} MCQ, {file.saqCount} SAQ
                          {file.skippedUnsupportedCount > 0 && (
                            <span className="import-warn-inline">
                              ; skipped {file.skippedUnsupportedCount} unsupported:{' '}
                              {file.skippedTypes.join(', ')}
                            </span>
                          )}
                          )
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>

              <div className="form-row">
                <label className="checkbox-label">
                  Type:
                  <select
                    className="select-input"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                  >
                    <option value="all">All ({batch.entries.length})</option>
                    <option value="MultipleChoice">MCQ only</option>
                    <option value="ShortAnswer">SAQ only</option>
                  </select>
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={activeOnly}
                    onChange={(e) => setActiveOnly(e.target.checked)}
                  />
                  Active only
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    disabled={duplicateCount === 0}
                  />
                  Skip duplicates in current test ({duplicateCount})
                </label>

                <div className="design-list-bar-group" style={{ marginLeft: 'auto' }}>
                  <button
                    className="btn btn-sm"
                    onClick={handleSelectAllVisible}
                    disabled={visibleEntries.length === 0}
                  >
                    Select All
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={handleDeselectAllVisible}
                    disabled={visibleEntries.length === 0}
                  >
                    Select None
                  </button>
                </div>
              </div>

              <div className="import-list-wrap">
                <table className="item-table">
                  <thead>
                    <tr>
                      <th className="col-active">Inc</th>
                      <th className="col-num">#</th>
                      <th className="col-type">Type</th>
                      <th className="col-marks">Marks</th>
                      {showSourceColumn && <th className="col-source">File</th>}
                      <th className="col-stem">Stem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={showSourceColumn ? 6 : 5}
                          style={{ textAlign: 'center', color: '#555', padding: 12 }}
                        >
                          No questions match the current filters.
                        </td>
                      </tr>
                    ) : (
                      visibleEntries.map((entry, idx) => {
                        const checked = !excludedIds.has(entry.item.id);
                        const stemPreview =
                          entry.item.stem.replace(/\s+/g, ' ').trim() || '(empty stem)';
                        return (
                          <tr
                            key={entry.item.id}
                            className={!entry.item.isActive ? 'inactive' : undefined}
                            onClick={() => toggleItem(entry.item.id)}
                          >
                            <td className="col-active" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleItem(entry.item.id)}
                              />
                            </td>
                            <td className="col-num">{idx + 1}</td>
                            <td className="col-type">
                              {entry.item.type === 'MultipleChoice' ? 'MCQ' : 'SAQ'}
                            </td>
                            <td className="col-marks">{entry.item.marks}</td>
                            {showSourceColumn && (
                              <td className="col-source" title={entry.sourceFile}>
                                {entry.sourceFile}
                              </td>
                            )}
                            <td className="col-stem" title={entry.item.stem}>
                              {entry.isDuplicateInCurrent && (
                                <span className="dup-badge" title="Stem already exists in current test">
                                  DUP
                                </span>
                              )}
                              {stemPreview}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {!batch && (
            <div className="empty-editor">
              Choose one or more Schoolhouse Test (.tst) files to preview and import questions into
              the current test.
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={selectedEntries.length === 0}
            onClick={handleConfirm}
          >
            Import {selectedEntries.length} Question(s)
          </button>
        </div>
      </div>
    </div>
  );
}
