import { useMemo, useState } from 'react';
import type { QuestionItem } from '../core/types';

export interface FindReplaceModalProps {
  items: QuestionItem[];
  onClose: () => void;
  onJumpToItem: (id: string) => void;
  onReplaceAll: (findText: string, replaceText: string, matchCase: boolean) => number;
}

export function FindReplaceModal({
  items,
  onClose,
  onJumpToItem,
  onReplaceAll,
}: FindReplaceModalProps) {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [lastResult, setLastResult] = useState('');

  const matches = useMemo(() => {
    if (!findText) return [];
    const needle = matchCase ? findText : findText.toLowerCase();
    const contains = (s: string) => (matchCase ? s : s.toLowerCase()).includes(needle);

    return items
      .map((item, idx) => {
        const hitStem = contains(item.stem);
        const hitNotes = contains(item.notes);
        const hitExtra =
          item.type === 'MultipleChoice'
            ? item.choices.some((c) => contains(c.text))
            : contains(item.answer);
        if (hitStem || hitNotes || hitExtra) {
          return { id: item.id, index: idx + 1, stem: item.stem };
        }
        return null;
      })
      .filter((m): m is { id: string; index: number; stem: string } => m !== null);
  }, [items, findText, matchCase]);

  const handleReplaceAll = () => {
    if (!findText) return;
    const count = onReplaceAll(findText, replaceText, matchCase);
    setLastResult(`Replaced ${count} occurrence(s).`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Find / Replace</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="option-col">
            <label className="field-label" htmlFor="find-input">
              Find what
            </label>
            <input
              id="find-input"
              type="text"
              className="text-input"
              autoFocus
              value={findText}
              onChange={(e) => {
                setFindText(e.target.value);
                setLastResult('');
              }}
            />
          </div>

          <div className="option-col">
            <label className="field-label" htmlFor="replace-input">
              Replace with
            </label>
            <input
              id="replace-input"
              type="text"
              className="text-input"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
            />
          </div>

          <div className="form-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(e) => setMatchCase(e.target.checked)}
              />
              Match case
            </label>
            {findText && <span>{matches.length} matching question(s)</span>}
            {lastResult && <span style={{ color: '#005a9e' }}>{lastResult}</span>}
          </div>

          {matches.length > 0 && (
            <div className="editor-section" style={{ maxHeight: 180, overflowY: 'auto' }}>
              {matches.map((m) => (
                <div key={m.id} className="option-row">
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    #{m.index}: {m.stem.replace(/\s+/g, ' ').trim()}
                  </span>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      onJumpToItem(m.id);
                      onClose();
                    }}
                  >
                    Jump
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button
            className="btn btn-primary"
            disabled={!findText}
            onClick={handleReplaceAll}
          >
            Replace All
          </button>
        </div>
      </div>
    </div>
  );
}
