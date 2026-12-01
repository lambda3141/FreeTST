import { useMemo } from 'react';
import { findDuplicates } from '../core/duplicates';
import type { QuestionItem } from '../core/types';

export interface DuplicatesModalProps {
  items: QuestionItem[];
  onClose: () => void;
  onJumpToItem: (id: string) => void;
}

export function DuplicatesModal({ items, onClose, onJumpToItem }: DuplicatesModalProps) {
  const groups = useMemo(() => findDuplicates(items), [items]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Duplicate Question Check ({groups.length} group(s))</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          {groups.length === 0 ? (
            <div className="editor-section">No duplicate stems found.</div>
          ) : (
            groups.map((g, idx) => (
              <div key={g.normalizedStem || idx} className="dup-group">
                <div>
                  <strong>Group {idx + 1}:</strong> {g.sampleStem}
                </div>
                <div className="dup-links">
                  {g.itemIds.map((id, i) => (
                    <button
                      key={id}
                      className="btn btn-sm"
                      onClick={() => {
                        onJumpToItem(id);
                        onClose();
                      }}
                    >
                      Jump to #{g.indices[i]}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
