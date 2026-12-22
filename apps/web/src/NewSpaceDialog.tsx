import { useState } from 'react';
import { ApiError, api, queryClient } from './api';
import { tr } from './i18n';
import { PREFIX_PATTERN, PrefixField, suggestPrefix, usePrefixTaken } from './PrefixField';
import { Dialog } from './ui';

/** 새 Space: 이름과 태스크 ID 접두어를 정한다. 접두어는 만든 뒤에 바꿀 수 없다. */
export function NewSpaceDialog({ close }: { close: () => void }) {
  const [name, setName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [edited, setEdited] = useState(false); // 직접 고친 뒤에는 이름을 바꿔도 접두어를 건드리지 않는다.
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const taken = usePrefixTaken(prefix);
  const ready = name.trim() !== '' && PREFIX_PATTERN.test(prefix) && !taken && !busy;
  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', 'spaces', { name: name.trim(), prefix });
      await queryClient.invalidateQueries();
      close();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? tr('prefixTaken') : e instanceof Error ? e.message : '');
      setBusy(false);
    }
  };
  return (
    <Dialog title={tr('newSpace')} close={close}>
      <form className="new-space" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="settings-field">
          {tr('name')}
          <input
            className="input" autoFocus maxLength={100} value={name}
            onChange={(e) => { setName(e.target.value); if (!edited) setPrefix(suggestPrefix(e.target.value)); }}
          />
        </label>
        <label className="settings-field">
          {tr('prefix')}
          <PrefixField value={prefix} onChange={(v) => { setPrefix(v); setEdited(true); }} />
          <span className="muted">{tr('prefixHelp')}</span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={close}>{tr('cancel')}</button>
          <button className="btn primary" disabled={!ready}>{tr('save')}</button>
        </div>
      </form>
    </Dialog>
  );
}
