import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DocumentOptions, QuestionItem, TestDocument } from '../core/types';

export interface DocumentViewProps {
  doc: TestDocument;
  fileName: string;
  showAnswerKey: boolean;
  onToggleAnswerKey: (val: boolean) => void;
  onUpdateDocOptions: (updater: (opts: DocumentOptions) => DocumentOptions) => void;
  isFullscreen: boolean;
  onToggleFullscreen: (val: boolean) => void;
}

type FullscreenLayoutMode = 'auto' | '1' | '2' | '3' | '4';

function formatMarks(marks: number, format: DocumentOptions['marksFormat']): string {
  if (format === 'Brackets') return `[${marks}]`;
  if (format === 'Parentheses') return `(${marks})`;
  return `___/${marks}`;
}

function resolveTokens(text: string, doc: TestDocument): string {
  if (!text) return '';
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  return text
    .replace(/<D>/gi, today)
    .replace(/<V>/gi, String(doc.testOptions.currentTestVersion))
    .replace(/<SN>/gi, doc.testOptions.serialNumber || '')
    .replace(/<P>|\[Page\]/gi, '1');
}

function choiceLabel(idx: number, lettering: DocumentOptions['mcLettering']): string {
  if (lettering === 'LowerAlpha') return `${String.fromCharCode(97 + idx)}.`;
  if (lettering === 'Numeric') return `${idx + 1}.`;
  return `${String.fromCharCode(65 + idx)}.`;
}

function getSaqLineCount(item: Extract<QuestionItem, { type: 'ShortAnswer' }>): number {
  const base = item.autoLines
    ? Math.max(2, item.answer.split(/\r?\n/).filter((l) => l.trim().length > 0).length + 1)
    : 2;
  return base + Math.max(0, item.extraLines);
}

function getMaxColumnsForWidth(widthPx: number): number {
  if (widthPx >= 1450) return 4;
  if (widthPx >= 1020) return 3;
  if (widthPx >= 680) return 2;
  return 1;
}

