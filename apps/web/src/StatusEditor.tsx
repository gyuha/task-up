import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSend, useSpaces, type Status } from './api';
import { Dialog } from './ui';

const TYPES = { open: 'Not started', active: 'Active', done: 'Done', closed: 'Closed' };

export function StatusEditor({ spaceId, close }: { spaceId: number; close: () => void }) {
  const space = useSpaces().data?.find((s) => s.id === spaceId);
  const send = useSend();
  const [deleting, setDeleting] = useState<Status | null>(null);
  if (!space) return null;
  const { statuses } = space;
  const patch = (s: Status, body: object) => send.mutate(['PATCH', `statuses/${s.id}`, body]);
  return (
    <Dialog title={`Statuses in ${space.name}`} close={close}>
      {Object.entries(TYPES).map(([type, label]) => {
        const group = statuses.filter((s) => s.type === type);
        return (
          <section key={type} aria-label={label}>
            <h3 className="status-type">{label}</h3>
            {group.map((s, i) => {
              const at = statuses.indexOf(s);
              return (
                <div key={s.id} className="status-line">
                  {/* 색 선택창을 끌 때마다 저장하지 않도록 닫힐 때(blur) 보낸다. */}
                  <input key={s.color} type="color" aria-label={`Color of ${s.name}`} defaultValue={s.color} onBlur={(e) => { if (e.target.value !== s.color) patch(s, { color: e.target.value }); }} />
                  <input
                    key={s.name} className="input grow" aria-label={`Name of ${s.name}`} maxLength={100} defaultValue={s.name}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
                    onBlur={(e) => {
                      const name = e.target.value.trim();
                      if (!name) e.target.value = s.name;
                      else if (name !== s.name) send.mutate(['PATCH', `statuses/${s.id}`, { name }], { onError: () => { e.target.value = s.name; } });
                    }}
                  />
                  <button className="tool" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => patch(s, { position: at - 1 })}><ArrowUp size={14} /></button>
                  <button className="tool" aria-label={`Move ${s.name} down`} disabled={i === group.length - 1} onClick={() => patch(s, { position: at + 1 })}><ArrowDown size={14} /></button>
                  <button className="tool" aria-label={`Delete ${s.name}`} disabled={type === 'open' || type === 'closed'} onClick={() => setDeleting(s)}><Trash2 size={14} /></button>
                </div>
              );
            })}
            {(type === 'active' || type === 'done') && <NewStatus label={label} add={(name) => send.mutateAsync(['POST', `spaces/${spaceId}/statuses`, { name, color: '#5a43d6', type }])} />}
          </section>
        );
      })}
      <div className="dialog-actions"><button className="btn primary" onClick={close}>Done</button></div>
      {deleting && <DeleteStatus status={deleting} others={statuses.filter((s) => s.id !== deleting.id)} close={() => setDeleting(null)} />}
    </Dialog>
  );
}

function NewStatus({ label, add }: { label: string; add: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState('');
  return (
    <form className="add-line" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void add(name.trim()).then(() => setName(''), () => {}); }}>
      <Plus size={15} /><input aria-label={`Add ${label} status`} placeholder="Add status" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
    </form>
  );
}

function DeleteStatus({ status, others, close }: { status: Status; others: Status[]; close: () => void }) {
  const send = useSend();
  const [moveTo, setMoveTo] = useState(others.find((s) => s.type === status.type)?.id ?? others[0].id);
  return (
    <Dialog title={`Delete “${status.name}”`} close={close}>
      <label className="muted">Move its tasks to{' '}
        <select aria-label="Move tasks to" value={moveTo} onChange={(e) => setMoveTo(Number(e.target.value))}>
          {others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <div className="dialog-actions">
        <button className="btn" onClick={close}>Cancel</button>
        <button className="btn primary" onClick={() => send.mutate(['DELETE', `statuses/${status.id}?moveTo=${moveTo}`], { onSuccess: close })}>Delete status</button>
      </div>
    </Dialog>
  );
}
