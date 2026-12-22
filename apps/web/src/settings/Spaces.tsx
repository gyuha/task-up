import { CircleDashed, ListPlus, Settings, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ApiError, useMe, useSend, useSpaces, useUsers, type Space, type SpaceRole, type Tag } from '../api';
import { Avatar, Dialog, Popover, SPACE_ICONS, SpaceBadge } from '../ui';
import { FieldEditor } from '../FieldEditor';
import { trf, trv, useI18n } from '../i18n';
import { PREFIX_PATTERN, PrefixField, suggestPrefix, usePrefixTaken } from '../PrefixField';
import { StatusEditor } from '../StatusEditor';

/** Space 목록. 각 Space의 설정은 팝업으로 연다(사이드바의 Space 메뉴와 같은 팝업). */
export function Spaces() {
  const spaces = useSpaces().data;
  const send = useSend();
  const { t } = useI18n();
  const [opened, setOpened] = useState<number | null>(null);
  if (!spaces) return null;
  const remove = (space: Space) => {
    if (confirm(trf('confirmDeleteAll', space.name))) send.mutate(['DELETE', `spaces/${space.id}`]);
  };
  return (
    <>
      <h2>{t('spaces')}</h2>
      <p className="muted">{t('spacesSettingsDesc')}</p>
      {spaces.length === 0 && <p className="muted">{t('noSpaces')}</p>}
      {spaces.map((space) => (
        <section key={space.id} className="settings-card space-row" aria-label={space.name}>
          <SpaceBadge space={space} />
          <b className="ellipsis">{space.name}</b>
          {space.prefix && <span className="prefix-badge">{space.prefix}</span>}
          <span className="grow" />
          <button className="btn" aria-label={trf('settingsOf', space.name)} onClick={() => setOpened(space.id)}><Settings size={14} /> {t('settings')}</button>
          {space.myRole === 'admin' && <button className="btn" aria-label={trf('deleteName', space.name)} onClick={() => remove(space)}><Trash2 size={14} /> {t('delete')}</button>}
        </section>
      ))}
      {opened !== null && <SpaceSettingsDialog spaceId={opened} close={() => setOpened(null)} />}
    </>
  );
}

const SETTING_TABS = { general: 'general', workflow: 'spaceTabWorkflow', members: 'spaceMembers', tags: 'tags' } as const;
type SettingTab = keyof typeof SETTING_TABS;

/** Space 하나의 설정 팝업: 이름·색·아이콘, ID 접두어, 상태, 필드, 멤버, 태그. 관리자가 아니면 읽기만 한다. */
export function SpaceSettingsDialog({ spaceId, close }: { spaceId: number; close: () => void }) {
  const space = useSpaces().data?.find((s) => s.id === spaceId);
  const { t } = useI18n();
  const [editing, setEditing] = useState<'fields' | 'statuses' | null>(null);
  const [tab, setTab] = useState<SettingTab>('general');
  if (!space) return null;
  return (
    <Dialog title={trf('settingsOf', space.name)} close={close}>
      <div className="space-tabs" role="tablist">
        {(Object.keys(SETTING_TABS) as SettingTab[]).map((key) => (
          <button key={key} type="button" role="tab" id={`space-tab-${key}`} aria-selected={key === tab} aria-controls="space-tabpanel" onClick={() => setTab(key)}>{t(SETTING_TABS[key])}</button>
        ))}
      </div>
      <div className="space-settings" role="tabpanel" id="space-tabpanel" aria-labelledby={`space-tab-${tab}`}>
        {tab === 'general' && (
          <>
            <SpaceHeader space={space} />
            <PrefixRow space={space} />
          </>
        )}
        {tab === 'workflow' && (
          <>
            <div className="settings-row">
              <span className="grow">{t('statuses')} <span className="count">{space.statuses.length}</span></span>
              {space.myRole === 'admin' && <button className="btn" aria-label={trf('editStatusesOf', space.name)} onClick={() => setEditing('statuses')}><CircleDashed size={14} /> {t('editStatuses')}</button>}
            </div>
            <div className="settings-row">
              <span className="grow">{t('customFields')} <span className="count">{space.fields.length}</span></span>
              {space.myRole === 'admin' && <button className="btn" aria-label={trf('editFieldsOf', space.name)} onClick={() => setEditing('fields')}><ListPlus size={14} /> {t('editFields')}</button>}
            </div>
          </>
        )}
        {tab === 'members' && <Members space={space} />}
        {tab === 'tags' && <Tags space={space} />}
      </div>
      <div className="dialog-actions"><button type="button" className="btn" onClick={close}>{t('tm_close')}</button></div>
      {editing === 'statuses' && <StatusEditor spaceId={space.id} close={() => setEditing(null)} />}
      {editing === 'fields' && <FieldEditor spaceId={space.id} close={() => setEditing(null)} />}
    </Dialog>
  );
}

