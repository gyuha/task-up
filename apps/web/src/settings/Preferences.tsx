import { useState, type FormEvent } from 'react';
import { api, useSend, type Account } from '../api';
import { useI18n } from '../i18n';
import { showToast } from '../toast';

const COLORS = ['#40b8a0', '#ab4aba', '#3e63dd', '#e5484d', '#f76b15', '#a18072', '#0797b9', '#e93d82'];

export function Preferences({ me }: { me: Account }) {
  const send = useSend();
  const { lang, setLang, t } = useI18n();
  const [name, setName] = useState(me.name);
  const [password, setPassword] = useState({ current: '', next: '' });
  const [error, setError] = useState('');
  const saveName = () => { if (name.trim() && name.trim() !== me.name) send.mutate(['PATCH', 'auth/me', { name: name.trim() }]); else setName(me.name); };
  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api('POST', 'auth/password', password);
      setPassword({ current: '', next: '' });
      showToast(t('passwordChanged'));
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <>
      <h2>{t('preferences')}</h2>
      <section className="settings-card">
        <label className="settings-field">
          {t('language')}
          <select
            className="input"
            value={lang}
            onChange={(e) => setLang(e.target.value as 'ko' | 'en')}
            style={{ maxWidth: 220 }}
          >
            <option value="ko">한국어 (Korean)</option>
            <option value="en">English</option>
          </select>
        </label>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('languageDesc')}</p>
      </section>
      <section className="settings-card">
        <label className="settings-field">
          {t('name')}
          <input
            className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={saveName}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
          />
        </label>
        <div className="settings-field">
          {t('avatarColor')}
          <div className="swatches" role="radiogroup" aria-label={t('avatarColor')}>
            {COLORS.map((c) => (
              <button
                key={c} role="radio" aria-checked={me.color === c} aria-label={c} className={`swatch${me.color === c ? ' on' : ''}`}
                style={{ background: c }} onClick={() => send.mutate(['PATCH', 'auth/me', { color: c }])}
              />
            ))}
          </div>
        </div>
        <p className="muted">{me.email}</p>
      </section>
      <form className="settings-card" onSubmit={changePassword}>
        <h3>{t('changePassword')}</h3>
        <label className="settings-field">{t('currentPassword')}<input className="input" type="password" autoComplete="current-password" required value={password.current} onChange={(e) => setPassword({ ...password, current: e.target.value })} /></label>
        <label className="settings-field">{t('newPassword')}<input className="input" type="password" autoComplete="new-password" required minLength={8} value={password.next} onChange={(e) => setPassword({ ...password, next: e.target.value })} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div><button className="btn primary">{t('changePassword')}</button></div>
      </form>
    </>
  );
}
