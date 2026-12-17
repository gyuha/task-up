import type { Conflict } from './api';
import { useList } from './context';
import { Dialog } from './ui';

export function ConflictDialog({ conflict: { id, field, mine, theirs }, close }: { conflict: Conflict; close: () => void }) {
  const { update } = useList();
  return (
    <Dialog title={`Someone else changed this ${field}`} close={close}>
      <p className="muted">It changed while you were editing. Choose which version to keep.</p>
      <div className="conflict">
        <section aria-label="Their version"><b>Their version</b><pre>{theirs || '(empty)'}</pre></section>
        <section aria-label="Your version"><b>Your version</b><pre>{mine || '(empty)'}</pre></section>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={close}>Keep theirs</button>
        <button type="button" className="btn primary" onClick={() => { update(id, { [field]: mine }, { [field]: theirs }); close(); }}>Use mine</button>
      </div>
    </Dialog>
  );
}