/** 태스크 ID 접두어. 만들 때 정한 값은 바꿀 수 없다. 접두어가 생기기 전의 Space는 관리자가 한 번만 정할 수 있다. */
function PrefixRow({ space }: { space: Space }) {
  const send = useSend();
  const { t } = useI18n();
  const [prefix, setPrefix] = useState(suggestPrefix(space.name));
  const [error, setError] = useState('');
  const taken = usePrefixTaken(prefix);
  if (space.prefix) {
    return (
      <div className="settings-row">
        <span className="grow">{t('prefix')} <span className="muted">{t('prefixLocked')}</span></span>
        <span className="prefix-badge" aria-label={t('prefix')}>{space.prefix}</span>
      </div>
    );
  }
  if (space.myRole !== 'admin') return null;
  const save = () => {
    if (!PREFIX_PATTERN.test(prefix) || !confirm(trv('prefixConfirm', { prefix }))) return;
    setError('');
    send.mutate(['POST', `spaces/${space.id}/prefix`, { prefix }], { onError: (e) => setError(e instanceof ApiError && e.status === 409 ? t('prefixTaken') : e.message) });
  };
  return (
    <div className="settings-tags">
      <div>{t('prefix')} <span className="muted">{t('prefixNotSet')}</span></div>
      <div className="settings-row">
        <PrefixField value={prefix} onChange={setPrefix} />
        <button className="btn" disabled={!PREFIX_PATTERN.test(prefix) || taken || send.isPending} aria-label={trf('setPrefixOf', space.name)} onClick={save}>{t('setPrefix')}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

/** Space의 이름, 배경색, 아이콘. 관리자만 바꾼다. */
function SpaceHeader({ space }: { space: Space }) {
  const send = useSend();
  const { t } = useI18n();
  if (space.myRole !== 'admin') return <h3><SpaceBadge space={space} /> {space.name}</h3>;
  const patch = (body: object) => send.mutate(['PATCH', `spaces/${space.id}`, body]);
  return (
    <div className="settings-row space-head">
      <Popover label={trf('iconOfSpace', space.name)} className="plain" width={196} button={<SpaceBadge space={space} />}>
        {(close) => (
          <div className="icon-grid" role="group" aria-label={t('spaceIcon')}>
            <button type="button" className={`tool${space.icon ? '' : ' on'}`} aria-label={t('noIcon')} title={t('noIcon')} onClick={() => { patch({ icon: '' }); close(); }}>{space.name[0].toUpperCase()}</button>
            {Object.entries(SPACE_ICONS).map(([key, Icon]) => (
              <button type="button" key={key} className={`tool${space.icon === key ? ' on' : ''}`} aria-label={key} title={key} aria-pressed={space.icon === key} onClick={() => { patch({ icon: key }); close(); }}>
                <Icon size={16} />
              </button>
            ))}
          </div>
        )}
      </Popover>
      <input type="color" aria-label={trf('colorOfSpace', space.name)} defaultValue={space.color} onBlur={(e) => { if (e.target.value !== space.color) patch({ color: e.target.value }); }} />
      <input
        className="input grow space-name" aria-label={trf('nameOfSpace', space.name)} maxLength={100} defaultValue={space.name}
        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== space.name) patch({ name: v }); else e.target.value = space.name; }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
    </div>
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
