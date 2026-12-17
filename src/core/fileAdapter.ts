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
  readFileAtPath(path: string): Promise<OpenedFile | null>;
  getCliOpenFilePath(): Promise<string | null>;
  openFileInNewWindow(path: string): Promise<string | null>;
  setWindowTitle(title: string): Promise<void>;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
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

function downloadFileBrowserFallback(
  content: string,
  filename: string,
  mimeType = 'application/xml;charset=utf-8'
): string {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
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
    if (!isTauriRuntime()) {
      return downloadFileBrowserFallback(content, suggestedName);
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const target = await save({
      defaultPath: suggestedName,
      filters: [{ name: 'Schoolhouse Test', extensions: ['tst'] }],
    });
    if (!target) return null;
    const finalPath = target.toLowerCase().endsWith('.tst') ? target : `${target}.tst`;
    await writeTextFile(finalPath, content);
    return finalPath;
  },

  async saveTxtFileAs(content: string, suggestedName = 'Untitled.txt'): Promise<string | null> {
    if (!isTauriRuntime()) {
      return downloadFileBrowserFallback(content, suggestedName, 'text/plain;charset=utf-8');
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const target = await save({
      defaultPath: suggestedName,
      filters: [{ name: 'Plain Text Files', extensions: ['txt'] }],
    });
    if (!target) return null;
    const finalPath = target.toLowerCase().endsWith('.txt') ? target : `${target}.txt`;
    await writeTextFile(finalPath, content);
    return finalPath;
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