export function DocumentView({
  doc,
  fileName,
  showAnswerKey,
  onToggleAnswerKey,
  onUpdateDocOptions,
  isFullscreen,
  onToggleFullscreen,
}: DocumentViewProps) {
  const opts = doc.documentOptions;
  const activeItems = doc.items.filter((it) => it.isActive);
  const keyColor = opts.keyTextColor || '#cc0000';

  const [layoutMode, setLayoutMode] = useState<FullscreenLayoutMode>('auto');
  const [compactMode, setCompactMode] = useState<boolean>(false);
  const [manualFontPt, setManualFontPt] = useState<number>(opts.fontSizePt || 11);
  const [autoFitState, setAutoFitState] = useState<{ columns: number; fontSizePt: number }>({
    columns: Math.max(1, opts.columns),
    fontSizePt: opts.fontSizePt || 11,
  });
  const [viewportTick, setViewportTick] = useState<number>(0);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const questionsRef = useRef<HTMLDivElement | null>(null);

  // Sync manual font size baseline when entering fullscreen
  useEffect(() => {
    if (isFullscreen) {
      setManualFontPt(opts.fontSizePt || 11);
    }
  }, [isFullscreen, opts.fontSizePt]);

  // Re-run auto-fit on canvas resize
  useEffect(() => {
    if (!isFullscreen || layoutMode !== 'auto') return;
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setViewportTick((t) => t + 1);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [isFullscreen, layoutMode]);

  // Measure and pick the most readable (columns, fontSizePt) that fits the entire paper inside the window
  useLayoutEffect(() => {
    if (!isFullscreen || layoutMode !== 'auto') return;
    const canvas = canvasRef.current;
    const sheet = sheetRef.current;
    const questions = questionsRef.current;
    if (!canvas || !sheet || !questions) return;

    const availableWidth = canvas.clientWidth;
    const availableHeight = canvas.clientHeight - 16; // account for canvas padding
    if (availableWidth <= 0 || availableHeight <= 0) return;

    const maxCols = getMaxColumnsForWidth(availableWidth);
    const basePt = Math.max(8, Math.min(18, opts.fontSizePt || 11));
    const minCols = Math.min(Math.max(1, opts.columns), maxCols);

    const candidates: Array<{ columns: number; fontSizePt: number }> = [];
    // First try increasing columns at base font size
    for (let c = minCols; c <= maxCols; c++) {
      candidates.push({ columns: c, fontSizePt: basePt });
    }
    // Then step down font size at maxCols until readable floor (7pt)
    const stepSizes = [11, 10.5, 10, 9.5, 9, 8.5, 8, 7.5, 7];
    for (const pt of stepSizes) {
      if (pt < basePt) {
        candidates.push({ columns: maxCols, fontSizePt: pt });
      }
    }

    const prevFont = sheet.style.fontSize;
    const prevColCount = questions.style.columnCount;

    let chosen = candidates[candidates.length - 1] ?? { columns: maxCols, fontSizePt: basePt };
    for (const cand of candidates) {
      sheet.style.fontSize = `${cand.fontSizePt}pt`;
      questions.style.columnCount = String(cand.columns);
      if (sheet.scrollHeight <= availableHeight) {
        chosen = cand;
        break;
      }
    }

    sheet.style.fontSize = prevFont;
    questions.style.columnCount = prevColCount;

    setAutoFitState((prev) =>
      prev.columns === chosen.columns && prev.fontSizePt === chosen.fontSizePt ? prev : chosen
    );
  }, [
    isFullscreen,
    layoutMode,
    compactMode,
    showAnswerKey,
    activeItems.length,
    doc,
    opts.columns,
    opts.fontSizePt,
    viewportTick,
  ]);

  const effectiveColumns = isFullscreen
    ? layoutMode === 'auto'
      ? autoFitState.columns
      : Number(layoutMode)
    : opts.columns;

  const effectiveFontSizePt = isFullscreen
    ? layoutMode === 'auto'
      ? autoFitState.fontSizePt
      : manualFontPt
    : opts.fontSizePt || 11;

  const adjustManualFont = useCallback(
    (delta: number) => {
      const startPt = layoutMode === 'auto' ? autoFitState.fontSizePt : manualFontPt;
      const nextPt = Math.max(6.5, Math.min(20, Math.round((startPt + delta) * 2) / 2));
      if (layoutMode === 'auto') {
        setLayoutMode(String(autoFitState.columns) as FullscreenLayoutMode);
      }
      setManualFontPt(nextPt);
    },
    [autoFitState.columns, autoFitState.fontSizePt, layoutMode, manualFontPt]
  );

  // Fullscreen keyboard shortcuts for zoom (Ctrl+Plus / Ctrl+Minus / Ctrl+0)
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        adjustManualFont(0.5);
      } else if (e.key === '-') {
        e.preventDefault();
        adjustManualFont(-0.5);
      } else if (e.key === '0') {
        e.preventDefault();
        setLayoutMode('auto');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, adjustManualFont]);

  const hideChromeInCompact = isFullscreen && compactMode;
  const showHeader = opts.header.visible && !hideChromeInCompact;
  const showFooter = opts.footer.visible && !hideChromeInCompact;
  const showTitleGroup = opts.titleGroup.visible && !hideChromeInCompact;
  const showAnswerLines = opts.answerLinesVisible && !(hideChromeInCompact && showAnswerKey);

  const displayTitle = opts.titleGroup.title?.trim() || fileName.replace(/\.tst$/i, '');

  return (
    <div className={`preview-layout${isFullscreen ? ' is-fullscreen' : ''}`}>
      {isFullscreen && (
        <div className="fullscreen-bar">
          <div className="fullscreen-bar-left">
            <span className="fullscreen-title" title={displayTitle}>
              {displayTitle}
            </span>
            <span className="fullscreen-meta">
              {activeItems.length} question{activeItems.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="fullscreen-bar-controls">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={showAnswerKey}
                onChange={(e) => onToggleAnswerKey(e.target.checked)}
              />
              Show Answer Key
            </label>

            <label
              className="checkbox-label"
              title="Hide header, footer, student lines, and extra blank SAQ lines to fit more questions"
            >
              <input
                type="checkbox"
                checked={compactMode}
                onChange={(e) => setCompactMode(e.target.checked)}
              />
              Compact
            </label>

            <span className="toolbar-sep" />

            <label className="checkbox-label">
              Layout:
              <select
                className="select-input"
                value={layoutMode}
                onChange={(e) => {
                  const next = e.target.value as FullscreenLayoutMode;
                  if (next !== 'auto' && layoutMode === 'auto') {
                    setManualFontPt(autoFitState.fontSizePt);
                  }
                  setLayoutMode(next);
                }}
              >
                <option value="auto">Auto Fit ({autoFitState.columns} col)</option>
                <option value="1">1 Column</option>
                <option value="2">2 Columns</option>
                <option value="3">3 Columns</option>
                <option value="4">4 Columns</option>
              </select>
            </label>

            <div className="fullscreen-zoom-group">
              <button
                className="btn btn-sm"
                onClick={() => adjustManualFont(-0.5)}
                title="Decrease font size (Ctrl+-)"
              >
                -
              </button>
              <span className="fullscreen-zoom-label">{effectiveFontSizePt}pt</span>
              <button
                className="btn btn-sm"
                onClick={() => adjustManualFont(0.5)}
                title="Increase font size (Ctrl+=)"
              >
                +
              </button>
              {layoutMode !== 'auto' && (
                <button
                  className="btn btn-sm"
                  onClick={() => setLayoutMode('auto')}
                  title="Auto fit entire paper (Ctrl+0)"
                >
                  Fit
                </button>
              )}
            </div>

            <span className="toolbar-sep" />

            <button
              className="btn btn-primary"
              onClick={() => onToggleFullscreen(false)}
              title="Exit Full Screen (Esc or F11)"
            >
              Exit Full Screen (Esc)
            </button>
          </div>
        </div>
      )}

      <div
        ref={canvasRef}
        className={`preview-canvas${isFullscreen ? ' is-fullscreen' : ''}`}
      >
        <article
          ref={sheetRef}
          className={`paper-sheet${isFullscreen ? ' is-fullscreen' : ''}${
            hideChromeInCompact ? ' is-compact' : ''
          }`}
          style={{
            fontFamily: opts.fontFamily || 'Calibri, Segoe UI, sans-serif',
            fontSize: `${effectiveFontSizePt}pt`,
          }}
        >
          {showHeader && (
            <div className="paper-header">
              <span>{resolveTokens(opts.header.field1, doc)}</span>
              <span>{resolveTokens(opts.header.field2, doc)}</span>
              <span>{resolveTokens(opts.header.field3, doc)}</span>
            </div>
          )}

          {showTitleGroup && (
            <div className="paper-title-group">
              {opts.titleGroup.title && <h1 className="paper-title">{opts.titleGroup.title}</h1>}
              {opts.titleGroup.instructions && (
                <div className="paper-instructions">{opts.titleGroup.instructions}</div>
              )}
              {(opts.titleGroup.showNameLine ||
                opts.titleGroup.showDateLine ||
                opts.titleGroup.showClassLine) && (
                <div className="paper-meta-lines">
                  {opts.titleGroup.showNameLine && (
                    <span className="paper-meta-line">
                      Name: <span className="paper-meta-blank" />
                    </span>
                  )}
                  {opts.titleGroup.showDateLine && (
                    <span className="paper-meta-line">
                      Date: <span className="paper-meta-blank" />
                    </span>
                  )}
                  {opts.titleGroup.showClassLine && (
                    <span className="paper-meta-line">
                      Class: <span className="paper-meta-blank" />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            ref={questionsRef}
            className={`paper-questions${effectiveColumns > 1 ? ' multi-col' : ''} ${
              !opts.columnLineVisible && !isFullscreen ? 'no-col-line' : ''
            }`}
            style={
              effectiveColumns > 1
                ? { columnCount: effectiveColumns }
                : { columnCount: 1 }
            }
          >
            {activeItems.map((item, idx) => {
              const marksText = opts.showMarks ? formatMarks(item.marks, opts.marksFormat) : null;
              return (
                <div
                  key={item.id}
                  className={`paper-question${item.keepTogether ? ' keep-together' : ''}`}
                >
                  <div className="paper-q-header">
                    {marksText && opts.marksAlignment === 'Left' && (
                      <span className="paper-q-marks">{marksText}</span>
                    )}
                    <span className="paper-q-num">{idx + 1}.</span>
                    <div className="paper-q-stem">
                      {item.stem}
                      {marksText && opts.marksAlignment === 'Inline' && (
                        <span className="paper-q-marks"> {marksText}</span>
                      )}
                    </div>
                    {marksText && opts.marksAlignment === 'Right' && (
                      <span className="paper-q-marks">{marksText}</span>
                    )}
                  </div>

                  {item.type === 'MultipleChoice' && (
                    <div
                      className={`paper-choices ${
                        (item.numberOfChoicesColumns || opts.mcColumns) === 2
                          ? 'mc-cols-2'
                          : 'mc-cols-1'
                      }`}
                    >
                      {item.choices.map((ch, cIdx) => {
                        const isKey = showAnswerKey && ch.isCorrect;
                        return (
                          <div
                            key={ch.id}
                            className={`paper-choice${isKey ? ' is-key' : ''}`}
                            style={isKey ? { color: keyColor } : undefined}
                          >
                            <span>{choiceLabel(cIdx, opts.mcLettering)}</span>
                            <span>{ch.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.type === 'ShortAnswer' && (
                    <>
                      {showAnswerKey && item.answer.trim() ? (
                        <>
                          <div
                            className={`paper-saq-answer${showAnswerLines ? ' with-lines' : ''}`}
                            style={{ color: keyColor }}
                          >
                            {item.answer}
                          </div>
                          {showAnswerLines && !hideChromeInCompact && item.extraLines > 0 && (
                            <div className="paper-saq-lines" style={{ marginTop: 0 }}>
                              {Array.from({ length: item.extraLines }).map((_, lineIdx) => (
                                <div key={lineIdx} className="paper-saq-line" />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        showAnswerLines && (
                          <div className="paper-saq-lines">
                            {Array.from({ length: getSaqLineCount(item) }).map((_, lineIdx) => (
                              <div key={lineIdx} className="paper-saq-line" />
                            ))}
                          </div>
                        )
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {showFooter && (
            <div className="paper-footer">
              <span>{resolveTokens(opts.footer.field1, doc)}</span>
              <span>{resolveTokens(opts.footer.field2, doc)}</span>
              <span>{resolveTokens(opts.footer.field3, doc)}</span>
            </div>
          )}
        </article>
      </div>

      {!isFullscreen && (
        <aside className="options-panel">
          <div className="options-group">
            <div className="options-group-title">Document Options</div>
            <button
              className="btn btn-primary"
              onClick={() => onToggleFullscreen(true)}
              title="Expand Document View to fill the window (F11)"
            >
              Full Screen View (F11)
            </button>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={showAnswerKey}
                onChange={(e) => onToggleAnswerKey(e.target.checked)}
              />
              Show Answer Key
            </label>
            <div className="option-row">
              <span>Columns</span>
              <select
                className="select-input"
                value={opts.columns}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({ ...prev, columns: Number(e.target.value) }))
                }
              >
                <option value={1}>1 Column</option>
                <option value={2}>2 Columns</option>
              </select>
            </div>
            <div className="option-row">
              <span>Font Size (pt)</span>
              <input
                type="number"
                className="number-input"
                min={8}
                max={18}
                value={opts.fontSizePt}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    fontSizePt: Math.max(8, Math.min(18, Number(e.target.value) || 11)),
                  }))
                }
              />
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.answerLinesVisible}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({ ...prev, answerLinesVisible: e.target.checked }))
                }
              />
              Show SAQ Answer Lines
            </label>
          </div>

          <div className="options-group">
            <div className="options-group-title">Marks</div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.showMarks}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({ ...prev, showMarks: e.target.checked }))
                }
              />
              Show Marks
            </label>
            <div className="option-row">
              <span>Alignment</span>
              <select
                className="select-input"
                value={opts.marksAlignment}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    marksAlignment: e.target.value as DocumentOptions['marksAlignment'],
                  }))
                }
              >
                <option value="Right">Right</option>
                <option value="Left">Left</option>
                <option value="Inline">Inline</option>
              </select>
            </div>
            <div className="option-row">
              <span>Format</span>
              <select
                className="select-input"
                value={opts.marksFormat}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    marksFormat: e.target.value as DocumentOptions['marksFormat'],
                  }))
                }
              >
                <option value="Brackets">[1]</option>
                <option value="Parentheses">(1)</option>
                <option value="Horizontal">___/1</option>
              </select>
            </div>
          </div>

          <div className="options-group">
            <div className="options-group-title">Title Group</div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.titleGroup.visible}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    titleGroup: { ...prev.titleGroup, visible: e.target.checked },
                  }))
                }
              />
              Show Title Group
            </label>
            <div className="option-col">
              <span className="field-label">Title</span>
              <input
                type="text"
                className="text-input"
                value={opts.titleGroup.title}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    titleGroup: { ...prev.titleGroup, title: e.target.value },
                  }))
                }
              />
            </div>
            <div className="option-col">
              <span className="field-label">Instructions</span>
              <textarea
                className="text-area"
                rows={2}
                value={opts.titleGroup.instructions}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    titleGroup: { ...prev.titleGroup, instructions: e.target.value },
                  }))
                }
              />
            </div>
            <div className="form-row">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={opts.titleGroup.showNameLine}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      titleGroup: { ...prev.titleGroup, showNameLine: e.target.checked },
                    }))
                  }
                />
                Name
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={opts.titleGroup.showDateLine}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      titleGroup: { ...prev.titleGroup, showDateLine: e.target.checked },
                    }))
                  }
                />
                Date
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={opts.titleGroup.showClassLine}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      titleGroup: { ...prev.titleGroup, showClassLine: e.target.checked },
                    }))
                  }
                />
                Class
              </label>
            </div>
          </div>

          <div className="options-group">
            <div className="options-group-title">Header &amp; Footer</div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.header.visible}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    header: { ...prev.header, visible: e.target.checked },
                  }))
                }
              />
              Show Header
            </label>
            {opts.header.visible && (
              <>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Header Left"
                  value={opts.header.field1}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      header: { ...prev.header, field1: e.target.value },
                    }))
                  }
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="Header Center"
                  value={opts.header.field2}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      header: { ...prev.header, field2: e.target.value },
                    }))
                  }
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="Header Right"
                  value={opts.header.field3}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      header: { ...prev.header, field3: e.target.value },
                    }))
                  }
                />
              </>
            )}
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.footer.visible}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, visible: e.target.checked },
                  }))
                }
              />
              Show Footer
            </label>
            {opts.footer.visible && (
              <>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Footer Left"
                  value={opts.footer.field1}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, field1: e.target.value },
                    }))
                  }
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="Footer Center"
                  value={opts.footer.field2}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, field2: e.target.value },
                    }))
                  }
                />
                <input
                  type="text"
                  className="text-input"
                  placeholder="Footer Right"
                  value={opts.footer.field3}
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, field3: e.target.value },
                    }))
                  }
                />
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
