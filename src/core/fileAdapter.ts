export interface OpenedFile {
  path: string | null;
  name: string;
  content: string;
}

export interface FileAdapter {
  isNative(): boolean;
  openTstFile(): Promise<OpenedFile | null>;
  openTstFiles(): Promise<OpenedFile[]>;
  openTxtFile(): Promise<OpenedFile | null>;
  saveTstFile(content: string, existingPath?: string | null): Promise<string | null>;
  saveTstFileAs(content: string, suggestedName?: string): Promise<string | null>;
  saveTxtFileAs(content: string, suggestedName?: string): Promise<string | null>;
  saveTextFileAs(
    content: string,
    suggestedName: string,
    filterName: string,
    extensions: string[]
  ): Promise<string | null>;
  saveBinaryFileAs(
    bytes: Uint8Array,
    suggestedName: string,
    filterName: string,
    extensions: string[]
  ): Promise<string | null>;
  pickDirectory(): Promise<string | null>;
  writeTextFileToDir(dirPath: string, fileName: string, content: string): Promise<string>;
  readFileAtPath(path: string): Promise<OpenedFile | null>;
  getCliOpenFilePath(): Promise<string | null>;
  openFileInNewWindow(path: string): Promise<string | null>;
  openNewBlankWindow(): Promise<string | null>;
  confirmAction(message: string, title?: string): Promise<boolean>;
  setWindowTitle(title: string): Promise<void>;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

function normalizeExtensions(extensions: string[]): string[] {
  return extensions
    .map((ext) => ext.trim().replace(/^\./, '').toLowerCase())
    .filter((ext) => ext.length > 0);
}

function ensureExtension(filePath: string, extensions: string[]): string {
  const cleanExts = normalizeExtensions(extensions);
  if (cleanExts.length === 0) return filePath;
  const lower = filePath.toLowerCase();
  if (cleanExts.some((ext) => lower.endsWith(`.${ext}`))) {
    return filePath;
  }
  return `${filePath}.${cleanExts[0]}`;
}

function guessTextMimeType(fileName: string, extensions: string[] = []): string {
  const ext =
    normalizeExtensions(extensions)[0] ??
    fileName.split('.').pop()?.trim().toLowerCase() ??
    '';
  switch (ext) {
    case 'xml':
    case 'tst':
    case 'qti':
      return 'application/xml;charset=utf-8';
    case 'csv':
      return 'text/csv;charset=utf-8';
    case 'json':
      return 'application/json;charset=utf-8';
    case 'html':
    case 'htm':
      return 'text/html;charset=utf-8';
    default:
      return 'text/plain;charset=utf-8';
  }
}

function guessBinaryMimeType(fileName: string, extensions: string[] = []): string {
  const ext =
    normalizeExtensions(extensions)[0] ??
    fileName.split('.').pop()?.trim().toLowerCase() ??
    '';
  switch (ext) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'zip':
      return 'application/zip';
    case 'pdf':
      return 'application/pdf';
    default:
      return 'application/octet-stream';
  }
}

function joinDirAndFile(dirPath: string, fileName: string): string {
  const sep = dirPath.includes('\\') ? '\\' : '/';
  const cleanDir = dirPath.replace(/[\\/]+$/, '');
  const cleanFile = fileName.replace(/^[\\/]+/, '');
  return `${cleanDir}${sep}${cleanFile}`;
}

async function openFileBrowserFallback(accept: string): Promise<OpenedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const content = await file.text();
      resolve({ path: null, name: file.name, content });
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function openFilesBrowserFallback(accept: string): Promise<OpenedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) {
        resolve([]);
        return;
      }
      const results = await Promise.all(
        files.map(async (file) => ({
          path: null,
          name: file.name,
          content: await file.text(),
        }))
      );
      resolve(results);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

function downloadBlobBrowserFallback(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

function downloadFileBrowserFallback(
  content: string,
  filename: string,
  mimeType = 'application/xml;charset=utf-8'
): string {
  const blob = new Blob([content], { type: mimeType });
  return downloadBlobBrowserFallback(blob, filename);
}

function downloadBinaryBrowserFallback(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/octet-stream'
): string {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: mimeType });
  return downloadBlobBrowserFallback(blob, filename);
}

