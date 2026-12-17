import { useEffect, useState } from 'react';
import { useSend, useWorkspace, type Account } from '../api';

export function General({ me }: { me: Account }) {
  const workspace = useWorkspace().data;
  const send = useSend();
  const [name, setName] = useState('');
  useEffect(() => { if (workspace) setName(workspace.name); }, [workspace?.name]);
  if (!workspace) return null;
  const admin = me.role === 'admin';
  const save = () => { if (admin && name.trim() && name.trim() !== workspace.name) send.mutate(['PATCH', 'settings', { name: name.trim() }]); };
  return (
    <>
      <h2>Workspace Settings</h2>
      <section className="settings-card">
        <label className="settings-field">
          Workspace name
          <input
            className="input" value={name} maxLength={60} disabled={!admin}
            onChange={(e) => setName(e.target.value)} onBlur={save}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
          />
        </label>
        {!admin && <p className="muted">Only admins can change workspace settings.</p>}
      </section>
      <section className="settings-card">
        <h3>Sign-ups</h3>
        <label className="settings-toggle">
          <input
            type="checkbox" checked={workspace.requireApproval} disabled={!admin}
            onChange={(e) => send.mutate(['PATCH', 'settings', { requireApproval: e.target.checked }])}
          />
          <span>
            Require admin approval for new sign-ups
            <span className="muted"> New accounts cannot log in until an admin approves them.</span>
          </span>
        </label>
      </section>
    </>
  );
}
