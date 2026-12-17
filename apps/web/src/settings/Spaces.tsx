import { CircleDashed, ListPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSend, useSpaces, type Space, type Tag } from '../api';
import { FieldEditor } from '../FieldEditor';
import { StatusEditor } from '../StatusEditor';

type Editing = { kind: 'fields' | 'statuses'; spaceId: number } | null;

export function Spaces() {
  const spaces = useSpaces().data;
  const [editing, setEditing] = useState<Editing>(null);
  if (!spaces) return null;
  return (
    <>
      <h2>Spaces</h2>
      <p className="muted">Manage the statuses, custom fields and tags of each Space.</p>
      {spaces.length === 0 && <p className="muted">No Spaces yet.</p>}
      {spaces.map((space) => (
        <section key={space.id} className="settings-card" aria-label={space.name}>
          <h3><span className="space-badge" style={{ background: space.color }}>{space.name[0].toUpperCase()}</span> {space.name}</h3>
          <div className="settings-row">
            <span className="grow">Statuses <span className="count">{space.statuses.length}</span></span>
            <button className="btn" aria-label={`Edit statuses of ${space.name}`} onClick={() => setEditing({ kind: 'statuses', spaceId: space.id })}><CircleDashed size={14} /> Edit statuses</button>
          </div>
          <div className="settings-row">
            <span className="grow">Custom fields <span className="count">{space.fields.length}</span></span>
            <button className="btn" aria-label={`Edit fields of ${space.name}`} onClick={() => setEditing({ kind: 'fields', spaceId: space.id })}><ListPlus size={14} /> Edit fields</button>
          </div>
          <Tags space={space} />
        </section>
      ))}
      {editing?.kind === 'statuses' && <StatusEditor spaceId={editing.spaceId} close={() => setEditing(null)} />}
      {editing?.kind === 'fields' && <FieldEditor spaceId={editing.spaceId} close={() => setEditing(null)} />}
    </>
  );
}

function Tags({ space }: { space: Space }) {
  const send = useSend();
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    send.mutate(['POST', `spaces/${space.id}/tags`, { name: name.trim(), color: '#3e63dd' }], { onSuccess: () => setName('') });
  };
  return (
    <div className="settings-tags">
      <div>Tags <span className="count">{space.tags.length}</span></div>
      {space.tags.map((tag) => <TagLine key={`${tag.id}:${tag.name}:${tag.color}`} tag={tag} />)}
      <div className="settings-row">
        <input
          className="input grow" aria-label={`New tag in ${space.name}`} placeholder="New tag" maxLength={50} value={name}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }}
        />
        <button className="btn" onClick={add} disabled={!name.trim()} aria-label={`Add tag to ${space.name}`}>Add</button>
      </div>
    </div>
  );
}

function TagLine({ tag }: { tag: Tag }) {
  const send = useSend();
  const patch = (body: object) => send.mutate(['PATCH', `tags/${tag.id}`, body]);
  const remove = () => {
    if (confirm(`Delete the tag “${tag.name}”? It will be removed from every task.`)) send.mutate(['DELETE', `tags/${tag.id}`]);
  };
  return (
    <div className="settings-row">
      <input type="color" aria-label={`Color of ${tag.name}`} defaultValue={tag.color} onBlur={(e) => { if (e.target.value !== tag.color) patch({ color: e.target.value }); }} />
      <input
        className="input grow" aria-label={`Name of tag ${tag.name}`} maxLength={50} defaultValue={tag.name}
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== tag.name) patch({ name: v }); else e.target.value = tag.name; }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      <button className="btn icon" aria-label={`Delete tag ${tag.name}`} onClick={remove}><Trash2 size={14} /></button>
    </div>
  );
}
