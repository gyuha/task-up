import { useEffect, useState } from 'react';
import { useSend, useWorkspace, type Account } from '../api';
import { useI18n } from '../i18n';

export function General({ me }: { me: Account }) {
  const workspace = useWorkspace().data;
  const send = useSend();
  const { t } = useI18n();
  const [name, setName] = useState('');
  useEffect(() => { if (workspace) setName(workspace.name); }, [workspace?.name]);
  if (!workspace) return null;
  const admin = me.role === 'admin';
  const save = () => { if (admin && name.trim() && name.trim() !== workspace.name) send.mutate(['PATCH', 'settings', { name: name.trim() }]); };
  return (
    <>
      <h2>{t('workspaceSettings')}</h2>
      <section className="settings-card">
        <label className="settings-field">
          {t('workspaceName')}
          <input
            className="input" value={name} maxLength={60} disabled={!admin}
            onChange={(e) => setName(e.target.value)} onBlur={save}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
          />
        </label>
        {!admin && <p className="muted">{t('adminsOnlySettings')}</p>}
      </section>
      <section className="settings-card">
        <h3>{t('signUps')}</h3>
        <label className="settings-toggle">
          <input
            type="checkbox" checked={workspace.allowSignup} disabled={!admin}
            onChange={(e) => send.mutate(['PATCH', 'settings', { allowSignup: e.target.checked }])}
          />
          <span>
            {t('allowSignup')}
            <span className="muted"> {t('allowSignupDesc')}</span>
          </span>
        </label>
        <label className="settings-toggle">
          <input
            type="checkbox" checked={workspace.requireApproval} disabled={!admin}
            onChange={(e) => send.mutate(['PATCH', 'settings', { requireApproval: e.target.checked }])}
          />
          <span>
            {t('requireApproval')}
            <span className="muted"> {t('requireApprovalDesc')}</span>
          </span>
        </label>
      </section>
    </>
  );
}
