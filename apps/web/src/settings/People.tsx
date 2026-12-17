import { Check, Search, X } from 'lucide-react';
import { useState } from 'react';
import { useAdminUsers, useSend, type Account } from '../api';
import { matchesText } from '../hangul';
import { Avatar } from '../ui';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'Never');

export function People({ me }: { me: Account }) {
  const admin = me.role === 'admin';
  const users = useAdminUsers(admin).data;
  const send = useSend();
  const [q, setQ] = useState('');
  if (!admin) return <><h2>People</h2><p className="muted">Only admins can manage people.</p></>;
  if (!users) return null;
  const shown = users.filter((u) => !q.trim() || matchesText(`${u.name} ${u.email}`, q));
  const waiting = shown.filter((u) => u.status === 'pending');
  const members = shown.filter((u) => u.status !== 'pending');
  const patch = (u: Account, body: object) => send.mutate(['PATCH', `admin/users/${u.id}`, body]);
  const reject = (u: Account) => {
    if (confirm(`Reject the sign-up of ${u.name}? The request will be deleted.`)) send.mutate(['DELETE', `admin/users/${u.id}`]);
  };
  const identity = (u: Account) => (
    <td><span className="person"><Avatar user={u} size={24} /><span className="ellipsis">{u.name}</span></span></td>
  );
  return (
    <>
      <h2>Manage people</h2>
      <label className="search settings-search">
        <Search size={15} />
        <input type="search" aria-label="Search people" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {waiting.length > 0 && (
        <section aria-label="Waiting for approval">
          <h3>Waiting for approval <span className="count">{waiting.length}</span></h3>
          <table className="people">
            <thead><tr><th>Name</th><th>Email</th><th>Requested</th><th /></tr></thead>
            <tbody>
              {waiting.map((u) => (
                <tr key={u.id}>
                  {identity(u)}<td>{u.email}</td><td>{when(u.createdAt)}</td>
                  <td className="row-actions">
                    <button className="btn primary" aria-label={`Approve ${u.name}`} onClick={() => send.mutate(['POST', `admin/users/${u.id}/approve`])}><Check size={14} /> Approve</button>
                    <button className="btn" aria-label={`Reject ${u.name}`} onClick={() => reject(u)}><X size={14} /> Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section aria-label="Members">
        <h3>Members <span className="count">{members.length}</span></h3>
        <table className="people">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last active</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {members.map((u) => {
              const self = u.id === me.id;
              return (
                <tr key={u.id} className={u.status === 'disabled' ? 'off' : ''}>
                  {identity(u)}<td>{u.email}</td>
                  <td>
                    <select aria-label={`Role of ${u.name}`} className="input" value={u.role} disabled={self} onChange={(e) => patch(u, { role: e.target.value })}>
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                    </select>
                  </td>
                  <td>{u.status === 'active' ? 'Active' : 'Disabled'}</td>
                  <td>{when(u.lastActiveAt)}</td><td>{when(u.createdAt)}</td>
                  <td className="row-actions">
                    {!self && (
                      <button className="btn" aria-label={`${u.status === 'active' ? 'Disable' : 'Enable'} ${u.name}`} onClick={() => patch(u, { status: u.status === 'active' ? 'disabled' : 'active' })}>
                        {u.status === 'active' ? 'Disable' : 'Enable'}
                      </button>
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
