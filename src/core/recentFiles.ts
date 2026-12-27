export const RECENT_FILES_STORAGE_KEY = 'freetst.recentFiles.v1';
export const MAX_RECENT_FILES = 10;

export interface RecentFileEntry {
  path: string;
  name: string;
  openedAt: number;
}

function normalizePathKey(filePath: string): string {
  return filePath.trim().replace(/\//g, '\\').toLowerCase();
}

function extractBasename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function writeEntries(entries: RecentFileEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(RECENT_FILES_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota or access errors
  }
}

/**
 * Returns up to 10 recently opened files from localStorage, newest first.
 */
export function getRecentFiles(): RecentFileEntry[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }

  try {
    const raw = localStorage.getItem(RECENT_FILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    const valid: RecentFileEntry[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.path !== 'string' ||
        !item.path.trim() ||
        typeof item.name !== 'string' ||
        typeof item.openedAt !== 'number'
      ) {
        continue;
      }
      const key = normalizePathKey(item.path);
      if (seen.has(key)) continue;
      seen.add(key);
      valid.push({
        path: item.path.trim(),
        name: item.name.trim() || extractBasename(item.path.trim()),
        openedAt: item.openedAt,
      });
      if (valid.length >= MAX_RECENT_FILES) break;
    }

    return valid;
  } catch {
    return [];
  }
}

/**
 * Adds or moves a file to the top of the recent files list (max 10, deduped case-insensitively).
 */
export function addRecentFile(path: string, name?: string): RecentFileEntry[] {
  const trimmedPath = path.trim();
  const current = getRecentFiles();
  if (!trimmedPath) {
    return current;
  }

  const key = normalizePathKey(trimmedPath);
  const resolvedName = name?.trim() || extractBasename(trimmedPath);
  const filtered = current.filter((entry) => normalizePathKey(entry.path) !== key);

  const next: RecentFileEntry[] = [
    {
      path: trimmedPath,
      name: resolvedName,
      openedAt: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_RECENT_FILES);

  writeEntries(next);
  return next;
}

/**
 * Removes a file from the recent files list (matching case-insensitively on Windows paths).
 */
export function removeRecentFile(path: string): RecentFileEntry[] {
  const key = normalizePathKey(path);
  const next = getRecentFiles().filter((entry) => normalizePathKey(entry.path) !== key);
  writeEntries(next);
  return next;
}

/**
 * Clears all stored recent files.
 */
export function clearRecentFiles(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(RECENT_FILES_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
