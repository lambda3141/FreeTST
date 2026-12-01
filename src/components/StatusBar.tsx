export interface StatusBarProps {
  fileName: string;
  isDirty: boolean;
  version: number;
  totalItems: number;
  activeItems: number;
  totalMarks: number;
  statusMessage?: string;
}

export function StatusBar({
  fileName,
  isDirty,
  version,
  totalItems,
  activeItems,
  totalMarks,
  statusMessage,
}: StatusBarProps) {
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
      <div className="status-spacer" />
      {statusMessage && <div className="status-item status-msg">{statusMessage}</div>}
    </footer>
  );
}
