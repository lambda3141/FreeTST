export interface OpenedFile {
  path: string | null;
  name: string;
  content: string;
}

export interface FileAdapter {
  isNative(): boolean;
  openTstFile(): Promise<OpenedFile | null>;
  openTxtFile(): Promise<OpenedFile | null>;
  saveTstFile(content: string, existingPath?: string | null): Promise<string | null>;
  saveTstFileAs(content: string, suggestedName?: string): Promise<string | null>;
  readFileAtPath(path: string): Promise<OpenedFile | null>;
  getCliOpenFilePath(): Promise<string | null>;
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

function downloadFileBrowserFallback(content: string, filename: string): string {
  const blob = new Blob([content], { type: 'application/xml;charset=utf-8' });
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
};
