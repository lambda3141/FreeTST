export type SupportedDropKind = 'tst' | 'txt';

export interface DroppedFileEntry {
  kind: SupportedDropKind;
  name: string;
  path: string | null;
  content?: string;
}

export interface ClassifiedDrop {
  supported: DroppedFileEntry[];
  tstFiles: DroppedFileEntry[];
  txtFiles: DroppedFileEntry[];
  unsupportedNames: string[];
}

export function getFileBasename(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function getSupportedDropKind(nameOrPath: string): SupportedDropKind | null {
  const lower = nameOrPath.trim().toLowerCase();
  if (lower.endsWith('.tst')) return 'tst';
  if (lower.endsWith('.txt')) return 'txt';
  return null;
}

export function classifyDroppedPaths(paths: string[]): ClassifiedDrop {
  const supported: DroppedFileEntry[] = [];
  const tstFiles: DroppedFileEntry[] = [];
  const txtFiles: DroppedFileEntry[] = [];
  const unsupportedNames: string[] = [];

  for (const rawPath of paths) {
    if (!rawPath || !rawPath.trim()) continue;
    const name = getFileBasename(rawPath);
    const kind = getSupportedDropKind(name);
    if (!kind) {
      unsupportedNames.push(name);
      continue;
    }
    const entry: DroppedFileEntry = { kind, name, path: rawPath };
    supported.push(entry);
    if (kind === 'tst') tstFiles.push(entry);
    else txtFiles.push(entry);
  }

  return { supported, tstFiles, txtFiles, unsupportedNames };
}

export function classifyDroppedBrowserFiles(
  files: Array<{ name: string; content: string }>
): ClassifiedDrop {
  const supported: DroppedFileEntry[] = [];
  const tstFiles: DroppedFileEntry[] = [];
  const txtFiles: DroppedFileEntry[] = [];
  const unsupportedNames: string[] = [];

  for (const file of files) {
    const name = getFileBasename(file.name);
    const kind = getSupportedDropKind(name);
    if (!kind) {
      unsupportedNames.push(name);
      continue;
    }
    const entry: DroppedFileEntry = {
      kind,
      name,
      path: null,
      content: file.content,
    };
    supported.push(entry);
    if (kind === 'tst') tstFiles.push(entry);
    else txtFiles.push(entry);
  }

  return { supported, tstFiles, txtFiles, unsupportedNames };
}

export function deriveTstFileNameFromTxt(txtName: string): string {
  const base = getFileBasename(txtName).trim();
  if (!base) return 'Untitled.tst';
  const withoutExt = base.replace(/\.txt$/i, '');
  return withoutExt ? `${withoutExt}.tst` : 'Untitled.tst';
}
