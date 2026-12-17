import { useEffect, useRef, useState } from 'react';
import { fileAdapter } from './fileAdapter';
import {
  classifyDroppedBrowserFiles,
  classifyDroppedPaths,
  type ClassifiedDrop,
} from './fileDrop';

export interface DragOverlayState {
  active: boolean;
  hasSupported: boolean;
  fileNames: string[];
}

export interface UseFileDropOptions {
  disabled: boolean;
  onDropFiles: (classified: ClassifiedDrop) => void;
}

const IDLE_OVERLAY: DragOverlayState = {
  active: false,
  hasSupported: true,
  fileNames: [],
};

export function useFileDrop({ disabled, onDropFiles }: UseFileDropOptions): DragOverlayState {
  const [overlay, setOverlay] = useState<DragOverlayState>(IDLE_OVERLAY);
  const disabledRef = useRef(disabled);
  const onDropRef = useRef(onDropFiles);

  disabledRef.current = disabled;
  onDropRef.current = onDropFiles;

  useEffect(() => {
    if (disabled) {
      setOverlay(IDLE_OVERLAY);
    }
  }, [disabled]);

  useEffect(() => {
    if (fileAdapter.isNative()) {
      let unlisten: (() => void) | null = null;
      let cancelled = false;

      (async () => {
        try {
          const { getCurrentWebview } = await import('@tauri-apps/api/webview');
          const stop = await getCurrentWebview().onDragDropEvent((event) => {
            if (cancelled) return;
            const payload = event.payload;

            if (payload.type === 'enter') {
              if (disabledRef.current) return;
              const classified = classifyDroppedPaths(payload.paths);
              setOverlay({
                active: true,
                hasSupported: classified.supported.length > 0,
                fileNames: [
                  ...classified.supported.map((f) => f.name),
                  ...classified.unsupportedNames,
                ],
              });
            } else if (payload.type === 'leave') {
              setOverlay(IDLE_OVERLAY);
            } else if (payload.type === 'drop') {
              setOverlay(IDLE_OVERLAY);
              if (disabledRef.current) return;
              const classified = classifyDroppedPaths(payload.paths);
              onDropRef.current(classified);
            }
          });

          if (cancelled) {
            stop();
          } else {
            unlisten = stop;
          }
        } catch {
          // Ignore if webview drag-drop API is unavailable
        }
      })();

      return () => {
        cancelled = true;
        if (unlisten) unlisten();
      };
    }

    // Browser dev fallback using HTML5 Drag and Drop API
    let dragDepth = 0;

    const hasFiles = (e: DragEvent): boolean => {
      const types = e.dataTransfer?.types;
      return Boolean(types && Array.from(types).includes('Files'));
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth += 1;
      if (disabledRef.current) return;
      setOverlay({
        active: true,
        hasSupported: true,
        fileNames: [],
      });
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = disabledRef.current ? 'none' : 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        setOverlay(IDLE_OVERLAY);
      }
    };

    const onDrop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      setOverlay(IDLE_OVERLAY);
      if (disabledRef.current) return;

      const fileList = Array.from(e.dataTransfer?.files ?? []);
      if (fileList.length === 0) return;

      const loaded = await Promise.all(
        fileList.map(async (file) => ({
          name: file.name,
          content: await file.text(),
        }))
      );
      onDropRef.current(classifyDroppedBrowserFiles(loaded));
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return overlay;
}
