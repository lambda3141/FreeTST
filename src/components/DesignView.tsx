import React, { useEffect, useMemo, useRef, useState } from 'react';
import { applyQuickFixToItem, lintTestItems, type LintIssue } from '../core/sbaLinter';
import type { ChoiceItem, MultipleChoiceItem, QuestionItem, ShortAnswerItem } from '../core/types';
import '../styles/design-enhancements.css';

export type BulkMarksScope = 'all' | 'selected' | 'mcq' | 'saq';

export interface DesignViewProps {
  items: QuestionItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdateItem: (id: string, updater: (item: QuestionItem) => QuestionItem) => void;
  onMoveItem: (id: string, direction: 'up' | 'down') => void;
  onBulkSetMarks: (marks: number) => void;
  onAddMcq: () => void;
  onAddSaq: () => void;
  onInsertItemAfter?: (afterId: string | null, type: 'MultipleChoice' | 'ShortAnswer') => void;
  onDuplicateItem?: (id: string) => void;
  onReorderItem?: (fromId: string, toId: string) => void;
  onBulkDelete?: (ids: string[]) => void;
  onBulkSetActive?: (ids: string[], isActive: boolean) => void;
  onBulkSetMarksScoped?: (
    marks: number,
    scope: 'all' | 'selected' | 'mcq' | 'saq',
    selectedIds: string[]
  ) => void;
  onOpenQualityModal?: () => void;
}

const DRAG_MIME_TYPE = 'application/x-freetst-item-id';
const SPLIT_WIDTH_STORAGE_KEY = 'freetst.designSplitWidthPx';
const MIN_LEFT_PANE_PX = 280;
const MAX_LEFT_PANE_RATIO = 0.65;
const LEVEL_SUGGESTIONS = ['Recall', 'Understanding', 'Application', 'Analysis', 'Clinical'] as const;

type TypeFilter = 'all' | 'MultipleChoice' | 'ShortAnswer';
type StatusFilter = 'all' | 'active' | 'inactive';
type IssuesFilter = 'all' | 'issues';

function letterForIndex(index: number): string {
  return String.fromCharCode(65 + index);
}

function makeChoiceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function displayMetaValue(value: string | undefined): string {
  if (!value) return '';
  return value.trim() === '------' ? '' : value;
}

function matchesSearch(item: QuestionItem, needle: string): boolean {
  if (item.stem.toLowerCase().includes(needle)) return true;
  if (item.notes.toLowerCase().includes(needle)) return true;
  if (displayMetaValue(item.category).toLowerCase().includes(needle)) return true;
  if (displayMetaValue(item.level).toLowerCase().includes(needle)) return true;
  if (displayMetaValue(item.group).toLowerCase().includes(needle)) return true;
  if (item.type === 'MultipleChoice') {
    return item.choices.some((c) => c.text.toLowerCase().includes(needle));
  }
  return item.answer.toLowerCase().includes(needle);
}

function formatIssueTooltip(issues: LintIssue[]): string {
  return issues
    .map((iss) => `[${iss.severity === 'error' ? 'Error' : 'Warning'}] ${iss.message}`)
    .join('\n');
}

function loadSavedSplitWidth(): number | null {
  try {
    const raw = window.localStorage.getItem(SPLIT_WIDTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= MIN_LEFT_PANE_PX) {
      return Math.round(parsed);
    }
  } catch {
    // Ignore storage failures
  }
  return null;
}

