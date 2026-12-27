import { useEffect, useMemo, useState } from 'react';
import { fileAdapter } from '../core/fileAdapter';
import { buildVersionCrossReference, computeAnswerKeyStats } from '../core/keyStats';
import {
  generateTestVersions,
  randomizeTestDocument,
  type ExtendedRandomizeOptions,
} from '../core/randomizer';
import { serializeTstXml } from '../core/tstSerializer';
import type { TestDocument } from '../core/types';
import '../styles/quality-modals.css';

export interface RandomizeModalProps {
  currentVersion: number;
  onClose: () => void;
  onRandomize: (options: ExtendedRandomizeOptions) => void;
  doc?: TestDocument;
  fileName?: string;
  onStatusMessage?: (msg: string) => void;
}

type RandomizeTab = 'current' | 'versions';

interface BatchDirFileAdapter {
  pickDirectory?: () => Promise<string | null>;
  writeTextFileToDir?: (dirPath: string, fileName: string, content: string) => Promise<string>;
}

function stripExtension(name: string): string {
  const cleaned = name.trim().replace(/\.(tst|xml)$/i, '').trim();
  return cleaned || 'Exam';
}

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_');
}

function downloadTextFileBrowser(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function randomSeed(): number {
  return Math.floor(Math.random() * 900000) + 100000;
}

export function RandomizeModal({
  currentVersion,
  onClose,
  onRandomize,
  doc,
  fileName,
  onStatusMessage,
}: RandomizeModalProps) {
  const [activeTab, setActiveTab] = useState<RandomizeTab>('current');

  // Shared / Current Shuffle options
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleChoices, setShuffleChoices] = useState(true);
  const [autoLockSpecialChoices, setAutoLockSpecialChoices] = useState(true);
  const [balancedShuffle, setBalancedShuffle] = useState(true);
  const [seed, setSeed] = useState<number>(() => randomSeed());
  const [versionNumber, setVersionNumber] = useState<number>(currentVersion + 1);

  // Multi-version options
  const [versionCount, setVersionCount] = useState<number>(3);
  const [labelStyle, setLabelStyle] = useState<'alpha' | 'numeric'>('alpha');
  const [updateTitle, setUpdateTitle] = useState<boolean>(true);
  const [includeCrossRefCsv, setIncludeCrossRefCsv] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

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

  const currentKeyStats = useMemo(
    () => (doc ? computeAnswerKeyStats(doc.items) : null),
    [doc]
  );

  const previewShuffledStats = useMemo(() => {
    if (!doc || (!shuffleQuestions && !shuffleChoices)) return null;
    const previewDoc = randomizeTestDocument(doc, {
      shuffleQuestions,
      shuffleChoices,
      seed,
      versionNumber,
      autoLockSpecialChoices,
      balancedShuffle: shuffleChoices && balancedShuffle,
    });
    return computeAnswerKeyStats(previewDoc.items);
  }, [
    doc,
    shuffleQuestions,
    shuffleChoices,
    seed,
    versionNumber,
    autoLockSpecialChoices,
    balancedShuffle,
  ]);

  const previewVersions = useMemo(() => {
    if (!doc || activeTab !== 'versions') return [];
    const safeCount = Math.max(2, Math.min(6, versionCount));
    return generateTestVersions(doc, {
      count: safeCount,
      baseSeed: seed,
      shuffleQuestions,
      shuffleChoices,
      autoLockSpecialChoices,
      balancedShuffle: shuffleChoices && balancedShuffle,
      labelStyle,
      updateTitle,
    });
  }, [
    doc,
    activeTab,
    versionCount,
    seed,
    shuffleQuestions,
    shuffleChoices,
    autoLockSpecialChoices,
    balancedShuffle,
    labelStyle,
    updateTitle,
  ]);

  const baseName = useMemo(
    () => sanitizeFilename(stripExtension(fileName ?? 'Exam')),
    [fileName]
  );

  const handleApplyCurrent = () => {
    onRandomize({
      shuffleQuestions,
      shuffleChoices,
      seed,
      versionNumber,
      autoLockSpecialChoices,
      balancedShuffle: shuffleChoices && balancedShuffle,
    });
    onClose();
  };

  const handleGenerateVersions = async () => {
    if (!doc || previewVersions.length === 0) return;
    setIsExporting(true);
    setExportFeedback(null);

    try {
      const filesToWrite: Array<{ name: string; content: string; mime: string }> =
        previewVersions.map((v) => ({
          name: sanitizeFilename(`${baseName} - ${v.label}.tst`),
          content: serializeTstXml(v.doc),
          mime: 'application/xml;charset=utf-8',
        }));

      if (includeCrossRefCsv) {
        filesToWrite.push({
          name: sanitizeFilename(`${baseName} - Cross Reference.csv`),
          content: buildVersionCrossReference(previewVersions, doc),
          mime: 'text/csv;charset=utf-8',
        });
      }

      const dirAdapter: BatchDirFileAdapter = fileAdapter;

      if (
        fileAdapter.isNative() &&
        typeof dirAdapter.pickDirectory === 'function' &&
        typeof dirAdapter.writeTextFileToDir === 'function'
      ) {
        const targetDir = await dirAdapter.pickDirectory();
        if (!targetDir) {
          setIsExporting(false);
          return;
        }
        for (const f of filesToWrite) {
          await dirAdapter.writeTextFileToDir(targetDir, f.name, f.content);
        }
        const msg = `Generated ${previewVersions.length} version(s)${
          includeCrossRefCsv ? ' + cross-reference CSV' : ''
        } in ${targetDir}`;
        setExportFeedback({ kind: 'success', text: msg });
        onStatusMessage?.(msg);
      } else {
        for (let i = 0; i < filesToWrite.length; i++) {
          const f = filesToWrite[i];
          if (i === 0) {
            downloadTextFileBrowser(f.content, f.name, f.mime);
          } else {
            await new Promise<void>((resolve) => {
              setTimeout(() => {
                downloadTextFileBrowser(f.content, f.name, f.mime);
                resolve();
              }, 120);
            });
          }
        }
        const msg = `Downloaded ${previewVersions.length} version(s)${
          includeCrossRefCsv ? ' + cross-reference CSV' : ''
        }`;
        setExportFeedback({ kind: 'success', text: msg });
        onStatusMessage?.(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setExportFeedback({ kind: 'error', text: `Failed to generate versions: ${msg}` });
    } finally {
      setIsExporting(false);
    }
  };

  const shownStats = previewShuffledStats ?? currentKeyStats;
  const expectedPct =
    shownStats && shownStats.maxChoiceCount >= 2 ? 100 / shownStats.maxChoiceCount : 25;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog modal-randomize"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Randomize Test"
      >
        <div className="modal-header">
          <span>Randomize Test &amp; Paper Versions</span>
          <button type="button" className="modal-close" onClick={onClose} title="Close">
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="qm-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'current'}
              className={`qm-tab${activeTab === 'current' ? ' active' : ''}`}
              onClick={() => setActiveTab('current')}
            >
              Shuffle Current Test
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'versions'}
              className={`qm-tab${activeTab === 'versions' ? ' active' : ''}`}
              onClick={() => setActiveTab('versions')}
            >
              Generate Paper A / B / C...
            </button>
          </div>

          {activeTab === 'current' && (
            <>
              <div className="qm-section">
                <span className="qm-section-title">Shuffle Options</span>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                  />
                  Shuffle question order
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={shuffleChoices}
                    onChange={(e) => setShuffleChoices(e.target.checked)}
                  />
                  Shuffle unlocked MCQ choices (keeps locked choices in place)
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={autoLockSpecialChoices}
                    disabled={!shuffleChoices}
                    onChange={(e) => setAutoLockSpecialChoices(e.target.checked)}
                  />
                  Auto-lock numeric sets &amp; &quot;All/None of the above&quot; choices
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={balancedShuffle}
                    disabled={!shuffleChoices}
                    onChange={(e) => setBalancedShuffle(e.target.checked)}
                  />
                  Balanced answer-key shuffle (minimize streaks &amp; uneven A/B/C/D spread)
                </label>

                <div className="form-row">
                  <label className="checkbox-label">
                    Seed:
                    <input
                      type="number"
                      className="number-input"
                      style={{ width: 100 }}
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value) || 0)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSeed(randomSeed())}
                  >
                    New Seed
                  </button>

                  <label className="checkbox-label">
                    Test Version:
                    <input
                      type="number"
                      className="number-input"
                      min={1}
                      value={versionNumber}
                      onChange={(e) =>
                        setVersionNumber(Math.max(1, Number(e.target.value) || 1))
                      }
                    />
                  </label>
                </div>
              </div>

              {shownStats && (
                <div className="qm-key-panel">
                  <div className="qm-key-header">
                    <span className="qm-key-title">
                      {previewShuffledStats
                        ? 'Projected Answer-Key Balance (After Shuffle)'
                        : 'Current Answer-Key Balance'}
                    </span>
                    {shownStats.totalActiveMcq > 0 && (
                      shownStats.isImbalanced ? (
                        <span className="qm-badge qm-badge-warn">Imbalanced</span>
                      ) : (
                        <span className="qm-badge qm-badge-ok">Balanced</span>
                      )
                    )}
                  </div>

                  {shownStats.totalActiveMcq === 0 ? (
                    <div className="qm-note-text">No active MCQs in current test.</div>
                  ) : (
                    <>
                      <div className="qm-key-bars">
                        {shownStats.distribution.map((entry) => {
                          const isSkewed =
                            shownStats.keyedMcqCount >= 4 &&
                            Math.abs(entry.percentage - expectedPct) > 15;
                          return (
                            <div key={entry.letter} className="qm-key-row">
                              <span className="qm-key-letter">{entry.letter}</span>
                              <div className="qm-key-track">
                                <div
                                  className={`qm-key-fill${isSkewed ? ' is-skewed' : ''}`}
                                  style={{ width: `${Math.min(100, entry.percentage)}%` }}
                                />
                              </div>
                              <span className="qm-key-meta">
                                {entry.count} ({entry.percentage.toFixed(1)}%)
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="qm-key-footer">
                        <span>
                          {shownStats.maxStreak.length > 0
                            ? `Longest streak: ${shownStats.maxStreak.length} × ${shownStats.maxStreak.letter} (Q#${shownStats.maxStreak.startQuestionNumber})`
                            : 'No keyed MCQs'}
                        </span>
                        {currentKeyStats && previewShuffledStats && currentKeyStats.maxStreak.length > 0 && (
                          <span>
                            Current before shuffle: max streak {currentKeyStats.maxStreak.length}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'versions' && (
            <>
              {!doc ? (
                <div className="qm-empty-box">
                  Current test document is required to generate multiple paper versions.
                </div>
              ) : (
                <>
                  <div className="qm-section">
                    <span className="qm-section-title">Batch Version Settings</span>
                    <div className="form-row">
                      <label className="checkbox-label">
                        Versions:
                        <select
                          className="select-input"
                          value={versionCount}
                          onChange={(e) => setVersionCount(Number(e.target.value))}
                        >
                          {[2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              {n} versions
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="checkbox-label">
                        Label style:
                        <select
                          className="select-input"
                          value={labelStyle}
                          onChange={(e) =>
                            setLabelStyle(e.target.value === 'numeric' ? 'numeric' : 'alpha')
                          }
                        >
                          <option value="alpha">Paper A, Paper B, Paper C...</option>
                          <option value="numeric">Version 1, Version 2, Version 3...</option>
                        </select>
                      </label>
                    </div>

                    <div className="form-row">
                      <label className="checkbox-label">
                        Base Seed:
                        <input
                          type="number"
                          className="number-input"
                          style={{ width: 100 }}
                          value={seed}
                          onChange={(e) => setSeed(Number(e.target.value) || 0)}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setSeed(randomSeed())}
                      >
                        New Seed
                      </button>
                    </div>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={shuffleQuestions}
                        onChange={(e) => setShuffleQuestions(e.target.checked)}
                      />
                      Shuffle question order per version
                    </label>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={shuffleChoices}
                        onChange={(e) => setShuffleChoices(e.target.checked)}
                      />
                      Shuffle unlocked MCQ choices per version
                    </label>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={autoLockSpecialChoices}
                        disabled={!shuffleChoices}
                        onChange={(e) => setAutoLockSpecialChoices(e.target.checked)}
                      />
                      Auto-lock numeric sets &amp; &quot;All/None of the above&quot; choices
                    </label>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={balancedShuffle}
                        disabled={!shuffleChoices}
                        onChange={(e) => setBalancedShuffle(e.target.checked)}
                      />
                      Balanced answer-key shuffle per version
                    </label>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={updateTitle}
                        onChange={(e) => setUpdateTitle(e.target.checked)}
                      />
                      Append version label to document title (e.g. &quot;Midterm - Paper A&quot;)
                    </label>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={includeCrossRefCsv}
                        onChange={(e) => setIncludeCrossRefCsv(e.target.checked)}
                      />
                      Also export version cross-reference CSV (question &amp; key mapping)
                    </label>
                  </div>

                  <div className="qm-section">
                    <span className="qm-section-title">
                      Output Preview ({previewVersions.length + (includeCrossRefCsv ? 1 : 0)}{' '}
                      files — master test stays unchanged)
                    </span>
                    <div className="qm-version-preview">
                      {previewVersions.map((v) => {
                        const vStats = computeAnswerKeyStats(v.doc.items);
                        const distText =
                          vStats.totalActiveMcq > 0
                            ? `${vStats.distribution
                                .map((d) => `${d.letter}:${d.count}`)
                                .join(' ')} | streak ${vStats.maxStreak.length}`
                            : `${v.doc.items.length} items`;
                        return (
                          <div key={v.label} className="qm-version-row">
                            <span className="qm-version-file">
                              {sanitizeFilename(`${baseName} - ${v.label}.tst`)}
                            </span>
                            <span className="qm-version-dist">{distText}</span>
                          </div>
                        );
                      })}
                      {includeCrossRefCsv && (
                        <div className="qm-version-row">
                          <span className="qm-version-file">
                            {sanitizeFilename(`${baseName} - Cross Reference.csv`)}
                          </span>
                          <span className="qm-version-dist">Question &amp; key map</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {exportFeedback && (
                    <div
                      className={`qm-status-banner ${
                        exportFeedback.kind === 'error' ? 'is-error' : 'is-success'
                      }`}
                    >
                      {exportFeedback.text}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            {activeTab === 'versions' && exportFeedback?.kind === 'success' ? 'Done' : 'Cancel'}
          </button>

          {activeTab === 'current' ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!shuffleQuestions && !shuffleChoices}
              onClick={handleApplyCurrent}
            >
              Randomize
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!doc || isExporting || (!shuffleQuestions && !shuffleChoices)}
              onClick={() => void handleGenerateVersions()}
            >
              {isExporting ? 'Generating...' : 'Generate & Save Files...'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
