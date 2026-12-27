import { useEffect, useMemo, useState } from 'react';
import { computeAnswerKeyStats } from '../core/keyStats';
import {
  applyBatchQualityFixes,
  applyQuickFixToItem,
  lintTestItems,
  type LintIssue,
} from '../core/sbaLinter';
import type { QuestionItem } from '../core/types';
import '../styles/quality-modals.css';

export interface QualityModalProps {
  items: QuestionItem[];
  onClose: () => void;
  onJumpToItem: (id: string) => void;
  onApplyFixes: (updater: (items: QuestionItem[]) => QuestionItem[], message: string) => void;
}

type IssueFilter = 'all' | 'errors' | 'warnings';

function truncateStem(stem: string, maxLen = 70): string {
  const clean = stem.replace(/\s+/g, ' ').trim();
  if (!clean) return '(empty stem)';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3).trimEnd()}...`;
}

export function QualityModal({
  items,
  onClose,
  onJumpToItem,
  onApplyFixes,
}: QualityModalProps) {
  const [filter, setFilter] = useState<IssueFilter>('all');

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

  const summary = useMemo(() => lintTestItems(items), [items]);
  const keyStats = useMemo(() => computeAnswerKeyStats(items), [items]);

  const itemById = useMemo(() => {
    const map = new Map<string, QuestionItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const fixableIssuesCount = useMemo(
    () => summary.issues.filter((iss) => iss.fixable).length,
    [summary.issues]
  );

  const batchPreviewCount = useMemo(() => {
    if (fixableIssuesCount === 0) return 0;
    return applyBatchQualityFixes(items).fixedCount;
  }, [items, fixableIssuesCount]);

  const visibleIssues = useMemo(() => {
    if (filter === 'errors') {
      return summary.issues.filter((i) => i.severity === 'error');
    }
    if (filter === 'warnings') {
      return summary.issues.filter((i) => i.severity === 'warning');
    }
    return summary.issues;
  }, [summary.issues, filter]);

  const handleAutoFixAll = () => {
    if (batchPreviewCount === 0) return;
    onApplyFixes(
      (prev) => applyBatchQualityFixes(prev).items,
      `Auto-fixed safe SBA issues across ${batchPreviewCount} question(s)`
    );
  };

  const handleFixSingleIssue = (issue: LintIssue) => {
    onApplyFixes(
      (prev) =>
        prev.map((it) =>
          it.id === issue.itemId ? applyQuickFixToItem(it, issue.ruleId) : it
        ),
      `Fixed "${issue.ruleId}" on Q#${issue.itemIndex}`
    );
  };

  const expectedSharePct =
    keyStats.maxChoiceCount >= 2 ? 100 / keyStats.maxChoiceCount : 25;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-dialog modal-quality"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Test Quality and SBA Check"
      >
        <div className="modal-header">
          <span>Test Quality &amp; SBA Check</span>
          <button className="modal-close" onClick={onClose} title="Close">
            X
          </button>
        </div>

        <div className="modal-body">
          <div className="qm-summary-grid">
            <div className="qm-stat-card">
              <span className="qm-stat-value">{items.length}</span>
              <span className="qm-stat-label">Total Questions</span>
            </div>
            <div className="qm-stat-card">
              <span
                className={`qm-stat-value ${summary.errorCount > 0 ? 'qm-stat-err' : 'qm-stat-ok'}`}
              >
                {summary.errorCount}
              </span>
              <span className="qm-stat-label">Errors</span>
            </div>
            <div className="qm-stat-card">
              <span
                className={`qm-stat-value ${summary.warningCount > 0 ? 'qm-stat-warn' : 'qm-stat-ok'}`}
              >
                {summary.warningCount}
              </span>
              <span className="qm-stat-label">SBA Warnings</span>
            </div>
            <div className="qm-stat-card">
              <span className="qm-stat-value">{fixableIssuesCount}</span>
              <span className="qm-stat-label">Auto-Fixable</span>
            </div>
          </div>

          <div className="qm-key-panel">
            <div className="qm-key-header">
              <span className="qm-key-title">
                MCQ Answer-Key Balance ({keyStats.totalActiveMcq} active MCQ
                {keyStats.totalActiveMcq === 1 ? '' : 's'})
              </span>
              {keyStats.totalActiveMcq > 0 && (
                keyStats.isImbalanced ? (
                  <span className="qm-badge qm-badge-warn">Imbalanced Key</span>
                ) : (
                  <span className="qm-badge qm-badge-ok">Balanced</span>
                )
              )}
            </div>

            {keyStats.totalActiveMcq === 0 ? (
              <div className="qm-note-text">No active multiple-choice questions to analyze.</div>
            ) : (
              <>
                <div className="qm-key-bars">
                  {keyStats.distribution.map((entry) => {
                    const isSkewed =
                      keyStats.keyedMcqCount >= 4 &&
                      Math.abs(entry.percentage - expectedSharePct) > 15;
                    return (
                      <div key={entry.letter} className="qm-key-row">
                        <span className="qm-key-letter">{entry.letter}</span>
                        <div className="qm-key-track">
                          <div
                            className={`qm-key-fill${isSkewed ? ' is-skewed' : ''}`}
                            style={{ width: `${Math.min(100, entry.percentage)}%` }}
                          />
                        </div>
                        <span className="qm-key-meta">
                          {entry.count} ({entry.percentage.toFixed(1)}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="qm-key-footer">
                  <span>
                    {keyStats.maxStreak.length > 0
                      ? `Longest streak: ${keyStats.maxStreak.length} × ${keyStats.maxStreak.letter} (starting Q#${keyStats.maxStreak.startQuestionNumber})`
                      : 'No keyed MCQs yet.'}
                  </span>
                  {keyStats.maxStreak.length >= 4 && (
                    <span className="qm-badge qm-badge-warn">
                      Streak Alert ({keyStats.maxStreak.length} in a row)
                    </span>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="qm-toolbar">
            <div className="qm-filter-group">
              <button
                type="button"
                className={`qm-filter-btn${filter === 'all' ? ' active' : ''}`}
                onClick={() => setFilter('all')}
              >
                All ({summary.issues.length})
              </button>
              <button
                type="button"
                className={`qm-filter-btn${filter === 'errors' ? ' active' : ''}`}
                onClick={() => setFilter('errors')}
              >
                Errors ({summary.errorCount})
              </button>
              <button
                type="button"
                className={`qm-filter-btn${filter === 'warnings' ? ' active' : ''}`}
                onClick={() => setFilter('warnings')}
              >
                SBA Warnings ({summary.warningCount})
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={batchPreviewCount === 0}
              onClick={handleAutoFixAll}
              title="Sorts and locks numeric choice sets, locks All/None of the above choices, and capitalizes negative stem words"
            >
              Auto-Fix All Safe Issues ({fixableIssuesCount})
            </button>
          </div>

          {summary.issues.length === 0 ? (
            <div className="qm-empty-box is-ok">
              No errors or SBA quality warnings found.
            </div>
          ) : visibleIssues.length === 0 ? (
            <div className="qm-empty-box">
              No issues match the selected filter.
            </div>
          ) : (
            <div className="qm-issue-list">
              {visibleIssues.map((issue, idx) => {
                const item = itemById.get(issue.itemId);
                return (
                  <div key={`${issue.itemId}-${issue.ruleId}-${idx}`} className="qm-issue-row">
                    <div className="qm-issue-main">
                      <div className="qm-issue-header">
                        <span
                          className={`qm-badge ${
                            issue.severity === 'error' ? 'qm-badge-err' : 'qm-badge-warn'
                          }`}
                        >
                          {issue.severity === 'error' ? 'ERROR' : 'WARN'}
                        </span>
                        <span className="qm-issue-qnum">Q#{issue.itemIndex}</span>
                        {item && !item.isActive && (
                          <span className="qm-badge qm-badge-muted">Inactive</span>
                        )}
                        <span className="qm-issue-stem" title={item?.stem ?? ''}>
                          {truncateStem(item?.stem ?? '')}
                        </span>
                      </div>
                      <div className="qm-issue-msg">{issue.message}</div>
                    </div>

                    <div className="qm-issue-actions">
                      {issue.fixable && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleFixSingleIssue(issue)}
                        >
                          Fix
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          onJumpToItem(issue.itemId);
                          onClose();
                        }}
                      >
                        Jump
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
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
