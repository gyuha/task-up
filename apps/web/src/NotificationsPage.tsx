import { Archive, ArchiveRestore, ChevronDown, Mail, MailOpen } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { taskRef, useNotifications, useSend, useSpaces, useUsers, type Notification, type NotificationState } from './api';
import { dateTime } from './dates';
import { plainText } from './editor/richText';
import { Menu, MenuItem } from './fields';
import { trx, useI18n } from './i18n';
import { Avatar, Popover } from './ui';

const STATES: NotificationState[] = ['unread', 'read', 'archived'];

/** 모든 Space의 알림을 한 곳에서 본다. 고른 상태와 Space는 주소에 남겨, 태스크를 보고 돌아와도 그대로다. */
export function NotificationsPage() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const spaces = useSpaces();
  const state = STATES.find((s) => s === params.get('state')) ?? 'unread';
  const space = spaces.data?.find((s) => String(s.id) === params.get('space'));
  const notifications = useNotifications(state, space?.id);
  const send = useSend();
  const newest = notifications.data?.[0]?.id;
  const setAll = (patch: { read?: boolean; archived?: boolean }) => send.mutate(['PATCH', 'notifications', { state, spaceId: space?.id, upTo: newest, ...patch }]);
  const choose = (key: string, value: string | null) =>
    setParams((p) => { value === null ? p.delete(key) : p.set(key, value); return p; }, { replace: true });

  return (
    <div className="settings-body notifications">
      <h2>{t('notifications')}</h2>
      <div className="notifications-tools">
        <span className="segmented" role="group" aria-label={t('notificationState')}>
          {STATES.map((s) => <button key={s} type="button" aria-pressed={s === state} onClick={() => choose('state', s)}>{t(`notifications_${s}`)}</button>)}
        </span>
        <Popover label={t('filterBySpace')} className="text-tool" width={220} button={<>{space?.name ?? t('everySpace')} <ChevronDown size={13} /></>}>
          {(close) => (
            <Menu>
              <MenuItem selected={!space} onClick={() => { close(); choose('space', null); }}>{t('everySpace')}</MenuItem>
              {spaces.data?.map((s) => <MenuItem key={s.id} selected={s === space} onClick={() => { close(); choose('space', String(s.id)); }}>{s.name}</MenuItem>)}
            </Menu>
          )}
        </Popover>
        <span className="grow" />
        {state === 'unread' && <button type="button" className="btn" disabled={newest === undefined || send.isPending} onClick={() => setAll({ read: true })}><MailOpen size={14} /> {t('markAllRead')}</button>}
        {state !== 'archived' && <button type="button" className="btn" disabled={newest === undefined || send.isPending} onClick={() => setAll({ archived: true })}><Archive size={14} /> {t('archiveAll')}</button>}
      </div>
      {notifications.data?.length === 0 && <p className="page-message">{t(`notifications_none_${state}`)}</p>}
      <ul>{notifications.data?.map((n) => <Row key={n.id} notification={n} />)}</ul>
    </div>
  );
}

function Row({ notification: n }: { notification: Notification }) {
  const { t } = useI18n();
  const send = useSend();
  const users = useUsers();
  const space = useSpaces().data?.find((s) => s.id === n.spaceId);
  const actor = users.data?.find((u) => u.id === n.actorId) ?? { id: n.actorId, email: '', name: t('tm_newMember'), color: '#838383' };
  const set = (patch: { read?: boolean; archived?: boolean }) => send.mutate(['PATCH', `notifications/${n.id}`, patch]);
  const status = (name: string | null) => (
    <span className="activity-status"><i style={{ background: space?.statuses.find((s) => s.name === name)?.color }} />{name}</span>
  );
  const readLabel = t(n.read ? 'markUnread' : 'markRead');
  const archiveLabel = t(n.archived ? 'restore' : 'archive');
  return (
    <li className={`notification${n.read ? '' : ' unread'}`}>
      <Link to={`/l/${n.listCode}/list?task=${taskRef(n.task)}`} onClick={() => { if (!n.read) set({ read: true }); }}>
        <Avatar user={actor} size={28} />
        <span className="grow">
          <span className="notification-task ellipsis">{n.task.title}</span>
          <span><b>{actor.name}</b> {n.comment === null ? trx('tm_a_status', { from: status(n.from), to: status(n.to) }) : t('leftComment')}</span>
          {n.comment !== null && <span className="notification-comment ellipsis">{plainText(n.comment)}</span>}
          <span className="muted">{space?.name} · {dateTime(new Date(n.createdAt))}</span>
        </span>
      </Link>
      <button type="button" className="btn icon" aria-label={readLabel} title={readLabel} onClick={() => set({ read: !n.read })}>{n.read ? <Mail size={15} /> : <MailOpen size={15} />}</button>
      <button type="button" className="btn icon" aria-label={archiveLabel} title={archiveLabel} onClick={() => set({ archived: !n.archived })}>{n.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
    </li>
  );
}
