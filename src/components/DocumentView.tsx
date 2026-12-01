import type { DocumentOptions, QuestionItem, TestDocument } from '../core/types';

export interface DocumentViewProps {
  doc: TestDocument;
  showAnswerKey: boolean;
  onToggleAnswerKey: (val: boolean) => void;
  onUpdateDocOptions: (updater: (opts: DocumentOptions) => DocumentOptions) => void;
}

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

export function DocumentView({
  doc,
  showAnswerKey,
  onToggleAnswerKey,
  onUpdateDocOptions,
}: DocumentViewProps) {
  const opts = doc.documentOptions;
  const activeItems = doc.items.filter((it) => it.isActive);
  const keyColor = opts.keyTextColor || '#cc0000';

  return (
    <div className="preview-layout">
      <div className="preview-canvas">
        <article
          className="paper-sheet"
          style={{
            fontFamily: opts.fontFamily || 'Calibri, Segoe UI, sans-serif',
            fontSize: `${opts.fontSizePt || 11}pt`,
          }}
        >
          {opts.header.visible && (
            <div className="paper-header">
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
            className={`paper-questions ${opts.columns === 2 ? 'cols-2' : ''} ${
              !opts.columnLineVisible ? 'no-col-line' : ''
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
                            className={`paper-saq-answer${opts.answerLinesVisible ? ' with-lines' : ''}`}
                            style={{ color: keyColor }}
                          >
                            {item.answer}
                          </div>
                          {opts.answerLinesVisible && item.extraLines > 0 && (
                            <div className="paper-saq-lines" style={{ marginTop: 0 }}>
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
            <div className="paper-footer">
              <span>{resolveTokens(opts.footer.field1, doc)}</span>
              <span>{resolveTokens(opts.footer.field2, doc)}</span>
              <span>{resolveTokens(opts.footer.field3, doc)}</span>
            </div>
          )}
        </article>
      </div>

      <aside className="options-panel">
        <div className="options-group">
          <div className="options-group-title">Document Options</div>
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
              <option value="Horizontal">1 mark</option>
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
    </div>
  );
}
