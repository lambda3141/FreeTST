import { useEffect, useMemo, useState } from 'react';
import { findDuplicates, findNearDuplicates } from '../core/duplicates';
import type { QuestionItem } from '../core/types';
import '../styles/quality-modals.css';

export interface DuplicatesModalProps {
  items: QuestionItem[];
  onClose: () => void;
  onJumpToItem: (id: string) => void;
  onDeleteItem?: (id: string) => void;
  onDeactivateItem?: (id: string) => void;
}

type DupTab = 'exact' | 'near';

export function DuplicatesModal({
  items,
  onClose,
  onJumpToItem,
  onDeleteItem,
  onDeactivateItem,
}: DuplicatesModalProps) {
  const [thresholdPct, setThresholdPct] = useState<number>(75);

  const exactGroups = useMemo(() => findDuplicates(items), [items]);
  const nearPairs = useMemo(
    () => findNearDuplicates(items, thresholdPct / 100),
    [items, thresholdPct]
  );

  const [activeTab, setActiveTab] = useState<DupTab>(() =>
    exactGroups.length === 0 && nearPairs.length > 0 ? 'near' : 'exact'
  );

  const itemById = useMemo(() => {
    const map = new Map<string, QuestionItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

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

  const renderItemActions = (id: string) => {
    const item = itemById.get(id);
    const isInactive = item ? !item.isActive : false;

    return (
      <div className="qm-dup-item-actions">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            onJumpToItem(id);
            onClose();
          }}
        >
          Jump
        </button>
        {onDeactivateItem && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={isInactive}
            onClick={() => onDeactivateItem(id)}
            title={isInactive ? 'Already inactive' : 'Deactivate this question'}
          >
            {isInactive ? 'Inactive' : 'Deactivate'}
          </button>
        )}
        {onDeleteItem && (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => onDeleteItem(id)}
            title="Delete this question"
          >
            Delete
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog modal-wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Duplicate Question Check"
      >
        <div className="modal-header">
          <span>
            Duplicate Question Check ({exactGroups.length} exact, {nearPairs.length} near)
          </span>
          <button type="button" className="modal-close" onClick={onClose} title="Close">
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="qm-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'exact'}
              className={`qm-tab${activeTab === 'exact' ? ' active' : ''}`}
              onClick={() => setActiveTab('exact')}
            >
              Exact Duplicates
              <span
                className={`qm-badge ${
                  exactGroups.length > 0 ? 'qm-badge-warn' : 'qm-badge-muted'
                }`}
              >
                {exactGroups.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'near'}
              className={`qm-tab${activeTab === 'near' ? ' active' : ''}`}
              onClick={() => setActiveTab('near')}
            >
              Near-Duplicates
              <span
                className={`qm-badge ${
                  nearPairs.length > 0 ? 'qm-badge-info' : 'qm-badge-muted'
                }`}
              >
                {nearPairs.length}
              </span>
            </button>
          </div>

          {activeTab === 'exact' && (
            <>
              {exactGroups.length === 0 ? (
                <div className="qm-empty-box is-ok">No exact duplicate stems found.</div>
              ) : (
                <div className="qm-dup-list">
                  {exactGroups.map((g, idx) => (
                    <div key={g.normalizedStem || idx} className="qm-dup-card">
                      <div className="qm-dup-card-header">
                        <strong>
                          Group {idx + 1} ({g.itemIds.length} items)
                        </strong>
                        <span className="qm-badge qm-badge-warn">100% Exact</span>
                      </div>

                      {g.itemIds.map((id, i) => {
                        const item = itemById.get(id);
                        return (
                          <div key={id} className="qm-dup-item-row">
                            <div className="qm-dup-item-text">
                              <strong>#{g.indices[i]}</strong>{' '}
                              {item && !item.isActive && (
                                <span className="qm-badge qm-badge-muted">Inactive</span>
                              )}{' '}
                              {item?.stem ?? g.sampleStem}
                            </div>
                            {renderItemActions(id)}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'near' && (
            <>
              <div className="qm-slider-bar">
                <div className="qm-slider-group">
                  <label htmlFor="near-dup-threshold">
                    <strong>Similarity threshold:</strong>
                  </label>
                  <input
                    id="near-dup-threshold"
                    type="range"
                    className="qm-slider-input"
                    min={60}
                    max={95}
                    step={1}
                    value={thresholdPct}
                    onChange={(e) => setThresholdPct(Number(e.target.value))}
                  />
                  <span className="qm-slider-val">{thresholdPct}%</span>
                </div>
                <span className="qm-note-text">
                  Combines word overlap and character similarity (excludes exact matches).
                </span>
              </div>

              {nearPairs.length === 0 ? (
                <div className="qm-empty-box is-ok">
                  No near-duplicate stems found at {thresholdPct}% similarity or higher.
                </div>
              ) : (
                <div className="qm-dup-list">
                  {nearPairs.map((pair) => {
                    const itemA = itemById.get(pair.itemAId);
                    const itemB = itemById.get(pair.itemBId);
                    const pct = Math.round(pair.similarity * 100);
                    return (
                      <div key={`${pair.itemAId}-${pair.itemBId}`} className="qm-dup-card">
                        <div className="qm-dup-card-header">
                          <strong>
                            Q#{pair.indexA} vs Q#{pair.indexB}
                          </strong>
                          <span
                            className={`qm-badge ${
                              pct >= 85 ? 'qm-badge-warn' : 'qm-badge-info'
                            }`}
                          >
                            {pct}% similar
                          </span>
                        </div>

                        <div className="qm-dup-item-row">
                          <div className="qm-dup-item-text">
                            <strong>#{pair.indexA}</strong>{' '}
                            {itemA && !itemA.isActive && (
                              <span className="qm-badge qm-badge-muted">Inactive</span>
                            )}{' '}
                            {pair.stemA}
                          </div>
                          {renderItemActions(pair.itemAId)}
                        </div>

                        <div className="qm-dup-item-row">
                          <div className="qm-dup-item-text">
                            <strong>#{pair.indexB}</strong>{' '}
                            {itemB && !itemB.isActive && (
                              <span className="qm-badge qm-badge-muted">Inactive</span>
                            )}{' '}
                            {pair.stemB}
                          </div>
                          {renderItemActions(pair.itemBId)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
