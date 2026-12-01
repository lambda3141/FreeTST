import type { AnswerSheetOptions, TestDocument } from '../core/types';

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

  return (
    <div className="preview-layout">
      <div className="preview-canvas">
        <article
          className="paper-sheet"
          style={{
            fontFamily: docOpts.fontFamily || 'Calibri, Segoe UI, sans-serif',
            fontSize: `${docOpts.fontSizePt || 11}pt`,
          }}
        >
          <div className="paper-title-group">
            <h1 className="paper-title">
              {opts.titleGroup.title || docOpts.titleGroup.title || 'Answer Sheet'}
              {showAnswerKey ? ' (Answer Key)' : ''}
            </h1>
            <div className="paper-meta-lines">
              <span className="paper-meta-line">
                Name: <span className="paper-meta-blank" />
              </span>
              <span className="paper-meta-line">
                Date: <span className="paper-meta-blank" />
              </span>
              <span className="paper-meta-line">
                Score: <span className="paper-meta-blank" style={{ width: 80 }} />
              </span>
            </div>
          </div>

          <div className={`as-grid ${opts.columns === 2 ? 'cols-2' : ''}`}>
            {activeItems.map((item, idx) => {
              if (item.type === 'MultipleChoice') {
                const correctIndex = item.choices.findIndex((c) => c.isCorrect);
                const correctLetter =
                  correctIndex >= 0 ? String.fromCharCode(65 + correctIndex) : '';
                return (
                  <div key={item.id} className="as-item">
                    <div className="as-mcq-row">
                      <span className="as-num">{idx + 1}.</span>
                      {opts.showBubbles ? (
                        <div className="as-bubbles">
                          {item.choices.map((ch, cIdx) => {
                            const letter = String.fromCharCode(65 + cIdx);
                            const filled = showAnswerKey && ch.isCorrect;
                            return (
                              <span
                                key={ch.id}
                                className={`as-bubble${filled ? ' filled' : ''}`}
                              >
                                {letter}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="as-line-blank">
                          {showAnswerKey ? correctLetter : '\u00A0'}
                        </span>
                      )}
                      {opts.showMarks && (
                        <span className="paper-q-marks">[{item.marks}]</span>
                      )}
                    </div>
                  </div>
                );
              }

              const lineCount = Math.max(2, 2 + (item.extraLines || 0));
              return (
                <div key={item.id} className="as-item">
                  <div className="as-mcq-row">
                    <span className="as-num">{idx + 1}.</span>
                    <span>Short Answer</span>
                    {opts.showMarks && (
                      <span className="paper-q-marks">[{item.marks}]</span>
                    )}
                  </div>
                  <div className="as-saq-block">
                    {showAnswerKey && item.answer.trim() ? (
                      <div className="paper-saq-answer" style={{ marginLeft: 0 }}>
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
          <div className="option-row">
            <span>Columns</span>
            <select
              className="select-input"
              value={opts.columns}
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
      </aside>
    </div>
  );
}
