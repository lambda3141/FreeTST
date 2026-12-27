import { useMemo, type CSSProperties } from 'react';
import {
  buildDynamicPagePrintCss,
  choiceLabel,
  formatMarks,
  getEffectiveMcColumns,
  getPaperDimensionsIn,
  getSaqLineCount,
  resolveTokens,
} from '../core/printLayout';
import type { DocumentOptions, SolutionOptions, TestDocument } from '../core/types';
import '../styles/print-views.css';

export interface SolutionViewProps {
  doc: TestDocument;
  onUpdateSolutionOptions: (updater: (opts: SolutionOptions) => SolutionOptions) => void;
  onUpdateDocOptions: (updater: (opts: DocumentOptions) => DocumentOptions) => void;
}

export function SolutionView({
  doc,
  onUpdateSolutionOptions,
  onUpdateDocOptions,
}: SolutionViewProps) {
  const opts = doc.documentOptions;
  const sol = doc.solutionOptions;
  const activeItems = doc.items.filter((it) => it.isActive);
  const keyColor = opts.keyTextColor || '#cc0000';

  const paperDims = useMemo(() => getPaperDimensionsIn(opts.pageSettings), [opts.pageSettings]);
  const dynamicPrintCss = useMemo(
    () => buildDynamicPagePrintCss(opts.pageSettings, opts.header, opts.footer, doc),
    [opts.pageSettings, opts.header, opts.footer, doc]
  );

  const sheetStyle = {
    fontFamily: opts.fontFamily || 'Calibri, Segoe UI, sans-serif',
    '--paper-width': `${paperDims.widthIn}in`,
    '--paper-min-height': `${paperDims.heightIn}in`,
    '--paper-pad-top': `${paperDims.marginTopIn}in`,
    '--paper-pad-right': `${paperDims.marginRightIn}in`,
    '--paper-pad-bottom': `${paperDims.marginBottomIn}in`,
    '--paper-pad-left': `${paperDims.marginLeftIn}in`,
    '--doc-font-size': `${opts.fontSizePt || 11}pt`,
    '--screen-font-size': `${opts.fontSizePt || 11}pt`,
    '--doc-cols': String(Math.max(1, opts.columns)),
    '--screen-cols': String(Math.max(1, opts.columns)),
    '--doc-col-rule':
      opts.columns > 1 && opts.columnLineVisible ? '1px solid #cccccc' : 'none',
  } as CSSProperties;

  return (
    <div className="preview-layout">
      <style>{dynamicPrintCss}</style>

      <div className="preview-canvas">
        <article className="paper-sheet" style={sheetStyle}>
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

          <div className="paper-title-group">
            <h1 className="paper-title">
              {opts.titleGroup.title ? `${opts.titleGroup.title} — Solution` : 'Solution'}
            </h1>
          </div>

          <div
            className={`paper-questions${opts.columns > 1 ? ' multi-col' : ''}${
              !opts.columnLineVisible ? ' no-col-line' : ''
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
                      {item.choices.map((ch, cIdx) => (
                        <div
                          key={ch.id}
                          className={`paper-choice${ch.isCorrect ? ' is-key' : ''}`}
                          style={ch.isCorrect ? { color: keyColor } : undefined}
                        >
                          <span>{choiceLabel(cIdx, opts.mcLettering)}</span>
                          <span>{ch.text}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {item.type === 'ShortAnswer' && (
                    <>
                      {!sol.hideShortAnswer ? (
                        <>
                          <div
                            className={`paper-saq-answer${
                              opts.answerLinesVisible ? ' with-lines' : ''
                            }`}
                            style={{ color: keyColor }}
                          >
                            {item.answer || '(no model answer)'}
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

                  {sol.showNotes && item.notes.trim() && (
                    <div className="paper-q-notes">
                      {sol.notesLeader ? `${sol.notesLeader} ` : 'Notes: '}
                      {item.notes}
                    </div>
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

      <aside className="options-panel">
        <div className="options-group">
          <div className="options-group-title">Solution Options</div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sol.hideShortAnswer}
              onChange={(e) =>
                onUpdateSolutionOptions((prev) => ({
                  ...prev,
                  hideShortAnswer: e.target.checked,
                }))
              }
            />
            Hide SAQ Answers
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={opts.answerLinesVisible}
              onChange={(e) =>
                onUpdateDocOptions((prev) => ({
                  ...prev,
                  answerLinesVisible: e.target.checked,
                }))
              }
            />
            Show SAQ Answer Lines
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={sol.showNotes}
              onChange={(e) =>
                onUpdateSolutionOptions((prev) => ({
                  ...prev,
                  showNotes: e.target.checked,
                }))
              }
            />
            Show Notes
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
        </div>
      </aside>
    </div>
  );
}
