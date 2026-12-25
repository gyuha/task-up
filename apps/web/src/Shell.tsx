import { Bell, Ellipsis, FileText, LayoutGrid, ListChecks, LogOut, Pencil, Plus, Search, Settings, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useNotifications, useSend, useSpaces, useWorkspace, type Space, type TaskList, type Account } from './api';
import { Menu, MenuItem } from './fields';
import { trf, useI18n } from './i18n';
import { listDropTarget } from './taskDrag';
import { useConnection, useLive } from './live';
import { SettingsNav } from './settings/SettingsPage';
import { NewSpaceDialog } from './NewSpaceDialog';
import { SpaceSettingsDialog } from './settings/Spaces';
import { Avatar, NameDialog, Popover, SpaceBadge } from './ui';

type Naming = { title: string; initial?: string; submit: (name: string) => void };

export function Shell({ me }: { me: Account }) {
  useConnection();
  const { online } = useLive();
  const { t } = useI18n();
  const spaces = useSpaces();
  const workspace = useWorkspace();
  const send = useSend();
  const navigate = useNavigate();
  const { view = 'list', listId, spaceId } = useParams();
  const inSettings = useMatch('/settings/:page') !== null;
  const inDocs = useMatch('/docs/*') !== null;
  const inNotifications = useMatch('/notifications') !== null;
  const unread = useNotifications('unread').data?.length ?? 0;
  const [naming, setNaming] = useState<Naming | null>(null);

  const [creatingSpace, setCreatingSpace] = useState(false);
  const [settingsOf, setSettingsOf] = useState<number | null>(null);
  const newSpace = () => setCreatingSpace(true);
  const newList = (space: Space) => setNaming({
    title: t('newList'),
    submit: (name) => send.mutate(['POST', `spaces/${space.id}/lists`, { name }], {
      onSuccess: (list: TaskList) => navigate(`/l/${list.code}/list`),
    }),
  });
  const rename = (path: string, initial: string) =>
    setNaming({ title: t('renameList'), initial, submit: (name) => send.mutate(['PATCH', path, { name }]) });
  // 열려 있던 리스트가 지워지면 ListPage가 홈으로 보낸다.
  const remove = (path: string, name: string) => {
    if (confirm(trf('confirmDeleteAll', name))) send.mutate(['DELETE', path]);
  };
  const logout = () => send.mutate(['POST', 'auth/logout'], { onSuccess: () => location.assign('/') });

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="workspace"><span className="logo">✓</span> {workspace.data?.name ?? 'Task Up'}</Link>
        {listId && <SearchBox />}
        {!online && <span className="offline" role="status">Offline. Reconnecting…</span>}
        <div className="topbar-end">
          <Link to="/notifications" className={`topbar-bell${inNotifications ? ' on' : ''}`} title={t('notifications')} aria-label={unread > 0 ? `${t('notifications')}, ${trf('nUnread', String(unread))}` : t('notifications')}>
            <Bell size={18} />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <Popover label="Account" button={<Avatar user={me} size={24} />} width={220}>
            {() => (
              <Menu>
                <div className="account"><b>{me.name}</b><span className="muted">{me.email}</span></div>
                <MenuItem onClick={logout}><LogOut size={15} /> Log out</MenuItem>
              </Menu>
            )}
          </Popover>
        </div>
      </header>
      <nav className="rail" aria-label="Main"><Link to="/" className={`rail-item${inSettings || inDocs || inNotifications ? '' : ' on'}`}><span><LayoutGrid size={18} /></span>{t('space')}</Link>
        <Link to="/docs" className={`rail-item${inDocs ? ' on' : ''}`}><span><FileText size={18} /></span>{t('docs')}</Link>
        <Link to="/settings/general" className={`rail-item rail-settings${inSettings ? ' on' : ''}`}><span><Settings size={18} /></span>{t('settings')}</Link>
      </nav>
      <div className="frame">
        {inDocs || inNotifications ? null : inSettings ? <SettingsNav me={me} /> : <aside className="sidebar">
          <div className="sidebar-head">
            {t('space')}
            <button className="btn icon" aria-label={t('newSpace')} title={t('newSpace')} onClick={newSpace}><Plus size={16} /></button>
          </div>
          <div className="sidebar-section">{t('spaces')}</div>
          {spaces.data?.map((space) => (
            <div key={space.id}>
              <div className={`side-row${spaceId === String(space.id) ? ' on' : ''}`}>
                <NavLink to={`/s/${space.id}/${view}`} className="side-space" aria-label={space.name}>
                  <SpaceBadge space={space} />
                  <span className="ellipsis grow">{space.name}</span>
                </NavLink>
                {space.myRole === 'admin' && (
                  <>
                    <button type="button" className="side-action on-hover" aria-label={trf('settingsOf', space.name)} title={trf('settingsOf', space.name)} onClick={() => setSettingsOf(space.id)}><Settings size={15} /></button>
                    <button className="side-action" aria-label={`New List in ${space.name}`} title="New List" onClick={() => newList(space)}><Plus size={16} /></button>
                  </>
                )}
              </div>
              <div className="side-lists">
                {space.lists.map((list) => (
                  <div key={list.id} className="side-list" {...(space.myRole !== 'viewer' && listDropTarget(space.id, list.id, (id) => send.mutate(['PATCH', `tasks/${id}/list`, { listId: list.id }])))}>
                    <NavLink to={`/l/${list.code}/${view}`} className={listId === list.code || listId === String(list.id) ? 'on' : ''}>
                      <ListChecks size={15} /><span className="ellipsis grow">{list.name}</span>
                      <span className="count">{list.taskCount}</span>
                    </NavLink>
                    {space.myRole === 'admin' && (
                      <RowMenu
                        label={`List menu: ${list.name}`}
                        rename={() => rename(`lists/${list.id}`, list.name)}
                        remove={() => remove(`lists/${list.id}`, list.name)}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          <button className="side-row muted" onClick={newSpace}><Plus size={16} /> {t('newSpace')}</button>
        </aside>}
        <main className="main"><Outlet /></main>
      </div>
      {naming && <NameDialog {...naming} close={() => setNaming(null)} />}
      {creatingSpace && <NewSpaceDialog close={() => setCreatingSpace(false)} />}
      {settingsOf !== null && <SpaceSettingsDialog spaceId={settingsOf} close={() => setSettingsOf(null)} />}
    </div>
  );
}

function RowMenu({ label, rename, remove }: { label: string; rename: () => void; remove: () => void }) {
  const { t } = useI18n();
  return (
    <Popover label={label} className="side-action on-hover" button={<Ellipsis size={16} />} width={180}>
      {(close) => (
        <Menu>
          <MenuItem onClick={() => { close(); rename(); }}><Pencil size={14} /> {t('rename')}</MenuItem>
          <MenuItem onClick={() => { close(); remove(); }}><Trash2 size={14} /> {t('delete')}</MenuItem>
        </Menu>
      )}
    </Popover>
  );
}

function SearchBox() {
  const [params, setParams] = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  // 한글 조합 중에 주소 갱신이 늦게 돌아와 입력값을 덮어쓰지 않도록, 입력값은 따로 들고 있다가 주소로 내보낸다.
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const sent = useRef(q);
  useEffect(() => {
    if (q !== sent.current) { sent.current = q; setText(q); }
  }, [q]);
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  return (
    <label className="search">
      <Search size={15} />
      <input
        ref={input} type="search" aria-label="Search tasks" placeholder="Search  ⌘K" value={text}
        onChange={(e) => {
          const value = e.target.value;
          setText(value);
          sent.current = value;
          setParams((p) => { value ? p.set('q', value) : p.delete('q'); return p; }, { replace: true });
        }}
      />
    </label>
  );
}
