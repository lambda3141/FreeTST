import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  buildDynamicPagePrintCss,
  choiceLabel,
  detectPaperPresetKey,
  FONT_FAMILY_OPTIONS,
  formatMarks,
  getEffectiveMcColumns,
  getPaperDimensionsIn,
  getSaqLineCount,
  getTitleFieldLabels,
  PAPER_PRESETS,
  resolveTokens,
  type PaperPresetKey,
} from '../core/printLayout';
import type { DocumentOptions, PageSettings, TestDocument } from '../core/types';
import '../styles/print-views.css';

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
type MarginSide = 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight';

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

  const paperDims = useMemo(() => getPaperDimensionsIn(opts.pageSettings), [opts.pageSettings]);
  const dynamicPrintCss = useMemo(
    () => buildDynamicPagePrintCss(opts.pageSettings, opts.header, opts.footer, doc),
    [opts.pageSettings, opts.header, opts.footer, doc]
  );
  const fieldLabels = useMemo(
    () => getTitleFieldLabels(opts.titleGroup, doc),
    [opts.titleGroup, doc]
  );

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
  const displayTitle = opts.titleGroup.title?.trim() || fileName.replace(/\.tst$/i, '');

  const currentPaperPreset = detectPaperPresetKey(opts.pageSettings);
  const fontOptions = useMemo(() => {
    const base: string[] = [...FONT_FAMILY_OPTIONS];
    const current = opts.fontFamily?.trim();
    if (current && !base.some((f) => f.toLowerCase() === current.toLowerCase())) {
      base.unshift(current);
    }
    return base;
  }, [opts.fontFamily]);

  const updatePageSettings = useCallback(
    (updater: (ps: PageSettings) => PageSettings) => {
      onUpdateDocOptions((prev) => ({
        ...prev,
        pageSettings: updater(prev.pageSettings),
      }));
    },
    [onUpdateDocOptions]
  );

  const handlePaperPresetChange = (value: string) => {
    if (value !== 'A4' && value !== 'Letter' && value !== 'Legal') return;
    const preset = PAPER_PRESETS[value as PaperPresetKey];
    updatePageSettings((ps) => ({
      ...ps,
      paperSizeKind: preset.kind,
      paperWidth: preset.width,
      paperHeight: preset.height,
    }));
  };

  const handleMarginChange = (side: MarginSide, rawValue: string) => {
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed)) return;
    const hundredths = Math.max(0, Math.min(300, Math.round(parsed * 100)));
    updatePageSettings((ps) => ({ ...ps, [side]: hundredths }));
  };

  const applyUniformMargins = (inches: number) => {
    const hundredths = Math.round(inches * 100);
    updatePageSettings((ps) => ({
      ...ps,
      marginTop: hundredths,
      marginBottom: hundredths,
      marginLeft: hundredths,
      marginRight: hundredths,
    }));
  };

  const sheetStyle = {
    fontFamily: opts.fontFamily || 'Calibri, Segoe UI, sans-serif',
    '--paper-width': `${paperDims.widthIn}in`,
    '--paper-min-height': `${paperDims.heightIn}in`,
    '--paper-pad-top': `${paperDims.marginTopIn}in`,
    '--paper-pad-right': `${paperDims.marginRightIn}in`,
    '--paper-pad-bottom': `${paperDims.marginBottomIn}in`,
    '--paper-pad-left': `${paperDims.marginLeftIn}in`,
    '--doc-font-size': `${opts.fontSizePt || 11}pt`,
    '--screen-font-size': `${effectiveFontSizePt}pt`,
    '--doc-cols': String(Math.max(1, opts.columns)),
    '--screen-cols': String(Math.max(1, effectiveColumns)),
    '--doc-col-rule':
      opts.columns > 1 && opts.columnLineVisible ? '1px solid #cccccc' : 'none',
  } as CSSProperties;

  return (
    <div className={`preview-layout${isFullscreen ? ' is-fullscreen' : ''}`}>
      <style>{dynamicPrintCss}</style>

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
              title="Hide header, footer, student lines, and extra blank SAQ lines on screen to fit more questions (all restored when printing)"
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
          style={sheetStyle}
        >
          {opts.header.visible && (
            <div
              className="paper-header"
              title={
                opts.header.startPage > 1
                  ? `Starts on page ${opts.header.startPage} when printed`
                  : undefined
              }
            >
              <span>{resolveTokens(opts.header.field1, doc)}</span>
              <span>{resolveTokens(opts.header.field2, doc)}</span>
              <span>{resolveTokens(opts.header.field3, doc)}</span>
            </div>
          )}

          {opts.titleGroup.visible && (
            <div className="paper-title-group">
              {opts.titleGroup.title && <h1 className="paper-title">{opts.titleGroup.title}</h1>}
              {opts.titleGroup.instructions && (
                <div className="paper-instructions">{opts.titleGroup.instructions}</div>
              )}
              {(opts.titleGroup.showNameLine ||
                opts.titleGroup.showClassLine ||
                opts.titleGroup.showDateLine) && (
                <div className="paper-meta-lines">
                  {opts.titleGroup.showNameLine && (
                    <span className="paper-meta-line">
                      {fieldLabels.field1} <span className="paper-meta-blank" />
                    </span>
                  )}
                  {opts.titleGroup.showClassLine && (
                    <span className="paper-meta-line">
                      {fieldLabels.field2} <span className="paper-meta-blank" />
                    </span>
                  )}
                  {opts.titleGroup.showDateLine && (
                    <span className="paper-meta-line">
                      {fieldLabels.field3} <span className="paper-meta-blank" />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <div
            ref={questionsRef}
            className={`paper-questions${effectiveColumns > 1 ? ' multi-col' : ''}${
              !opts.columnLineVisible && !isFullscreen ? ' no-col-line' : ''
            }`}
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
                        getEffectiveMcColumns(item, opts) === 2 ? 'mc-cols-2' : 'mc-cols-1'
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
                            className={`paper-saq-answer${
                              opts.answerLinesVisible ? ' with-lines' : ''
                            }`}
                            style={{ color: keyColor }}
                          >
                            {item.answer}
                          </div>
                          {opts.answerLinesVisible && item.extraLines > 0 && (
                            <div
                              className="paper-saq-lines paper-saq-extra-lines"
                              style={{ marginTop: 0 }}
                            >
                              {Array.from({ length: item.extraLines }).map((_, lineIdx) => (
                                <div key={lineIdx} className="paper-saq-line" />
                              ))}
                            </div>
                          )}
                        </>
                      ) : (
                        opts.answerLinesVisible && (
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

          {opts.footer.visible && (
            <div
              className="paper-footer"
              title={
                opts.footer.startPage > 1
                  ? `Starts on page ${opts.footer.startPage} when printed`
                  : undefined
              }
            >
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
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={opts.columnLineVisible}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    columnLineVisible: e.target.checked,
                  }))
                }
              />
              Column Divider Line
            </label>
            <div className="option-row">
              <span>Font Family</span>
              <select
                className="select-input"
                value={opts.fontFamily || 'Calibri'}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({ ...prev, fontFamily: e.target.value }))
                }
              >
                {fontOptions.map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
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
            <div className="option-row">
              <span>MCQ Columns</span>
              <select
                className="select-input"
                value={opts.mcColumns}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({ ...prev, mcColumns: Number(e.target.value) }))
                }
              >
                <option value={1}>1 Column</option>
                <option value={2}>2 Columns</option>
              </select>
            </div>
            <div className="option-row">
              <span>MCQ Lettering</span>
              <select
                className="select-input"
                value={opts.mcLettering}
                onChange={(e) =>
                  onUpdateDocOptions((prev) => ({
                    ...prev,
                    mcLettering: e.target.value as DocumentOptions['mcLettering'],
                  }))
                }
              >
                <option value="UpperAlpha">A. B. C.</option>
                <option value="LowerAlpha">a. b. c.</option>
                <option value="Numeric">1. 2. 3.</option>
              </select>
            </div>
            <div className="option-row">
              <span>Key Text Color</span>
              <span className="color-picker-wrap">
                <input
                  type="color"
                  className="color-input"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(keyColor) ? keyColor.toLowerCase() : '#cc0000'
                  }
                  onChange={(e) =>
                    onUpdateDocOptions((prev) => ({ ...prev, keyTextColor: e.target.value }))
                  }
                />
                <span className="color-hex-label">{keyColor}</span>
              </span>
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
            <div className="options-group-title">Page Setup</div>
            <div className="option-row">
              <span>Paper Size</span>
              <select
                className="select-input"
                value={currentPaperPreset}
                onChange={(e) => handlePaperPresetChange(e.target.value)}
              >
                {currentPaperPreset === 'Custom' && (
                  <option value="Custom">
                    Custom ({paperDims.widthIn}&quot; x {paperDims.heightIn}&quot;)
                  </option>
                )}
                <option value="A4">A4</option>
                <option value="Letter">Letter</option>
                <option value="Legal">Legal</option>
              </select>
            </div>
            <div className="option-row">
              <span>Orientation</span>
              <select
                className="select-input"
                value={opts.pageSettings.landscape ? 'landscape' : 'portrait'}
                onChange={(e) =>
                  updatePageSettings((ps) => ({ ...ps, landscape: e.target.value === 'landscape' }))
                }
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
            <div className="margin-grid">
              <label className="margin-field">
                <span>Top (in)</span>
                <input
                  type="number"
                  className="number-input margin-input"
                  min={0}
                  max={3}
                  step={0.05}
                  value={paperDims.marginTopIn}
                  onChange={(e) => handleMarginChange('marginTop', e.target.value)}
                />
              </label>
              <label className="margin-field">
                <span>Bottom</span>
                <input
                  type="number"
                  className="number-input margin-input"
                  min={0}
                  max={3}
                  step={0.05}
                  value={paperDims.marginBottomIn}
                  onChange={(e) => handleMarginChange('marginBottom', e.target.value)}
                />
              </label>
              <label className="margin-field">
                <span>Left (in)</span>
                <input
                  type="number"
                  className="number-input margin-input"
                  min={0}
                  max={3}
                  step={0.05}
                  value={paperDims.marginLeftIn}
                  onChange={(e) => handleMarginChange('marginLeft', e.target.value)}
                />
              </label>
              <label className="margin-field">
                <span>Right</span>
                <input
                  type="number"
                  className="number-input margin-input"
                  min={0}
                  max={3}
                  step={0.05}
                  value={paperDims.marginRightIn}
                  onChange={(e) => handleMarginChange('marginRight', e.target.value)}
                />
              </label>
            </div>
            <div className="margin-presets">
              <span className="margin-presets-label">Presets:</span>
              <button type="button" className="btn btn-sm" onClick={() => applyUniformMargins(0.5)}>
                0.5&quot;
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => applyUniformMargins(0.75)}
              >
                0.75&quot;
              </button>
              <button type="button" className="btn btn-sm" onClick={() => applyUniformMargins(1)}>
                1.0&quot;
              </button>
            </div>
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
                <div className="option-row">
                  <span>Start Page</span>
                  <input
                    type="number"
                    className="number-input"
                    min={1}
                    max={10}
                    value={opts.header.startPage}
                    onChange={(e) =>
                      onUpdateDocOptions((prev) => ({
                        ...prev,
                        header: {
                          ...prev.header,
                          startPage: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                  />
                </div>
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
                <div className="option-row">
                  <span>Start Page</span>
                  <input
                    type="number"
                    className="number-input"
                    min={1}
                    max={10}
                    value={opts.footer.startPage}
                    onChange={(e) =>
                      onUpdateDocOptions((prev) => ({
                        ...prev,
                        footer: {
                          ...prev.footer,
                          startPage: Math.max(1, Number(e.target.value) || 1),
                        },
                      }))
                    }
                  />
                </div>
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
