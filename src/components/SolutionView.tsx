import type { DocumentOptions, SolutionOptions, TestDocument } from '../core/types';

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
          <div className="paper-title-group">
            <h1 className="paper-title">
              {opts.titleGroup.title ? `${opts.titleGroup.title} — Solution` : 'Solution'}
            </h1>
          </div>

          <div
            className={`paper-questions ${opts.columns === 2 ? 'cols-2' : ''} ${
              !opts.columnLineVisible ? 'no-col-line' : ''
            }`}
          >
            {activeItems.map((item, idx) => (
              <div
                key={item.id}
                className={`paper-question${item.keepTogether ? ' keep-together' : ''}`}
              >
                <div className="paper-q-header">
                  <span className="paper-q-num">{idx + 1}.</span>
                  <div className="paper-q-stem">{item.stem}</div>
                  {opts.showMarks && <span className="paper-q-marks">[{item.marks}]</span>}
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
                      const letter = String.fromCharCode(65 + cIdx);
                      return (
                        <div
                          key={ch.id}
                          className={`paper-choice${ch.isCorrect ? ' is-key' : ''}`}
                          style={ch.isCorrect ? { color: keyColor } : undefined}
                        >
                          <span>{letter}.</span>
                          <span>{ch.text}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {item.type === 'ShortAnswer' && !sol.hideShortAnswer && (
                  <div
                    className={`paper-saq-answer${opts.answerLinesVisible ? ' with-lines' : ''}`}
                    style={{ color: keyColor }}
                  >
                    {item.answer || '(no model answer)'}
                  </div>
                )}

                {sol.showNotes && item.notes.trim() && (
                  <div className="paper-q-notes">
                    {sol.notesLeader ? `${sol.notesLeader} ` : 'Notes: '}
                    {item.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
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
