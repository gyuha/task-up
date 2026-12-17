import type { Conflict } from './api';
import { useList } from './context';
import { plainText } from './editor/richText';
import { Dialog } from './ui';

export function ConflictDialog({ conflict: { id, field, mine, theirs }, close }: { conflict: Conflict; close: () => void }) {
  const { update } = useList();
  const show = (text: string) => (field === 'description' ? plainText(text) : text) || '(empty)';
  return (
    <Dialog title={`Someone else changed this ${field}`} close={close}>
      <p className="muted">It changed while you were editing. Choose which version to keep.</p>
      <div className="conflict">
        <section aria-label="Their version"><b>Their version</b><pre>{show(theirs)}</pre></section>
        <section aria-label="Your version"><b>Your version</b><pre>{show(mine)}</pre></section>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={close}>Keep theirs</button>
        <button type="button" className="btn primary" onClick={() => { update(id, { [field]: mine }, { [field]: theirs }); close(); }}>Use mine</button>
      </div>
    </Dialog>
  );
}
