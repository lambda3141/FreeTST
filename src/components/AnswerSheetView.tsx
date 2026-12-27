import { useMemo, useState, type CSSProperties } from 'react';
import {
  buildDynamicPagePrintCss,
  choiceLetterOnly,
  formatMarks,
  getPaperDimensionsIn,
  getSaqLineCount,
  getTitleFieldLabels,
  resolveTokens,
} from '../core/printLayout';
import type {
  AnswerSheetOptions,
  MultipleChoiceItem,
  ShortAnswerItem,
  TestDocument,
} from '../core/types';
import '../styles/print-views.css';

export interface AnswerSheetViewProps {
  doc: TestDocument;
  showAnswerKey: boolean;
  onToggleAnswerKey: (val: boolean) => void;
  onUpdateAnswerSheetOptions: (
    updater: (opts: AnswerSheetOptions) => AnswerSheetOptions
  ) => void;
}

export function AnswerSheetView({
  doc,
  showAnswerKey,
  onToggleAnswerKey,
  onUpdateAnswerSheetOptions,
}: AnswerSheetViewProps) {
  const opts = doc.answerSheetOptions;
  const docOpts = doc.documentOptions;
  const activeItems = doc.items.filter((it) => it.isActive);
  const keyColor = docOpts.keyTextColor || '#cc0000';

  const [compactKeyGrid, setCompactKeyGrid] = useState<boolean>(false);

  const paperDims = useMemo(
    () => getPaperDimensionsIn(docOpts.pageSettings),
    [docOpts.pageSettings]
  );
  const dynamicPrintCss = useMemo(
    () => buildDynamicPagePrintCss(docOpts.pageSettings, opts.header, opts.footer, doc),
    [docOpts.pageSettings, opts.header, opts.footer, doc]
  );
  const fieldLabels = useMemo(
    () => getTitleFieldLabels(opts.titleGroup, doc),
    [opts.titleGroup, doc]
  );

  const numberedItems = useMemo(
    () => activeItems.map((item, idx) => ({ item, num: idx + 1 })),
    [activeItems]
  );

  const compactMcqs = useMemo(
    () =>
      numberedItems.filter(
        (entry): entry is { item: MultipleChoiceItem; num: number } =>
          entry.item.type === 'MultipleChoice'
      ),
    [numberedItems]
  );

  const compactSaqs = useMemo(
    () =>
      numberedItems.filter(
        (entry): entry is { item: ShortAnswerItem; num: number } =>
          entry.item.type === 'ShortAnswer'
      ),
    [numberedItems]
  );

  const compactMcqRows = Math.max(1, Math.ceil(compactMcqs.length / 4));
  const totalMarks = useMemo(
    () => activeItems.reduce((sum, it) => sum + (Number(it.marks) || 0), 0),
    [activeItems]
  );

  const sheetStyle = {
    fontFamily: docOpts.fontFamily || 'Calibri, Segoe UI, sans-serif',
    '--paper-width': `${paperDims.widthIn}in`,
    '--paper-min-height': `${paperDims.heightIn}in`,
    '--paper-pad-top': `${paperDims.marginTopIn}in`,
    '--paper-pad-right': `${paperDims.marginRightIn}in`,
    '--paper-pad-bottom': `${paperDims.marginBottomIn}in`,
    '--paper-pad-left': `${paperDims.marginLeftIn}in`,
    '--doc-font-size': `${docOpts.fontSizePt || 11}pt`,
    '--screen-font-size': `${docOpts.fontSizePt || 11}pt`,
  } as CSSProperties;

  const titleBase = opts.titleGroup.title || docOpts.titleGroup.title || 'Answer Sheet';
  const marksAlign = docOpts.marksAlignment;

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

          {opts.titleGroup.visible && (
            <div className="paper-title-group">
              <h1 className="paper-title">
                {titleBase}
                {compactKeyGrid ? ' (Answer Key)' : showAnswerKey ? ' (Answer Key)' : ''}
              </h1>
              {compactKeyGrid ? (
                <div className="compact-key-meta">
                  {activeItems.length} question{activeItems.length === 1 ? '' : 's'}
                  {compactMcqs.length > 0 && compactSaqs.length > 0
                    ? ` (${compactMcqs.length} MCQ, ${compactSaqs.length} SAQ)`
                    : ''}
                  {' • '}
                  {totalMarks} mark{totalMarks === 1 ? '' : 's'}
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          )}

          {compactKeyGrid ? (
            <>
              {compactMcqs.length > 0 && (
                <div
                  className="compact-key-grid"
                  style={{ gridTemplateRows: `repeat(${compactMcqRows}, auto)` }}
                >
                  {compactMcqs.map(({ item, num }) => {
                    const correctLetters = item.choices
                      .map((ch, cIdx) =>
                        ch.isCorrect ? choiceLetterOnly(cIdx, docOpts.mcLettering) : null
                      )
                      .filter((v): v is string => v !== null)
                      .join(', ');
                    const marksText = opts.showMarks
                      ? formatMarks(item.marks, docOpts.marksFormat)
                      : null;

                    return (
                      <div key={item.id} className="compact-key-cell">
                        <span className="compact-key-num">{num}.</span>
                        <span className="compact-key-ans" style={{ color: keyColor }}>
                          {correctLetters || '—'}
                        </span>
                        {marksText && <span className="compact-key-marks">{marksText}</span>}
                      </div>
                    );
                  })}
                </div>
              )}

              {compactSaqs.length > 0 && (
                <div className="compact-saq-section">
                  <h2 className="compact-saq-heading">Short Answer Key</h2>
                  <div className="compact-saq-list">
                    {compactSaqs.map(({ item, num }) => {
                      const marksText = opts.showMarks
                        ? formatMarks(item.marks, docOpts.marksFormat)
                        : null;
                      return (
                        <div key={item.id} className="compact-saq-row">
                          <span className="compact-key-num">{num}.</span>
                          <span
                            className={`compact-saq-answer${
                              item.answer.trim() ? '' : ' compact-saq-empty'
                            }`}
                            style={item.answer.trim() ? { color: keyColor } : undefined}
                          >
                            {item.answer.trim() || '(no model answer)'}
                          </span>
                          {marksText && <span className="compact-key-marks">{marksText}</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className={`as-grid ${opts.columns === 2 ? 'cols-2' : ''}`}>
              {activeItems.map((item, idx) => {
                const marksText = opts.showMarks
                  ? formatMarks(item.marks, docOpts.marksFormat)
                  : null;

                if (item.type === 'MultipleChoice') {
                  const correctLetters = item.choices
                    .map((ch, cIdx) =>
                      ch.isCorrect ? choiceLetterOnly(cIdx, docOpts.mcLettering) : null
                    )
                    .filter((v): v is string => v !== null)
                    .join(', ');

                  return (
                    <div key={item.id} className="as-item">
                      <div className="as-mcq-row">
                        {marksText && marksAlign === 'Left' && (
                          <span className="paper-q-marks">{marksText}</span>
                        )}
                        <span className="as-num">{idx + 1}.</span>
                        {opts.showBubbles ? (
                          <div className="as-bubbles">
                            {item.choices.map((ch, cIdx) => {
                              const letter = choiceLetterOnly(cIdx, docOpts.mcLettering);
                              const filled = showAnswerKey && ch.isCorrect;
                              return (
                                <span
                                  key={ch.id}
                                  className={`as-bubble${filled ? ' filled' : ''}`}
                                  style={
                                    filled
                                      ? { backgroundColor: keyColor, borderColor: keyColor }
                                      : undefined
                                  }
                                >
                                  {letter}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span
                            className="as-line-blank"
                            style={showAnswerKey ? { color: keyColor } : undefined}
                          >
                            {showAnswerKey ? correctLetters || '—' : '\u00A0'}
                          </span>
                        )}
                        {marksText && marksAlign === 'Inline' && (
                          <span className="paper-q-marks">{marksText}</span>
                        )}
                        {marksText && marksAlign === 'Right' && (
                          <span className="paper-q-marks as-marks-right">{marksText}</span>
                        )}
                      </div>
                    </div>
                  );
                }

                const lineCount = getSaqLineCount(item);
                return (
                  <div key={item.id} className="as-item">
                    <div className="as-mcq-row">
                      {marksText && marksAlign === 'Left' && (
                        <span className="paper-q-marks">{marksText}</span>
                      )}
                      <span className="as-num">{idx + 1}.</span>
                      <span className="as-saq-label">Short Answer</span>
                      {marksText && marksAlign === 'Inline' && (
                        <span className="paper-q-marks">{marksText}</span>
                      )}
                      {marksText && marksAlign === 'Right' && (
                        <span className="paper-q-marks as-marks-right">{marksText}</span>
                      )}
                    </div>
                    <div className="as-saq-block">
                      {showAnswerKey && item.answer.trim() ? (
                        <div
                          className="paper-saq-answer"
                          style={{ marginLeft: 0, color: keyColor }}
                        >
                          {item.answer}
                        </div>
                      ) : (
                        Array.from({ length: lineCount }).map((_, lIdx) => (
                          <div key={lIdx} className="paper-saq-line" />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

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
          <div className="options-group-title">Answer Sheet Options</div>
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
            title="Dense 4-column answer key grid designed to fit an 80-MCQ key on 1 page"
          >
            <input
              type="checkbox"
              checked={compactKeyGrid}
              onChange={(e) => {
                const next = e.target.checked;
                setCompactKeyGrid(next);
                if (next && !showAnswerKey) {
                  onToggleAnswerKey(true);
                }
              }}
            />
            Compact Key Grid (4-Col)
          </label>
          <div className="option-row">
            <span>Columns</span>
            <select
              className="select-input"
              value={opts.columns}
              disabled={compactKeyGrid}
              onChange={(e) =>
                onUpdateAnswerSheetOptions((prev) => ({
                  ...prev,
                  columns: Number(e.target.value),
                }))
              }
            >
              <option value={1}>1 Column</option>
              <option value={2}>2 Columns</option>
            </select>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={opts.showBubbles}
              disabled={compactKeyGrid}
              onChange={(e) =>
                onUpdateAnswerSheetOptions((prev) => ({
                  ...prev,
                  showBubbles: e.target.checked,
                }))
              }
            />
            MCQ Bubbles (off = lines)
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={opts.showMarks}
              onChange={(e) =>
                onUpdateAnswerSheetOptions((prev) => ({
                  ...prev,
                  showMarks: e.target.checked,
                }))
              }
            />
            Show Marks
          </label>
        </div>

        <div className="options-group">
          <div className="options-group-title">Title Group</div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={opts.titleGroup.visible}
              onChange={(e) =>
                onUpdateAnswerSheetOptions((prev) => ({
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
                onUpdateAnswerSheetOptions((prev) => ({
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
                onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                onUpdateAnswerSheetOptions((prev) => ({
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
                    onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                onUpdateAnswerSheetOptions((prev) => ({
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
                    onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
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
                  onUpdateAnswerSheetOptions((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, field3: e.target.value },
                  }))
                }
              />
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
