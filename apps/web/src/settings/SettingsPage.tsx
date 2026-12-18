import { KeyRound, Layers, LogOut, Settings, SlidersHorizontal, Users } from 'lucide-react';
import { NavLink, Navigate, useParams } from 'react-router-dom';
import { useAdminUsers, useSend, type Account } from '../api';
import { useI18n } from '../i18n';
import { ApiKeys } from './ApiKeys';
import { General } from './General';
import { People } from './People';
import { Preferences } from './Preferences';
import { Spaces } from './Spaces';

/** 사이드바 자리에 나오는 설정 메뉴 */
export function SettingsNav({ me }: { me: Account }) {
  const send = useSend();
  const { t } = useI18n();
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
        <h1>{t('allSettings')}</h1>
        <div className="sidebar-section">{t('admin')}</div>
        {link('general', <Settings size={15} />, t('general'))}
        {link('people', <Users size={15} />, t('people'), waiting)}
        {link('spaces', <Layers size={15} />, t('spaces'))}
        <div className="sidebar-section">{t('mySettings')}</div>
        {link('preferences', <SlidersHorizontal size={15} />, t('preferences'))}
        {link('api-keys', <KeyRound size={15} />, t('apiKeys'))}
        <button className="settings-link" onClick={logout}><LogOut size={15} /> {t('logout')}</button>
    </nav>
  );
}

export function SettingsPage({ me }: { me: Account }) {
  const { page } = useParams();
  const content = {
    general: <General me={me} />,
    people: <People me={me} />,
    spaces: <Spaces />,
    preferences: <Preferences me={me} />,
    'api-keys': <ApiKeys />,
  }[page ?? ''];
  if (!content) return <Navigate to="/settings/general" replace />;
  return <div className="settings-body">{content}</div>;
}
