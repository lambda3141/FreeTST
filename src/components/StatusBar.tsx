import type { AnswerKeyStats } from '../core/keyStats';

export interface StatusBarProps {
  fileName: string;
  isDirty: boolean;
  version: number;
  totalItems: number;
  activeItems: number;
  totalMarks: number;
  statusMessage?: string;
  lintErrorCount?: number;
  lintWarningCount?: number;
  onOpenQuality?: () => void;
  keyStats?: AnswerKeyStats;
}

export function StatusBar({
  fileName,
  isDirty,
  version,
  totalItems,
  activeItems,
  totalMarks,
  statusMessage,
  lintErrorCount = 0,
  lintWarningCount = 0,
  onOpenQuality,
  keyStats,
}: StatusBarProps) {
  const lintLabel =
    lintErrorCount === 0 && lintWarningCount === 0
      ? '0 issues'
      : [
          lintErrorCount > 0 ? `${lintErrorCount} err` : '',
          lintWarningCount > 0 ? `${lintWarningCount} warn` : '',
        ]
          .filter(Boolean)
          .join(', ');

  const lintStateClass =
    lintErrorCount > 0 ? 'has-errors' : lintWarningCount > 0 ? 'has-warnings' : 'is-clean';

  const keyEntries = keyStats
    ? keyStats.distribution.filter(
        (entry, idx) => idx < 4 || entry.count > 0 || idx < keyStats.maxChoiceCount
      )
    : [];

  const keyHasWarning = Boolean(
    keyStats && (keyStats.isImbalanced || keyStats.maxStreak.length >= 4)
  );

  const keySummaryText =
    keyStats && keyStats.totalActiveMcq > 0
      ? `Key ${keyEntries.map((e) => `${e.letter}:${e.count}`).join(' ')}`
      : '';

  const keyTooltip =
    keyStats && keyStats.totalActiveMcq > 0
      ? [
          `MCQ answer key across ${keyStats.totalActiveMcq} active MCQ(s): ${keyEntries
            .map((e) => `${e.letter}: ${e.count} (${e.percentage.toFixed(1)}%)`)
            .join(', ')}`,
          keyStats.maxStreak.length > 0
            ? `Longest streak: ${keyStats.maxStreak.length} × ${keyStats.maxStreak.letter} (Q#${keyStats.maxStreak.startQuestionNumber})`
            : '',
          keyStats.isImbalanced ? 'Warning: Answer key distribution is imbalanced.' : '',
          onOpenQuality ? 'Click to open Quality & SBA Check.' : '',
        ]
          .filter(Boolean)
          .join('\n')
      : undefined;

  return (
    <footer className="status-bar">
      <div className="status-item" title={fileName}>
        <strong>
          {fileName}
          {isDirty ? ' *' : ''}
        </strong>
      </div>
      <span className="status-sep" />
      <div className="status-item">Version: {version}</div>
      <span className="status-sep" />
      <div className="status-item">
        Questions: {activeItems} / {totalItems} active
      </div>
      <span className="status-sep" />
      <div className="status-item">Total Marks: {totalMarks}</div>

      {onOpenQuality && (
        <>
          <span className="status-sep" />
          <button
            type="button"
            className={`status-lint-btn ${lintStateClass}`}
            onClick={onOpenQuality}
            title={`Quality & SBA Check: ${lintErrorCount} error(s), ${lintWarningCount} warning(s)`}
          >
            {lintLabel}
          </button>
        </>
      )}

      {keyStats && keyStats.totalActiveMcq > 0 && (
        <>
          <span className="status-sep" />
          <button
            type="button"
            className={`status-key-btn${keyHasWarning ? ' is-imbalanced' : ''}`}
            onClick={onOpenQuality}
            disabled={!onOpenQuality}
            title={keyTooltip}
          >
            <span>{keySummaryText}</span>
            {keyStats.maxStreak.length >= 4 && (
              <span className="status-key-flag">· {keyStats.maxStreak.length}×{keyStats.maxStreak.letter}</span>
            )}
            {keyStats.isImbalanced && keyStats.maxStreak.length < 4 && (
              <span className="status-key-flag">(!)</span>
            )}
          </button>
        </>
      )}

      <div className="status-spacer" />
      {statusMessage && (
        <div className="status-item status-msg" title={statusMessage}>
          {statusMessage}
        </div>
      )}
    </footer>
  );
}
