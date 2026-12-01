import React, { useState } from 'react';
import type { ChoiceItem, MultipleChoiceItem, QuestionItem, ShortAnswerItem } from '../core/types';

export interface DesignViewProps {
  items: QuestionItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdateItem: (id: string, updater: (item: QuestionItem) => QuestionItem) => void;
  onMoveItem: (id: string, direction: 'up' | 'down') => void;
  onBulkSetMarks: (marks: number) => void;
  onAddMcq: () => void;
  onAddSaq: () => void;
}

function letterForIndex(index: number): string {
  return String.fromCharCode(65 + index);
}

function makeChoiceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function DesignView({
  items,
  selectedId,
  onSelect,
  onUpdateItem,
  onMoveItem,
  onBulkSetMarks,
  onAddMcq,
  onAddSaq,
}: DesignViewProps) {
  const [bulkMarks, setBulkMarks] = useState<string>('1');

  const selectedIndex = items.findIndex((it) => it.id === selectedId);
  const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null;

  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(items.length - 1, selectedIndex < 0 ? 0 : selectedIndex + 1);
      onSelect(items[next].id);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = Math.max(0, selectedIndex < 0 ? 0 : selectedIndex - 1);
      onSelect(items[prev].id);
    }
  };

  const applyBulkMarks = () => {
    const val = Number(bulkMarks);
    if (!Number.isNaN(val) && val >= 0) {
      onBulkSetMarks(val);
    }
  };

  return (
    <div className="design-view">
      <section className="design-left">
        <div className="design-list-bar">
          <div className="design-list-bar-group">
            <button
              className="btn btn-sm"
              disabled={selectedIndex <= 0}
              onClick={() => selectedItem && onMoveItem(selectedItem.id, 'up')}
              title="Move selected item up"
            >
              Up
            </button>
            <button
              className="btn btn-sm"
              disabled={selectedIndex < 0 || selectedIndex >= items.length - 1}
              onClick={() => selectedItem && onMoveItem(selectedItem.id, 'down')}
              title="Move selected item down"
            >
              Down
            </button>
          </div>
          <div className="design-list-bar-group">
            <span>All Marks:</span>
            <input
              type="number"
              className="number-input"
              style={{ width: 48, height: 22 }}
              min={0}
              step={0.5}
              value={bulkMarks}
              onChange={(e) => setBulkMarks(e.target.value)}
            />
            <button className="btn btn-sm" onClick={applyBulkMarks} disabled={items.length === 0}>
              Apply
            </button>
          </div>
        </div>

        <div
          className="item-table-wrap"
          tabIndex={0}
          onKeyDown={handleTableKeyDown}
          aria-label="Question list"
        >
          <table className="item-table">
            <thead>
              <tr>
                <th className="col-num">#</th>
                <th className="col-active" title="Active">
                  Act
                </th>
                <th className="col-type">Type</th>
                <th className="col-marks">Marks</th>
                <th className="col-stem">Stem</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: '#555', padding: 12 }}>
                    No questions yet. Use + MCQ, + SAQ, Open, or Import .txt.
                  </td>
                </tr>
              ) : (
                items.map((item, idx) => {
                  const isSelected = item.id === selectedId;
                  const stemPreview = item.stem.replace(/\s+/g, ' ').trim() || '(empty stem)';
                  return (
                    <tr
                      key={item.id}
                      className={`${isSelected ? 'selected' : ''} ${!item.isActive ? 'inactive' : ''}`}
                      onClick={() => onSelect(item.id)}
                    >
                      <td className="col-num">{idx + 1}</td>
                      <td
                        className="col-active"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={item.isActive}
                          onChange={(e) =>
                            onUpdateItem(item.id, (prev) => ({
                              ...prev,
                              isActive: e.target.checked,
                            }))
                          }
                        />
                      </td>
                      <td className="col-type">
                        {item.type === 'MultipleChoice' ? 'MCQ' : 'SAQ'}
                      </td>
                      <td className="col-marks">{item.marks}</td>
                      <td className="col-stem" title={item.stem}>
                        {stemPreview}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="design-right">
        {!selectedItem ? (
          <div className="empty-editor">
            <p>Select a question on the left to edit, or add a new question.</p>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button className="btn" onClick={onAddMcq}>
                + Add MCQ
              </button>
              <button className="btn" onClick={onAddSaq}>
                + Add SAQ
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="editor-header">
              <span className="editor-title">
                Question #{selectedIndex + 1} ({selectedItem.type === 'MultipleChoice' ? 'Multiple Choice' : 'Short Answer'})
              </span>
              <div className="form-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedItem.isActive}
                    onChange={(e) =>
                      onUpdateItem(selectedItem.id, (prev) => ({
                        ...prev,
                        isActive: e.target.checked,
                      }))
                    }
                  />
                  Active
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedItem.keepTogether}
                    onChange={(e) =>
                      onUpdateItem(selectedItem.id, (prev) => ({
                        ...prev,
                        keepTogether: e.target.checked,
                      }))
                    }
                  />
                  Keep Together
                </label>
                <label className="checkbox-label">
                  Marks:
                  <input
                    type="number"
                    className="number-input"
                    min={0}
                    step={0.5}
                    value={selectedItem.marks}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdateItem(selectedItem.id, (prev) => ({
                        ...prev,
                        marks: Number.isNaN(val) ? 0 : val,
                      }));
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="editor-section">
              <label className="field-label" htmlFor="stem-editor">
                Question Stem
              </label>
              <textarea
                id="stem-editor"
                className="text-area"
                rows={4}
                value={selectedItem.stem}
                onChange={(e) =>
                  onUpdateItem(selectedItem.id, (prev) => ({
                    ...prev,
                    stem: e.target.value,
                  }))
                }
              />
            </div>

            {selectedItem.type === 'MultipleChoice' ? (
              <McqEditor
                item={selectedItem}
                onChange={(updater) =>
                  onUpdateItem(selectedItem.id, (prev) =>
                    prev.type === 'MultipleChoice' ? updater(prev) : prev
                  )
                }
              />
            ) : (
              <SaqEditor
                item={selectedItem}
                onChange={(updater) =>
                  onUpdateItem(selectedItem.id, (prev) =>
                    prev.type === 'ShortAnswer' ? updater(prev) : prev
                  )
                }
              />
            )}

            <div className="editor-section">
              <label className="field-label" htmlFor="notes-editor">
                Notes / Explanation (optional)
              </label>
              <textarea
                id="notes-editor"
                className="text-area"
                rows={2}
                value={selectedItem.notes}
                onChange={(e) =>
                  onUpdateItem(selectedItem.id, (prev) => ({
                    ...prev,
                    notes: e.target.value,
                  }))
                }
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function McqEditor({
  item,
  onChange,
}: {
  item: MultipleChoiceItem;
  onChange: (updater: (prev: MultipleChoiceItem) => MultipleChoiceItem) => void;
}) {
  const handleChoiceText = (choiceId: string, text: string) => {
    onChange((prev) => ({
      ...prev,
      choices: prev.choices.map((c) => (c.id === choiceId ? { ...c, text } : c)),
    }));
  };

  const handleSetCorrect = (choiceId: string) => {
    onChange((prev) => ({
      ...prev,
      choices: prev.choices.map((c) => ({ ...c, isCorrect: c.id === choiceId })),
    }));
  };

  const handleToggleLock = (choiceId: string, locked: boolean) => {
    onChange((prev) => ({
      ...prev,
      choices: prev.choices.map((c) => (c.id === choiceId ? { ...c, locked } : c)),
    }));
  };

  const handleAddChoice = () => {
    const newChoice: ChoiceItem = {
      id: makeChoiceId(),
      text: '',
      isCorrect: false,
      locked: false,
      active: 1,
    };
    onChange((prev) => ({
      ...prev,
      choices: [...prev.choices, newChoice],
    }));
  };

  const handleRemoveChoice = (choiceId: string) => {
    onChange((prev) => {
      if (prev.choices.length <= 2) return prev;
      return {
        ...prev,
        choices: prev.choices.filter((c) => c.id !== choiceId),
      };
    });
  };

  return (
    <div className="editor-section">
      <div className="option-row">
        <span className="field-label" style={{ margin: 0 }}>
          Choices (select radio for correct answer; Lock keeps position during shuffle)
        </span>
        <div className="form-row">
          <label className="checkbox-label">
            Columns:
            <select
              className="select-input"
              value={item.numberOfChoicesColumns}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  numberOfChoicesColumns: Number(e.target.value),
                }))
              }
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </label>
          <button className="btn btn-sm" onClick={handleAddChoice}>
            + Add Choice
          </button>
        </div>
      </div>

      <div className="choice-list">
        {item.choices.map((choice, idx) => (
          <div key={choice.id} className="choice-row">
            <input
              type="radio"
              name={`correct-${item.id}`}
              checked={choice.isCorrect}
              onChange={() => handleSetCorrect(choice.id)}
              title="Mark as correct answer"
            />
            <span className="choice-letter">{letterForIndex(idx)}.</span>
            <input
              type="text"
              className="text-input choice-input"
              value={choice.text}
              onChange={(e) => handleChoiceText(choice.id, e.target.value)}
              placeholder={`Choice ${letterForIndex(idx)}`}
            />
            <label className="checkbox-label" title="Lock choice position when randomizing">
              <input
                type="checkbox"
                checked={choice.locked}
                onChange={(e) => handleToggleLock(choice.id, e.target.checked)}
              />
              Lock
            </label>
            <button
              className="btn btn-sm btn-danger"
              disabled={item.choices.length <= 2}
              onClick={() => handleRemoveChoice(choice.id)}
              title="Remove choice"
            >
              X
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function SaqEditor({
  item,
  onChange,
}: {
  item: ShortAnswerItem;
  onChange: (updater: (prev: ShortAnswerItem) => ShortAnswerItem) => void;
}) {
  return (
    <div className="editor-section">
      <label className="field-label" htmlFor="saq-answer-editor">
        Model Answer
      </label>
      <textarea
        id="saq-answer-editor"
        className="text-area"
        rows={5}
        value={item.answer}
        onChange={(e) =>
          onChange((prev) => ({
            ...prev,
            answer: e.target.value,
          }))
        }
      />

      <div className="form-row">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={item.autoLines}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                autoLines: e.target.checked,
              }))
            }
          />
          Auto Answer Lines
        </label>
        <label className="checkbox-label">
          Extra Lines:
          <input
            type="number"
            className="number-input"
            min={0}
            max={30}
            value={item.extraLines}
            onChange={(e) =>
              onChange((prev) => ({
                ...prev,
                extraLines: Math.max(0, Number(e.target.value) || 0),
              }))
            }
          />
        </label>
      </div>
    </div>
  );
}
