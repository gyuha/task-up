import { Check, Search, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useAdminUsers, useSend, type Account } from '../api';
import { matchesText } from '../hangul';
import { currentLocale, trf, useI18n } from '../i18n';
import { Avatar } from '../ui';

const when = (iso: string | null, never: string) => (iso ? new Date(iso).toLocaleString(currentLocale()) : never);

export function People({ me }: { me: Account }) {
  const admin = me.role === 'admin';
  const users = useAdminUsers(admin).data;
  const send = useSend();
  const { t } = useI18n();
  const [q, setQ] = useState('');
  if (!admin) return <><h2>{t('people_title')}</h2><p className="muted">{t('onlyAdminsPeople')}</p></>;
  if (!users) return null;
  const shown = users.filter((u) => !q.trim() || matchesText(`${u.name} ${u.email}`, q));
  const waiting = shown.filter((u) => u.status === 'pending');
  const members = shown.filter((u) => u.status !== 'pending');
  const patch = (u: Account, body: object) => send.mutate(['PATCH', `admin/users/${u.id}`, body]);
  const reject = (u: Account) => {
    if (confirm(trf('confirmReject', u.name))) send.mutate(['DELETE', `admin/users/${u.id}`]);
  };
  const removeUser = (u: Account) => {
    if (confirm(trf('confirmDeleteUser', u.name))) send.mutate(['DELETE', `admin/users/${u.id}/account`]);
  };
  const identity = (u: Account) => (
    <td><span className="person"><Avatar user={u} size={24} /><span className="ellipsis">{u.name}</span></span></td>
  );
  return (
    <>
      <h2>{t('managePeople')}</h2>
      <label className="search settings-search">
        <Search size={15} />
        <input type="search" aria-label={t('searchPeople')} placeholder={t('searchByNameEmail')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {waiting.length > 0 && (
        <section aria-label={t('waitingApproval')}>
          <h3>{t('waitingApproval')} <span className="count">{waiting.length}</span></h3>
          <table className="people">
            <thead><tr><th>{t('pName')}</th><th>{t('pEmail')}</th><th>{t('pRequested')}</th><th /></tr></thead>
            <tbody>
              {waiting.map((u) => (
                <tr key={u.id}>
                  {identity(u)}<td>{u.email}</td><td>{when(u.createdAt, t('never'))}</td>
                  <td className="row-actions">
                    <button className="btn primary" aria-label={trf('approveName', u.name)} onClick={() => send.mutate(['POST', `admin/users/${u.id}/approve`])}><Check size={14} /> {t('approve')}</button>
                    <button className="btn" aria-label={trf('rejectName', u.name)} onClick={() => reject(u)}><X size={14} /> {t('reject')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section aria-label={t('members')}>
        <h3>{t('members')} <span className="count">{members.length}</span></h3>
        <table className="people">
          <thead><tr><th>{t('pName')}</th><th>{t('pEmail')}</th><th>{t('pRole')}</th><th>{t('pStatus')}</th><th>{t('pLastActive')}</th><th>{t('pJoined')}</th><th /></tr></thead>
          <tbody>
            {members.map((u) => {
              const self = u.id === me.id;
              return (
                <tr key={u.id} className={u.status === 'disabled' ? 'off' : ''}>
                  {identity(u)}<td>{u.email}</td>
                  <td>
                    <select aria-label={trf('roleOf', u.name)} className="input" value={u.role} disabled={self} onChange={(e) => patch(u, { role: e.target.value })}>
                      <option value="admin">{t('roleAdmin')}</option>
                      <option value="member">{t('roleMember')}</option>
                    </select>
                  </td>
                  <td>{t(u.status === 'active' ? 'userActive' : 'userDisabled')}</td>
                  <td>{when(u.lastActiveAt, t('never'))}</td><td>{when(u.createdAt, t('never'))}</td>
                  <td className="row-actions">
                    {!self && (
                      <button className="btn" aria-label={trf(u.status === 'active' ? 'disableName' : 'enableName', u.name)} onClick={() => patch(u, { status: u.status === 'active' ? 'disabled' : 'active' })}>
                        {t(u.status === 'active' ? 'disable' : 'enable')}
                      </button>
                    )}
                    {!self && u.status === 'disabled' && (
                      <button className="btn icon" aria-label={trf('deleteUserName', u.name)} title={trf('deleteUserName', u.name)} onClick={() => removeUser(u)}><Trash2 size={14} /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
