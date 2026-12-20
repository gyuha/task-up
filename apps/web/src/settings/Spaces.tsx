import { CircleDashed, ListPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useMe, useSend, useSpaces, useUsers, type Space, type SpaceRole, type Tag } from '../api';
import { Avatar } from '../ui';
import { FieldEditor } from '../FieldEditor';
import { trf, useI18n } from '../i18n';
import { StatusEditor } from '../StatusEditor';

type Editing = { kind: 'fields' | 'statuses'; spaceId: number } | null;

export function Spaces() {
  const spaces = useSpaces().data;
  const { t } = useI18n();
  const [editing, setEditing] = useState<Editing>(null);
  if (!spaces) return null;
  return (
    <>
      <h2>{t('spaces')}</h2>
      <p className="muted">{t('spacesSettingsDesc')}</p>
      {spaces.length === 0 && <p className="muted">{t('noSpaces')}</p>}
      {spaces.map((space) => (
        <section key={space.id} className="settings-card" aria-label={space.name}>
          <h3><span className="space-badge" style={{ background: space.color }}>{space.name[0].toUpperCase()}</span> {space.name}</h3>
          <div className="settings-row">
            <span className="grow">{t('statuses')} <span className="count">{space.statuses.length}</span></span>
            {space.myRole === 'admin' && <button className="btn" aria-label={trf('editStatusesOf', space.name)} onClick={() => setEditing({ kind: 'statuses', spaceId: space.id })}><CircleDashed size={14} /> {t('editStatuses')}</button>}
          </div>
          <div className="settings-row">
            <span className="grow">{t('customFields')} <span className="count">{space.fields.length}</span></span>
            {space.myRole === 'admin' && <button className="btn" aria-label={trf('editFieldsOf', space.name)} onClick={() => setEditing({ kind: 'fields', spaceId: space.id })}><ListPlus size={14} /> {t('editFields')}</button>}
          </div>
          <Members space={space} />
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
  const { t } = useI18n();
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    send.mutate(['POST', `spaces/${space.id}/tags`, { name: name.trim(), color: '#3e63dd' }], { onSuccess: () => setName('') });
  };
  return (
    <div className="settings-tags">
      <div>{t('tags')} <span className="count">{space.tags.length}</span></div>
      {space.tags.map((tag) => <TagLine key={`${tag.id}:${tag.name}:${tag.color}`} tag={tag} readOnly={space.myRole !== 'admin'} />)}
      {space.myRole === 'admin' && <div className="settings-row">
        <input
          className="input grow" aria-label={trf('newTagIn', space.name)} placeholder={t('newTag')} maxLength={50} value={name}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }}
        />
        <button className="btn" onClick={add} disabled={!name.trim()} aria-label={trf('addTagTo', space.name)}>{t('add')}</button>
      </div>}
    </div>
  );
}

const ROLES: SpaceRole[] = ['admin', 'editor', 'viewer'];

/** Space 멤버와 역할. 관리자만 바꾼다. */
function Members({ space }: { space: Space }) {
  const send = useSend();
  const { t } = useI18n();
  const users = useUsers().data ?? [];
  const meId = useMe().data?.id;
  const admin = space.myRole === 'admin';
  const [adding, setAdding] = useState('');
  const [role, setRole] = useState<SpaceRole>('editor');
  const put = (userId: number, next: SpaceRole) => send.mutate(['PUT', `spaces/${space.id}/members/${userId}`, { role: next }]);
  const candidates = users.filter((u) => !space.members.some((m) => m.userId === u.id));
  return (
    <div className="settings-tags">
      <div>{t('spaceMembers')} <span className="count">{space.members.length}</span></div>
      {space.members.map((m) => {
        const user = users.find((u) => u.id === m.userId);
        if (!user) return null;
        // 본인이 관리자면 역할 변경·제거를 막아 관리자가 없어지는 일을 방지한다.
        const locked = m.userId === meId && m.role === 'admin';
        const lockTitle = locked ? t('ownAdminLocked') : undefined;
        return (
          <div key={m.userId} className="settings-row member-row">
            <span className="person"><Avatar user={user} size={24} /> <span className="ellipsis">{user.name}</span></span>
            {admin ? (
              <>
                <select className="input" aria-label={trf('roleOf', user.name)} disabled={locked} title={lockTitle} value={m.role} onChange={(e) => put(m.userId, e.target.value as SpaceRole)}>
                  {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}
                </select>
                <button className="btn icon" aria-label={trf('removeMember', user.name)} disabled={locked} title={lockTitle} onClick={() => send.mutate(['DELETE', `spaces/${space.id}/members/${m.userId}`])}><Trash2 size={14} /></button>
              </>
            ) : <span className="muted">{t(`role_${m.role}`)}</span>}
          </div>
        );
      })}
      {admin && candidates.length > 0 && (
        <div className="settings-row">
          <select className="input grow" aria-label={trf('addMemberTo', space.name)} value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">{t('selectUser')}</option>
            {candidates.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
          <select className="input" aria-label={t('role')} value={role} onChange={(e) => setRole(e.target.value as SpaceRole)}>
            {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}`)}</option>)}
          </select>
          <button className="btn" disabled={!adding} onClick={() => { put(Number(adding), role); setAdding(''); }}>{t('add')}</button>
        </div>
      )}
    </div>
  );
}

function TagLine({ tag, readOnly }: { tag: Tag; readOnly: boolean }) {
  const send = useSend();
  const patch = (body: object) => send.mutate(['PATCH', `tags/${tag.id}`, body]);
  const remove = () => {
    if (confirm(trf('confirmDeleteTag', tag.name))) send.mutate(['DELETE', `tags/${tag.id}`]);
  };
  return (
    <div className="settings-row">
      <input type="color" disabled={readOnly} aria-label={trf('colorOfTag', tag.name)} defaultValue={tag.color} onBlur={(e) => { if (e.target.value !== tag.color) patch({ color: e.target.value }); }} />
      <input
        className="input grow" disabled={readOnly} aria-label={trf('nameOfTag', tag.name)} maxLength={50} defaultValue={tag.name}
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== tag.name) patch({ name: v }); else e.target.value = tag.name; }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      {!readOnly && <button className="btn icon" aria-label={trf('deleteTagName', tag.name)} onClick={remove}><Trash2 size={14} /></button>}
    </div>
  );
}