export const fileAdapter: FileAdapter = {
  isNative() {
    return isTauriRuntime();
  },

  async openTstFile(): Promise<OpenedFile | null> {
    if (!isTauriRuntime()) {
      return openFileBrowserFallback('.tst,.xml');
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Schoolhouse Test', extensions: ['tst'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const content = await readTextFile(selected);
    return { path: selected, name: basename(selected), content };
  },

  async openTstFiles(): Promise<OpenedFile[]> {
    if (!isTauriRuntime()) {
      return openFilesBrowserFallback('.tst,.xml');
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const selected = await open({
      multiple: true,
      filters: [{ name: 'Schoolhouse Test', extensions: ['tst'] }],
    });
    if (!selected) return [];
    const paths = Array.isArray(selected) ? selected : [selected];
    const results: OpenedFile[] = [];
    for (const filePath of paths) {
      const content = await readTextFile(filePath);
      results.push({ path: filePath, name: basename(filePath), content });
    }
    return results;
  },

  async openTxtFile(): Promise<OpenedFile | null> {
    if (!isTauriRuntime()) {
      return openFileBrowserFallback('.txt');
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Plain Text Files', extensions: ['txt'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const content = await readTextFile(selected);
    return { path: selected, name: basename(selected), content };
  },

  async saveTstFile(content: string, existingPath?: string | null): Promise<string | null> {
    if (!existingPath) {
      return this.saveTstFileAs(content);
    }
    if (!isTauriRuntime()) {
      return downloadFileBrowserFallback(content, basename(existingPath));
    }
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    await writeTextFile(existingPath, content);
    return existingPath;
  },

  async saveTstFileAs(content: string, suggestedName = 'Untitled.tst'): Promise<string | null> {
    return this.saveTextFileAs(content, suggestedName, 'Schoolhouse Test', ['tst']);
  },

  async saveTxtFileAs(content: string, suggestedName = 'Untitled.txt'): Promise<string | null> {
    return this.saveTextFileAs(content, suggestedName, 'Plain Text Files', ['txt']);
  },

  async saveTextFileAs(
    content: string,
    suggestedName: string,
    filterName: string,
    extensions: string[]
  ): Promise<string | null> {
    const cleanExts = normalizeExtensions(extensions);
    const defaultName = ensureExtension(suggestedName || 'Untitled', cleanExts);
    if (!isTauriRuntime()) {
      return downloadFileBrowserFallback(
        content,
        defaultName,
        guessTextMimeType(defaultName, cleanExts)
      );
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const target = await save({
      defaultPath: defaultName,
      filters: cleanExts.length > 0 ? [{ name: filterName, extensions: cleanExts }] : undefined,
    });
    if (!target) return null;
    const finalPath = ensureExtension(target, cleanExts);
    await writeTextFile(finalPath, content);
    return finalPath;
  },

  async saveBinaryFileAs(
    bytes: Uint8Array,
    suggestedName: string,
    filterName: string,
    extensions: string[]
  ): Promise<string | null> {
    const cleanExts = normalizeExtensions(extensions);
    const defaultName = ensureExtension(suggestedName || 'Untitled', cleanExts);
    if (!isTauriRuntime()) {
      return downloadBinaryBrowserFallback(
        bytes,
        defaultName,
        guessBinaryMimeType(defaultName, cleanExts)
      );
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const target = await save({
      defaultPath: defaultName,
      filters: cleanExts.length > 0 ? [{ name: filterName, extensions: cleanExts }] : undefined,
    });
    if (!target) return null;
    const finalPath = ensureExtension(target, cleanExts);
    await writeFile(finalPath, bytes);
    return finalPath;
  },

  async pickDirectory(): Promise<string | null> {
    if (!isTauriRuntime()) {
      return null;
    }
    const { open } = await import('@tauri-apps/plugin-dialog');
    const selected = await open({
      directory: true,
      multiple: false,
    });
    if (!selected || Array.isArray(selected)) return null;
    return selected;
  },

  async writeTextFileToDir(dirPath: string, fileName: string, content: string): Promise<string> {
    if (!isTauriRuntime()) {
      return downloadFileBrowserFallback(content, fileName, guessTextMimeType(fileName));
    }
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const fullPath = joinDirAndFile(dirPath, fileName);
    await writeTextFile(fullPath, content);
    return fullPath;
  },

  async readFileAtPath(path: string): Promise<OpenedFile | null> {
    if (!isTauriRuntime()) return null;
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const content = await readTextFile(path);
    return { path, name: basename(path), content };
  },

  async getCliOpenFilePath(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<string | null>('get_startup_file');
      return result || null;
    } catch {
      return null;
    }
  },

  async openFileInNewWindow(path: string): Promise<string | null> {
    if (!isTauriRuntime()) {
      throw new Error('Opening a new window requires the FreeTST desktop app.');
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('open_file_in_new_window', { filePath: path });
  },

  async openNewBlankWindow(): Promise<string | null> {
    if (!isTauriRuntime()) {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(window.location.href, '_blank');
      }
      return null;
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<string>('open_new_blank_window');
  },

  async confirmAction(message: string, title?: string): Promise<boolean> {
    if (!isTauriRuntime()) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm(title ? `${title}\n\n${message}` : message);
      }
      return false;
    }
    const { ask } = await import('@tauri-apps/plugin-dialog');
    return ask(message, { title: title ?? 'FreeTST', kind: 'warning' });
  },

  async setWindowTitle(title: string): Promise<void> {
    if (!isTauriRuntime()) {
      if (typeof document !== 'undefined') {
        document.title = title;
      }
      return;
    }
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setTitle(title);
    } catch {
      // Ignore if title cannot be updated
    }
  },
};