function saveSplitWidth(width: number | null): void {
  try {
    if (width === null) {
      window.localStorage.removeItem(SPLIT_WIDTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SPLIT_WIDTH_STORAGE_KEY, String(Math.round(width)));
    }
  } catch {
    // Ignore storage failures
  }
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
  onInsertItemAfter,
  onDuplicateItem,
  onReorderItem,
  onBulkDelete,
  onBulkSetActive,
  onBulkSetMarksScoped,
  onOpenQualityModal,
}: DesignViewProps) {
  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [issuesFilter, setIssuesFilter] = useState<IssuesFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Bulk marks state
  const [bulkMarks, setBulkMarks] = useState<string>('1');
  const [marksScope, setMarksScope] = useState<BulkMarksScope>('all');

  // Multi-selection state
  const [rawCheckedIds, setRawCheckedIds] = useState<Set<string>>(() => new Set());
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const lastCheckboxShiftRef = useRef<boolean>(false);

  // Drag-and-drop row reorder state
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverState, setDragOverState] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);
  const draggedIdRef = useRef<string | null>(null);

  // Resizable split pane state
  const [leftPaneWidth, setLeftPaneWidth] = useState<number | null>(() => loadSavedSplitWidth());
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const splitterCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      splitterCleanupRef.current?.();
      splitterCleanupRef.current = null;
    };
  }, []);

  // Metadata panel collapse state
  const [metadataOpen, setMetadataOpen] = useState<boolean>(true);

  // Row ref map for auto-scrolling selected row into view
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  // SBA & Validation linter summary
  const lintSummary = useMemo(() => lintTestItems(items), [items]);

  // Distinct metadata suggestions and category filter options
  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      const cat = displayMetaValue(it.category).trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const groupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      const grp = displayMetaValue(it.group).trim();
      if (grp) set.add(grp);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const levelOptions = useMemo(() => {
    const set = new Set<string>(LEVEL_SUGGESTIONS);
    for (const it of items) {
      const lvl = displayMetaValue(it.level).trim();
      if (lvl) set.add(lvl);
    }
    return Array.from(set);
  }, [items]);

  // If the chosen category no longer exists in the document, treat as 'all'
  const effectiveCategoryFilter =
    categoryFilter !== 'all' && categoryOptions.includes(categoryFilter) ? categoryFilter : 'all';

  useEffect(() => {
    if (categoryFilter !== 'all' && !categoryOptions.includes(categoryFilter)) {
      setCategoryFilter('all');
    }
  }, [categoryFilter, categoryOptions]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const hasActiveFilters =
    trimmedSearch.length > 0 ||
    typeFilter !== 'all' ||
    statusFilter !== 'all' ||
    issuesFilter !== 'all' ||
    effectiveCategoryFilter !== 'all';

  const filteredEntries = useMemo(() => {
    const result: Array<{ item: QuestionItem; docIndex: number }> = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (typeFilter !== 'all' && item.type !== typeFilter) continue;
      if (statusFilter === 'active' && !item.isActive) continue;
      if (statusFilter === 'inactive' && item.isActive) continue;
      if (issuesFilter === 'issues') {
        const itemIssues = lintSummary.byItemId[item.id];
        if (!itemIssues || itemIssues.length === 0) continue;
      }
      if (
        effectiveCategoryFilter !== 'all' &&
        displayMetaValue(item.category).trim() !== effectiveCategoryFilter
      ) {
        continue;
      }
      if (trimmedSearch && !matchesSearch(item, trimmedSearch)) continue;
      result.push({ item, docIndex: i });
    }
    return result;
  }, [
    items,
    typeFilter,
    statusFilter,
    issuesFilter,
    effectiveCategoryFilter,
    trimmedSearch,
    lintSummary.byItemId,
  ]);

  // Prune multi-selected IDs against current items
  const itemIdSet = useMemo(() => new Set(items.map((it) => it.id)), [items]);
  const checkedIds = useMemo(() => {
    const next = new Set<string>();
    for (const id of rawCheckedIds) {
      if (itemIdSet.has(id)) next.add(id);
    }
    return next;
  }, [rawCheckedIds, itemIdSet]);

  useEffect(() => {
    if (rawCheckedIds.size !== checkedIds.size) {
      setRawCheckedIds(checkedIds);
    }
  }, [rawCheckedIds.size, checkedIds]);

  const checkedCount = checkedIds.size;
  const checkedVisibleCount = useMemo(() => {
    let count = 0;
    for (const entry of filteredEntries) {
      if (checkedIds.has(entry.item.id)) count += 1;
    }
    return count;
  }, [filteredEntries, checkedIds]);

  const allFilteredSelected =
    filteredEntries.length > 0 && checkedVisibleCount === filteredEntries.length;
  const someFilteredSelected = checkedVisibleCount > 0 && !allFilteredSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  // Auto-scroll selected row into view whenever selectedId changes
  useEffect(() => {
    if (!selectedId) return;
    const row = rowRefs.current.get(selectedId);
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedId]);

  const selectedIndex = items.findIndex((it) => it.id === selectedId);
  const selectedItem = selectedIndex >= 0 ? items[selectedIndex] : null;
  const selectedIssues: LintIssue[] = selectedItem
    ? lintSummary.byItemId[selectedItem.id] ?? []
    : [];
  const selectedErrorCount = selectedIssues.filter((i) => i.severity === 'error').length;
  const selectedWarningCount = selectedIssues.length - selectedErrorCount;
  const selectedFixableCount = selectedIssues.filter((i) => i.fixable).length;

  const hasAnyMcq = useMemo(() => items.some((it) => it.type === 'MultipleChoice'), [items]);
  const hasAnySaq = useMemo(() => items.some((it) => it.type === 'ShortAnswer'), [items]);

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setStatusFilter('all');
    setIssuesFilter('all');
    setCategoryFilter('all');
  };

  // Keyboard navigation across visible filtered rows
  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && checkedCount > 0) {
      e.stopPropagation();
      setRawCheckedIds(new Set());
      return;
    }
    if (filteredEntries.length === 0) return;
    const currentFilteredIdx = filteredEntries.findIndex((entry) => entry.item.id === selectedId);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx =
        currentFilteredIdx < 0
          ? 0
          : Math.min(filteredEntries.length - 1, currentFilteredIdx + 1);
      const nextId = filteredEntries[nextIdx].item.id;
      onSelect(nextId);
      setAnchorId(nextId);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx =
        currentFilteredIdx < 0 ? 0 : Math.max(0, currentFilteredIdx - 1);
      const prevId = filteredEntries[prevIdx].item.id;
      onSelect(prevId);
      setAnchorId(prevId);
    }
  };

  // Multi-selection helpers
  const handleToggleSelectAllFiltered = () => {
    if (filteredEntries.length === 0) return;
    setRawCheckedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (itemIdSet.has(id)) next.add(id);
      }
      if (allFilteredSelected) {
        for (const entry of filteredEntries) {
          next.delete(entry.item.id);
        }
      } else {
        for (const entry of filteredEntries) {
          next.add(entry.item.id);
        }
      }
      return next;
    });
  };

  const handleRowClick = (
    e: React.MouseEvent<HTMLTableRowElement>,
    itemId: string,
    filteredIdx: number
  ) => {
    if (e.shiftKey) {
      e.preventDefault();
      const effectiveAnchor = anchorId ?? selectedId;
      const anchorIdx = effectiveAnchor
        ? filteredEntries.findIndex((entry) => entry.item.id === effectiveAnchor)
        : -1;
      const start = anchorIdx >= 0 ? Math.min(anchorIdx, filteredIdx) : filteredIdx;
      const end = anchorIdx >= 0 ? Math.max(anchorIdx, filteredIdx) : filteredIdx;

      setRawCheckedIds((prev) => {
        const next = e.ctrlKey || e.metaKey ? new Set(prev) : new Set<string>();
        for (let i = start; i <= end; i++) {
          next.add(filteredEntries[i].item.id);
        }
        return next;
      });
      onSelect(itemId);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setRawCheckedIds((prev) => {
        const next = new Set<string>();
        for (const id of prev) {
          if (itemIdSet.has(id)) next.add(id);
        }
        if (next.size === 0 && selectedId && selectedId !== itemId && itemIdSet.has(selectedId)) {
          next.add(selectedId);
        }
        if (next.has(itemId)) {
          next.delete(itemId);
        } else {
          next.add(itemId);
        }
        return next;
      });
      setAnchorId(itemId);
      onSelect(itemId);
      return;
    }

    setAnchorId(itemId);
    onSelect(itemId);
  };

  const handleCheckboxChange = (itemId: string, filteredIdx: number) => {
    const isShift = lastCheckboxShiftRef.current;
    lastCheckboxShiftRef.current = false;

    setRawCheckedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (itemIdSet.has(id)) next.add(id);
      }

      if (isShift && anchorId) {
        const anchorIdx = filteredEntries.findIndex((entry) => entry.item.id === anchorId);
        if (anchorIdx >= 0) {
          const shouldCheck = !next.has(itemId);
          const start = Math.min(anchorIdx, filteredIdx);
          const end = Math.max(anchorIdx, filteredIdx);
          for (let i = start; i <= end; i++) {
            if (shouldCheck) {
              next.add(filteredEntries[i].item.id);
            } else {
              next.delete(filteredEntries[i].item.id);
            }
          }
          return next;
        }
      }

      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
    setAnchorId(itemId);
  };

  // Batch operations
  const handleBatchSetActive = (isActive: boolean) => {
    const ids = Array.from(checkedIds);
    if (ids.length === 0) return;
    if (onBulkSetActive) {
      onBulkSetActive(ids, isActive);
    } else {
      for (const id of ids) {
        onUpdateItem(id, (prev) => ({ ...prev, isActive }));
      }
    }
  };

  const handleBatchDelete = () => {
    const ids = Array.from(checkedIds);
    if (ids.length === 0 || !onBulkDelete) return;
    onBulkDelete(ids);
    setRawCheckedIds(new Set());
  };

  const parsedBulkMarks = Number(bulkMarks);
  const isBulkMarksDisabled =
    items.length === 0 ||
    bulkMarks.trim() === '' ||
    Number.isNaN(parsedBulkMarks) ||
    parsedBulkMarks < 0 ||
    (marksScope === 'selected' && checkedCount === 0) ||
    (marksScope === 'mcq' && !hasAnyMcq) ||
    (marksScope === 'saq' && !hasAnySaq);

  const applyBulkMarks = () => {
    if (isBulkMarksDisabled) return;
    const selectedArr = Array.from(checkedIds);
    if (onBulkSetMarksScoped) {
      onBulkSetMarksScoped(parsedBulkMarks, marksScope, selectedArr);
      return;
    }
    if (marksScope === 'all') {
      onBulkSetMarks(parsedBulkMarks);
      return;
    }
    for (const it of items) {
      const matches =
        (marksScope === 'selected' && checkedIds.has(it.id)) ||
        (marksScope === 'mcq' && it.type === 'MultipleChoice') ||
        (marksScope === 'saq' && it.type === 'ShortAnswer');
      if (matches) {
        onUpdateItem(it.id, (prev) => ({ ...prev, marks: parsedBulkMarks }));
      }
    }
  };

  // List insertion helpers
  const handleInsertMcq = () => {
    if (onInsertItemAfter) {
      onInsertItemAfter(selectedId, 'MultipleChoice');
    } else {
      onAddMcq();
    }
  };

  const handleInsertSaq = () => {
    if (onInsertItemAfter) {
      onInsertItemAfter(selectedId, 'ShortAnswer');
    } else {
      onAddSaq();
    }
  };

  // HTML5 drag-and-drop row reordering (strictly custom MIME type, never Files)
  const canDragReorder = !hasActiveFilters && Boolean(onReorderItem);

  const isInternalRowDrag = (e: React.DragEvent): boolean => {
    if (draggedIdRef.current !== null) return true;
    const types = e.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes(DRAG_MIME_TYPE));
  };

  const handleRowDragStart = (e: React.DragEvent<HTMLTableRowElement>, itemId: string) => {
    if (!canDragReorder) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    draggedIdRef.current = itemId;
    setDraggedItemId(itemId);
    setDragOverState(null);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_MIME_TYPE, itemId);
  };

  const handleRowDragEnter = (e: React.DragEvent<HTMLTableRowElement>) => {
    if (!isInternalRowDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleRowDragOver = (
    e: React.DragEvent<HTMLTableRowElement>,
    targetId: string,
    targetIndex: number
  ) => {
    if (!isInternalRowDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';

    const fromId = draggedIdRef.current;
    if (!fromId || fromId === targetId) {
      if (dragOverState !== null) setDragOverState(null);
      return;
    }
    const fromIndex = items.findIndex((it) => it.id === fromId);
    const position: 'above' | 'below' = fromIndex > targetIndex ? 'above' : 'below';
    if (!dragOverState || dragOverState.id !== targetId || dragOverState.position !== position) {
      setDragOverState({ id: targetId, position });
    }
  };

  const handleRowDragLeave = (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    if (!isInternalRowDrag(e)) return;
    e.stopPropagation();
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    setDragOverState((prev) => (prev?.id === targetId ? null : prev));
  };

  const handleRowDrop = (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    if (!isInternalRowDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const fromId = e.dataTransfer.getData(DRAG_MIME_TYPE) || draggedIdRef.current;
    draggedIdRef.current = null;
    setDraggedItemId(null);
    setDragOverState(null);

    if (fromId && fromId !== targetId && !hasActiveFilters && onReorderItem) {
      onReorderItem(fromId, targetId);
    }
  };

  const handleRowDragEnd = (e: React.DragEvent<HTMLTableRowElement>) => {
    e.stopPropagation();
    draggedIdRef.current = null;
    setDraggedItemId(null);
    setDragOverState(null);
  };

  // Resizable split pane handlers
  const clampPaneWidth = (rawWidth: number): number => {
    const containerWidth = containerRef.current?.getBoundingClientRect().width ?? 0;
    const maxWidth =
      containerWidth > 0
        ? Math.max(MIN_LEFT_PANE_PX, Math.floor(containerWidth * MAX_LEFT_PANE_RATIO))
        : Math.max(MIN_LEFT_PANE_PX, rawWidth);
    return Math.max(MIN_LEFT_PANE_PX, Math.min(maxWidth, Math.round(rawWidth)));
  };

  const handleSplitterMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const containerEl = containerRef.current;
    if (!containerEl) return;

    splitterCleanupRef.current?.();
    setIsResizing(true);
    let latestWidth = leftPaneWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const rect = containerEl.getBoundingClientRect();
      const nextWidth = clampPaneWidth(moveEvent.clientX - rect.left);
      latestWidth = nextWidth;
      setLeftPaneWidth(nextWidth);
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      splitterCleanupRef.current = null;
    };

    const onMouseUp = () => {
      cleanup();
      setIsResizing(false);
      if (latestWidth !== null) {
        saveSplitWidth(latestWidth);
      }
    };

    splitterCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleSplitterReset = () => {
    setLeftPaneWidth(null);
    saveSplitWidth(null);
  };

  const handleSplitterKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const containerEl = containerRef.current;
    if (!containerEl) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const leftEl = containerEl.querySelector('.design-left') as HTMLElement | null;
      const currentWidth = leftPaneWidth ?? leftEl?.getBoundingClientRect().width ?? 400;
      const delta = e.key === 'ArrowLeft' ? -20 : 20;
      const nextWidth = clampPaneWidth(currentWidth + delta);
      setLeftPaneWidth(nextWidth);
      saveSplitWidth(nextWidth);
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleSplitterReset();
    }
  };

  // Issues badge label & click handler
  const issuesBadgeLabel = useMemo(() => {
    const parts: string[] = [];
    if (lintSummary.errorCount > 0) parts.push(`${lintSummary.errorCount} err`);
    if (lintSummary.warningCount > 0) parts.push(`${lintSummary.warningCount} warn`);
    if (parts.length === 0) return '0 issues';
    return parts.join(', ');
  }, [lintSummary.errorCount, lintSummary.warningCount]);

  const handleIssuesBadgeClick = () => {
    if (onOpenQualityModal) {
      onOpenQualityModal();
    } else if (lintSummary.issues.length > 0) {
      setIssuesFilter((prev) => (prev === 'issues' ? 'all' : 'issues'));
    }
  };

  // Metadata summary when collapsed
  const selectedMetaSummary = useMemo(() => {
    if (!selectedItem) return '';
    const parts: string[] = [];
    const cat = displayMetaValue(selectedItem.category).trim();
    const lvl = displayMetaValue(selectedItem.level).trim();
    const grp = displayMetaValue(selectedItem.group).trim();
    if (cat) parts.push(cat);
    if (lvl) parts.push(lvl);
    if (grp) parts.push(grp);
    return parts.join(' · ');
  }, [selectedItem]);

  return (
    <div
      ref={containerRef}
      className={`design-view${isResizing ? ' is-resizing' : ''}`}
    >
      <section
        className="design-left"
        style={leftPaneWidth !== null ? { width: `${leftPaneWidth}px` } : undefined}
      >
        {/* Search & Filter Bar */}
        <div className="design-filter-bar">
          <div className="design-search-row">
            <div className="design-search-wrap">
              <input
                type="text"
                className="text-input design-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search stem, choices, answer, notes, metadata..."
                aria-label="Search questions"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  className="design-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            {items.length > 0 && (
              <button
                type="button"
                className={`lint-summary-btn ${
                  lintSummary.errorCount > 0
                    ? 'has-errors'
                    : lintSummary.warningCount > 0
                      ? 'has-warnings'
                      : 'is-clean'
                }`}
                onClick={handleIssuesBadgeClick}
                title={
                  onOpenQualityModal
                    ? 'Open Quality & SBA Check'
                    : 'Toggle Issues Only filter'
                }
              >
                {issuesBadgeLabel}
              </button>
            )}
          </div>

          <div className="design-filters-row">
            <select
              className="select-input design-filter-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              aria-label="Filter by question type"
              title="Filter by type"
            >
              <option value="all">All Types</option>
              <option value="MultipleChoice">MCQ</option>
              <option value="ShortAnswer">SAQ</option>
            </select>

            <select
              className="select-input design-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter by active status"
              title="Filter by status"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select
              className="select-input design-filter-select"
              value={issuesFilter}
              onChange={(e) => setIssuesFilter(e.target.value as IssuesFilter)}
              aria-label="Filter by validation issues"
              title="Filter by issues"
            >
              <option value="all">All Issues</option>
              <option value="issues">Issues Only</option>
            </select>

            <select
              className="select-input design-filter-select design-filter-select-cat"
              value={effectiveCategoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              title="Filter by category"
            >
              <option value="all">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <div className="design-filter-status">
              <div className="design-filter-status-left">
                <span className="design-filter-count">
                  Showing {filteredEntries.length} of {items.length}
                </span>
                <span className="design-filter-hint" title="Clear filters to drag-reorder rows">
                  (reorder paused)
                </span>
              </div>
              <button type="button" className="btn-link-sm" onClick={resetFilters}>
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {/* Authoring & Scoped Marks Bar */}
        <div className="design-list-bar">
          <div className="design-list-bar-group">
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleInsertMcq}
              title={
                selectedItem
                  ? `Insert new MCQ after #${selectedIndex + 1}`
                  : 'Add new MCQ'
              }
            >
              Insert +MCQ
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleInsertSaq}
              title={
                selectedItem
                  ? `Insert new SAQ after #${selectedIndex + 1}`
                  : 'Add new SAQ'
              }
            >
              Insert +SAQ
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!selectedItem || !onDuplicateItem}
              onClick={() => selectedItem && onDuplicateItem?.(selectedItem.id)}
              title={
                selectedItem
                  ? `Duplicate question #${selectedIndex + 1}`
                  : 'Select a question to duplicate'
              }
            >
              Duplicate
            </button>
            <span className="mini-sep" />
            <button
              type="button"
              className="btn btn-sm"
              disabled={hasActiveFilters || selectedIndex <= 0}
              onClick={() => selectedItem && onMoveItem(selectedItem.id, 'up')}
              title={
                hasActiveFilters
                  ? 'Clear search/filters to reorder questions'
                  : 'Move selected item up'
              }
            >
              Up
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={hasActiveFilters || selectedIndex < 0 || selectedIndex >= items.length - 1}
              onClick={() => selectedItem && onMoveItem(selectedItem.id, 'down')}
              title={
                hasActiveFilters
                  ? 'Clear search/filters to reorder questions'
                  : 'Move selected item down'
              }
            >
              Down
            </button>
          </div>

          <div className="design-list-bar-group">
            <span>Marks:</span>
            <select
              className="select-input design-scope-select"
              value={marksScope}
              onChange={(e) => setMarksScope(e.target.value as BulkMarksScope)}
              aria-label="Bulk marks scope"
              title="Questions to update marks for"
            >
              <option value="all">All</option>
              <option value="selected">Selected ({checkedCount})</option>
              <option value="mcq">MCQs</option>
              <option value="saq">SAQs</option>
            </select>
            <input
              type="number"
              className="number-input design-marks-input"
              min={0}
              step={0.5}
              value={bulkMarks}
              onChange={(e) => setBulkMarks(e.target.value)}
              aria-label="Bulk marks value"
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={applyBulkMarks}
              disabled={isBulkMarksDisabled}
            >
              Apply
            </button>
          </div>
        </div>

        {/* Multi-Select Batch Action Bar */}
        {checkedCount > 0 && (
          <div className="design-batch-bar">
            <div className="design-batch-info">
              <strong>
                {checkedCount} selected
                {hasActiveFilters && checkedVisibleCount !== checkedCount
                  ? ` (${checkedVisibleCount} shown)`
                  : ''}
              </strong>
              {!allFilteredSelected && filteredEntries.length > 0 && (
                <button
                  type="button"
                  className="btn-link-sm"
                  onClick={handleToggleSelectAllFiltered}
                >
                  Select All ({filteredEntries.length})
                </button>
              )}
              <button
                type="button"
                className="btn-link-sm"
                onClick={() => setRawCheckedIds(new Set())}
              >
                Clear
              </button>
            </div>
            <div className="design-batch-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleBatchSetActive(true)}
                title="Activate selected questions"
              >
                Activate
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => handleBatchSetActive(false)}
                title="Deactivate selected questions"
              >
                Deactivate
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={!onBulkDelete}
                onClick={handleBatchDelete}
                title={`Delete ${checkedCount} selected question(s)`}
              >
                Delete ({checkedCount})
              </button>
            </div>
          </div>
        )}

        {/* Question List Table */}
        <div
          className="item-table-wrap"
          tabIndex={0}
          onKeyDown={handleTableKeyDown}
          aria-label="Question list"
        >
          <table className="item-table">
            <thead>
              <tr>
                <th className="col-select">
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allFilteredSelected}
                    disabled={filteredEntries.length === 0}
                    onChange={handleToggleSelectAllFiltered}
                    title={
                      allFilteredSelected
                        ? 'Clear selection of visible questions'
                        : 'Select all visible questions'
                    }
                    aria-label="Select all visible questions"
                  />
                </th>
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
                  <td colSpan={6} style={{ textAlign: 'center', color: '#555', padding: 12 }}>
                    No questions yet. Use + MCQ, + SAQ, Open, or Import.
                  </td>
                </tr>
              ) : filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: '#555', padding: 12 }}>
                    No questions match the current search or filters.{' '}
                    <button type="button" className="btn-link-sm" onClick={resetFilters}>
                      Reset Filters
                    </button>
                  </td>
                </tr>
              ) : (
                filteredEntries.map(({ item, docIndex }, filteredIdx) => {
                  const isSelected = item.id === selectedId;
                  const isChecked = checkedIds.has(item.id);
                  const stemPreview = item.stem.replace(/\s+/g, ' ').trim() || '(empty stem)';
                  const rowIssues = lintSummary.byItemId[item.id] ?? [];
                  const rowErrorCount = rowIssues.filter((iss) => iss.severity === 'error').length;
                  const rowWarningCount = rowIssues.length - rowErrorCount;

                  const rowClasses = [
                    isSelected ? 'selected' : '',
                    isChecked ? 'multi-selected' : '',
                    !item.isActive ? 'inactive' : '',
                    canDragReorder ? 'is-draggable' : '',
                    draggedItemId === item.id ? 'is-dragging' : '',
                    dragOverState?.id === item.id
                      ? dragOverState.position === 'above'
                        ? 'drag-over-above'
                        : 'drag-over-below'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const numTooltip = hasActiveFilters
                    ? 'Drag reorder disabled while search/filters are active'
                    : canDragReorder
                      ? 'Drag row to reorder'
                      : undefined;

                  return (
                    <tr
                      key={item.id}
                      ref={(el) => {
                        if (el) {
                          rowRefs.current.set(item.id, el);
                        } else {
                          rowRefs.current.delete(item.id);
                        }
                      }}
                      className={rowClasses}
                      draggable={canDragReorder}
                      onDragStart={(e) => handleRowDragStart(e, item.id)}
                      onDragEnter={handleRowDragEnter}
                      onDragOver={(e) => handleRowDragOver(e, item.id, docIndex)}
                      onDragLeave={(e) => handleRowDragLeave(e, item.id)}
                      onDrop={(e) => handleRowDrop(e, item.id)}
                      onDragEnd={handleRowDragEnd}
                      onClick={(e) => handleRowClick(e, item.id, filteredIdx)}
                    >
                      <td
                        className="col-select"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onClick={(e) => {
                            e.stopPropagation();
                            lastCheckboxShiftRef.current = e.shiftKey;
                          }}
                          onChange={() => handleCheckboxChange(item.id, filteredIdx)}
                          aria-label={`Select question ${docIndex + 1}`}
                        />
                      </td>
                      <td className="col-num" title={numTooltip}>
                        {docIndex + 1}
                      </td>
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
                          aria-label={`Toggle active for question ${docIndex + 1}`}
                        />
                      </td>
                      <td className="col-type">
                        {item.type === 'MultipleChoice' ? 'MCQ' : 'SAQ'}
                      </td>
                      <td className="col-marks">{item.marks}</td>
                      <td className="col-stem">
                        <div className="stem-cell-inner">
                          <span className="stem-cell-text" title={item.stem || '(empty stem)'}>
                            {stemPreview}
                          </span>
                          {rowIssues.length > 0 && (
                            <span
                              className={`row-lint-badge ${
                                rowErrorCount > 0 ? 'is-error' : 'is-warning'
                              }`}
                              title={formatIssueTooltip(rowIssues)}
                            >
                              {rowErrorCount > 0 && rowWarningCount > 0
                                ? `${rowErrorCount}E ${rowWarningCount}W`
                                : rowErrorCount > 0
                                  ? `${rowErrorCount}E`
                                  : `${rowWarningCount}W`}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Resizable Split Divider */}
      <div
        className={`design-splitter${isResizing ? ' is-dragging' : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize question list and editor panes"
        tabIndex={0}
        title="Drag to resize panes (double-click to reset)"
        onMouseDown={handleSplitterMouseDown}
        onDoubleClick={handleSplitterReset}
        onKeyDown={handleSplitterKeyDown}
      />

      {/* Right-Hand Editor */}
      <section className="design-right">
        {!selectedItem ? (
          <div className="empty-editor">
            <p>Select a question on the left to edit, or add a new question.</p>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button type="button" className="btn" onClick={onAddMcq}>
                + Add MCQ
              </button>
              <button type="button" className="btn" onClick={onAddSaq}>
                + Add SAQ
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="editor-header">
              <span className="editor-title">
                Question #{selectedIndex + 1} (
                {selectedItem.type === 'MultipleChoice' ? 'Multiple Choice' : 'Short Answer'})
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
                        marks: Number.isNaN(val) || val < 0 ? 0 : val,
                      }));
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Inline SBA Linter & Validation Strip */}
            {selectedIssues.length > 0 && (
              <div
                className={`editor-lint-strip${selectedErrorCount > 0 ? ' has-errors' : ''}`}
                role="status"
              >
                <div className="editor-lint-header">
                  <span className="editor-lint-title">
                    {selectedErrorCount > 0 && selectedWarningCount > 0
                      ? `${selectedErrorCount} error(s), ${selectedWarningCount} warning(s)`
                      : selectedErrorCount > 0
                        ? `${selectedErrorCount} error(s)`
                        : `${selectedWarningCount} warning(s)`}
                  </span>
                  <div className="editor-lint-header-actions">
                    {selectedFixableCount > 1 && (
                      <button
                        type="button"
                        className="btn btn-sm lint-fix-btn"
                        onClick={() =>
                          onUpdateItem(selectedItem.id, (prev) => applyQuickFixToItem(prev))
                        }
                        title="Apply all safe quick fixes to this question"
                      >
                        Fix All ({selectedFixableCount})
                      </button>
                    )}
                    {onOpenQualityModal && (
                      <button
                        type="button"
                        className="btn btn-sm lint-fix-btn"
                        onClick={onOpenQualityModal}
                      >
                        Quality Check
                      </button>
                    )}
                  </div>
                </div>
                <div className="editor-lint-list">
                  {selectedIssues.map((issue, idx) => (
                    <div key={`${issue.ruleId}-${idx}`} className="editor-lint-item">
                      <span
                        className={`lint-tag ${
                          issue.severity === 'error' ? 'is-error' : 'is-warning'
                        }`}
                      >
                        {issue.severity === 'error' ? 'ERR' : 'WARN'}
                      </span>
                      <span className="editor-lint-msg">{issue.message}</span>
                      {issue.fixable && (
                        <button
                          type="button"
                          className="btn btn-sm lint-fix-btn"
                          onClick={() =>
                            onUpdateItem(selectedItem.id, (prev) =>
                              applyQuickFixToItem(prev, issue.ruleId)
                            )
                          }
                        >
                          Fix
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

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

            {/* Collapsible Metadata Section */}
            <div className="editor-section metadata-section">
              <button
                type="button"
                className="metadata-toggle"
                onClick={() => setMetadataOpen((prev) => !prev)}
                aria-expanded={metadataOpen}
              >
                <span className="metadata-toggle-label">
                  {metadataOpen ? '▾ Metadata' : '▸ Metadata'}
                </span>
                {selectedMetaSummary && (
                  <span className="metadata-summary" title={selectedMetaSummary}>
                    {selectedMetaSummary}
                  </span>
                )}
              </button>

              {metadataOpen && (
                <div className="metadata-grid">
                  <div className="metadata-field">
                    <label className="metadata-field-label" htmlFor="meta-category">
                      Category / Topic
                    </label>
                    <input
                      id="meta-category"
                      type="text"
                      className="text-input"
                      list="freetst-category-suggestions"
                      value={displayMetaValue(selectedItem.category)}
                      placeholder="e.g. Renal Physiology"
                      onChange={(e) =>
                        onUpdateItem(selectedItem.id, (prev) => ({
                          ...prev,
                          category: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="metadata-field">
                    <label className="metadata-field-label" htmlFor="meta-level">
                      Level
                    </label>
                    <input
                      id="meta-level"
                      type="text"
                      className="text-input"
                      list="freetst-level-suggestions"
                      value={displayMetaValue(selectedItem.level)}
                      placeholder="e.g. Application"
                      onChange={(e) =>
                        onUpdateItem(selectedItem.id, (prev) => ({
                          ...prev,
                          level: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="metadata-field">
                    <label className="metadata-field-label" htmlFor="meta-group">
                      Group
                    </label>
                    <input
                      id="meta-group"
                      type="text"
                      className="text-input"
                      list="freetst-group-suggestions"
                      value={displayMetaValue(selectedItem.group)}
                      placeholder="e.g. Module A"
                      onChange={(e) =>
                        onUpdateItem(selectedItem.id, (prev) => ({
                          ...prev,
                          group: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <datalist id="freetst-category-suggestions">
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat} />
                    ))}
                  </datalist>
                  <datalist id="freetst-level-suggestions">
                    {levelOptions.map((lvl) => (
                      <option key={lvl} value={lvl} />
                    ))}
                  </datalist>
                  <datalist id="freetst-group-suggestions">
                    {groupOptions.map((grp) => (
                      <option key={grp} value={grp} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>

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
  const [pendingRemoveChoiceId, setPendingRemoveChoiceId] = useState<string | null>(null);

  useEffect(() => {
    setPendingRemoveChoiceId(null);
  }, [item.id]);

  const handleChoiceText = (choiceId: string, text: string) => {
    onChange((prev) => ({
      ...prev,
      choices: prev.choices.map((c) => (c.id === choiceId ? { ...c, text } : c)),
    }));
  };

  const handleSetCorrect = (choiceId: string) => {
    setPendingRemoveChoiceId(null);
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

  const handleMoveChoice = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= item.choices.length) return;
    onChange((prev) => {
      if (target < 0 || target >= prev.choices.length) return prev;
      const nextChoices = [...prev.choices];
      const [moved] = nextChoices.splice(index, 1);
      nextChoices.splice(target, 0, moved);
      return {
        ...prev,
        choices: nextChoices,
      };
    });
  };

  const handleAddChoice = () => {
    const newChoice: ChoiceItem = {
      id: makeChoiceId(),
      text: '',
      isCorrect: false,
      locked: false,
      active: 0,
    };
    onChange((prev) => ({
      ...prev,
      choices: [...prev.choices, newChoice],
    }));
  };

  const performRemoveChoice = (choiceId: string) => {
    setPendingRemoveChoiceId(null);
    onChange((prev) => {
      if (prev.choices.length <= 2) return prev;
      return {
        ...prev,
        choices: prev.choices.filter((c) => c.id !== choiceId),
      };
    });
  };

  const handleRequestRemoveChoice = (choice: ChoiceItem) => {
    if (item.choices.length <= 2) return;
    if (choice.isCorrect) {
      setPendingRemoveChoiceId(choice.id);
      return;
    }
    performRemoveChoice(choice.id);
  };

  const pendingRemoveIdx = pendingRemoveChoiceId
    ? item.choices.findIndex((c) => c.id === pendingRemoveChoiceId)
    : -1;
  const pendingRemoveChoice = pendingRemoveIdx >= 0 ? item.choices[pendingRemoveIdx] : null;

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
              onChange={(e) => {
                const cols = Number(e.target.value);
                onChange((prev) => ({
                  ...prev,
                  numberOfChoicesColumns: cols,
                  rawProperties: {
                    ...(prev.rawProperties ?? {}),
                    UseLocalSettings: { type: 'Boolean', value: 'True' },
                  },
                }));
              }}
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </label>
          <button type="button" className="btn btn-sm" onClick={handleAddChoice}>
            + Add Choice
          </button>
        </div>
      </div>

      {pendingRemoveChoice && (
        <div className="choice-remove-confirm" role="alert">
          <span>
            Choice <strong>{letterForIndex(pendingRemoveIdx)}</strong> is currently marked as the
            correct answer. Remove it anyway? (You will need to select another correct answer.)
          </span>
          <div className="choice-remove-confirm-actions">
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => performRemoveChoice(pendingRemoveChoice.id)}
            >
              Remove
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPendingRemoveChoiceId(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="choice-list">
        {item.choices.map((choice, idx) => (
          <div
            key={choice.id}
            className={`choice-row${choice.isCorrect ? ' is-correct' : ''}`}
          >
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
            <button
              type="button"
              className="btn btn-sm btn-choice-order"
              disabled={idx === 0}
              onClick={() => handleMoveChoice(idx, -1)}
              title={`Move choice ${letterForIndex(idx)} up`}
              aria-label={`Move choice ${letterForIndex(idx)} up`}
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn-sm btn-choice-order"
              disabled={idx === item.choices.length - 1}
              onClick={() => handleMoveChoice(idx, 1)}
              title={`Move choice ${letterForIndex(idx)} down`}
              aria-label={`Move choice ${letterForIndex(idx)} down`}
            >
              ↓
            </button>
            <label className="checkbox-label" title="Lock choice position when randomizing">
              <input
                type="checkbox"
                checked={choice.locked}
                onChange={(e) => handleToggleLock(choice.id, e.target.checked)}
              />
              Lock
            </label>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={item.choices.length <= 2}
              onClick={() => handleRequestRemoveChoice(choice)}
              title={
                choice.isCorrect
                  ? 'Remove choice (currently marked correct)'
                  : 'Remove choice'
              }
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
