import { Layers, LogOut, Settings, SlidersHorizontal, Users } from 'lucide-react';
import { NavLink, Navigate, useParams } from 'react-router-dom';
import { useAdminUsers, useSend, type Account } from '../api';
import { General } from './General';
import { People } from './People';
import { Preferences } from './Preferences';
import { Spaces } from './Spaces';

/** 사이드바 자리에 나오는 설정 메뉴 */
export function SettingsNav({ me }: { me: Account }) {
  const send = useSend();
  const admin = me.role === 'admin';
  const waiting = (useAdminUsers(admin).data ?? []).filter((u) => u.status === 'pending').length;
  const logout = () => send.mutate(['POST', 'auth/logout'], { onSuccess: () => location.assign('/') });
  const link = (to: string, icon: React.ReactNode, label: string, badge = 0) => (
    <NavLink to={`/settings/${to}`} className={({ isActive }) => `settings-link${isActive ? ' on' : ''}`}>
      {icon}<span className="grow">{label}</span>{badge > 0 && <span className="badge" aria-label={`${badge} waiting`}>{badge}</span>}
    </NavLink>
  );
  return (
    <nav className="sidebar settings-nav" aria-label="Settings">
        <h1>All settings</h1>
        <div className="sidebar-section">Admin</div>
        {link('general', <Settings size={15} />, 'General')}
        {link('people', <Users size={15} />, 'People', waiting)}
        {link('spaces', <Layers size={15} />, 'Spaces')}
        <div className="sidebar-section">My Settings</div>
        {link('preferences', <SlidersHorizontal size={15} />, 'Preferences')}
        <button className="settings-link" onClick={logout}><LogOut size={15} /> Log out</button>
    </nav>
  );
}

export function SettingsPage({ me }: { me: Account }) {
  const { page } = useParams();
  const content = { general: <General me={me} />, people: <People me={me} />, spaces: <Spaces />, preferences: <Preferences me={me} /> }[page ?? ''];
  if (!content) return <Navigate to="/settings/general" replace />;
  return <div className="settings-body">{content}</div>;
}
