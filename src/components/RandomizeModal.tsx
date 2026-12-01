import { useState } from 'react';
import type { RandomizeOptions } from '../core/types';

export interface RandomizeModalProps {
  currentVersion: number;
  onClose: () => void;
  onRandomize: (options: RandomizeOptions) => void;
}

export function RandomizeModal({
  currentVersion,
  onClose,
  onRandomize,
}: RandomizeModalProps) {
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleChoices, setShuffleChoices] = useState(true);
  const [seed, setSeed] = useState<number>(() => Math.floor(Math.random() * 900000) + 100000);
  const [versionNumber, setVersionNumber] = useState<number>(currentVersion + 1);

  const handleApply = () => {
    onRandomize({
      shuffleQuestions,
      shuffleChoices,
      seed,
      versionNumber,
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Randomize Test</span>
          <button className="modal-close" onClick={onClose}>
            X
          </button>
        </div>

        <div className="modal-body">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
            />
            Shuffle question order
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={shuffleChoices}
              onChange={(e) => setShuffleChoices(e.target.checked)}
            />
            Shuffle unlocked MCQ choices (keeps locked choices in place)
          </label>

          <div className="form-row">
            <label className="checkbox-label">
              Seed:
              <input
                type="number"
                className="number-input"
                style={{ width: 100 }}
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 0)}
              />
            </label>
            <button
              className="btn btn-sm"
              onClick={() => setSeed(Math.floor(Math.random() * 900000) + 100000)}
            >
              New Seed
            </button>
          </div>

          <div className="form-row">
            <label className="checkbox-label">
              Test Version Number:
              <input
                type="number"
                className="number-input"
                min={1}
                value={versionNumber}
                onChange={(e) => setVersionNumber(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={!shuffleQuestions && !shuffleChoices}
            onClick={handleApply}
          >
            Randomize
          </button>
        </div>
      </div>
    </div>
  );
}
