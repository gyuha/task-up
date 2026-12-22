import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useSend, useSpaces, type CustomField, type FieldOption, type FieldType } from './api';
import { FIELD_TYPES } from './FieldInput';
import { tr, trf } from './i18n';
import { Dialog } from './ui';

const OPTION_COLORS = ['#d9e2fc', '#ddf3e4', '#ffd3a4', '#fbd8e7', '#fff152', '#d9f3ee', '#f3d9f4', '#e8e8e8'];

export function FieldEditor({ spaceId, close }: { spaceId: number; close: () => void }) {
  const space = useSpaces().data?.find((s) => s.id === spaceId);
  if (!space) return null;
  return (
    <Dialog title={trf('fieldsIn', space.name)} close={close}>
      <FieldList spaceId={spaceId} />
      <div className="dialog-actions"><button className="btn primary" onClick={close}>{tr('done')}</button></div>
    </Dialog>
  );
}

/** Space의 사용자 정의 필드를 고친다. 팝업(FieldEditor)과 Space 설정의 필드 탭이 쓴다. */
export function FieldList({ spaceId }: { spaceId: number }) {
  const space = useSpaces().data?.find((s) => s.id === spaceId);
  const send = useSend();
  const [name, setName] = useState('');
  const [type, setType] = useState<FieldType>('text');
  if (!space) return null;
  const { fields } = space;
  const patch = (f: CustomField, body: object) => send.mutate(['PATCH', `fields/${f.id}`, body]);
  /** 저장이 끝난 뒤에 true(실패하면 false). 다음 저장은 이 결과를 반영한 목록을 기준으로 해야 한다. */
  const saveOptions = (f: CustomField, options: Partial<FieldOption>[]) =>
    send.mutateAsync(['PATCH', `fields/${f.id}`, { options }]).then(() => true, () => false);
  const create = () => {
    if (!name.trim()) return;
    send.mutate(['POST', `spaces/${spaceId}/fields`, { name: name.trim(), type }], { onSuccess: () => setName('') });
  };
  const remove = (f: CustomField) => {
    if (confirm(trf('confirmDeleteField', f.name))) send.mutate(['DELETE', `fields/${f.id}`]);
  };
  return (
    <>
      <p className="muted">{tr('fieldsHelp')}</p>
      {fields.length === 0 && <p className="field-empty muted">{tr('noFields')}</p>}
      {fields.map((f, i) => {
        const Icon = FIELD_TYPES[f.type].icon;
        return (
          <section key={f.id} className="field-editor" aria-label={f.name}>
            <div className="status-line">
              <span className="field-type" title={FIELD_TYPES[f.type].label}><Icon size={15} /></span>
              <input
                key={f.name} className="input grow" aria-label={trf('fieldNameOf', f.name)} maxLength={100} defaultValue={f.name}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (!next) e.target.value = f.name;
                  else if (next !== f.name) send.mutate(['PATCH', `fields/${f.id}`, { name: next }], { onError: () => { e.target.value = f.name; } });
                }}
              />
              <span className="muted field-type-name">{FIELD_TYPES[f.type].label}</span>
              <button className="tool" aria-label={trf('moveFieldUp', f.name)} disabled={i === 0} onClick={() => patch(f, { position: i - 1 })}><ArrowUp size={14} /></button>
              <button className="tool" aria-label={trf('moveFieldDown', f.name)} disabled={i === fields.length - 1} onClick={() => patch(f, { position: i + 1 })}><ArrowDown size={14} /></button>
              <button className="tool" aria-label={trf('deleteField', f.name)} onClick={() => remove(f)}><Trash2 size={14} /></button>
            </div>
            {f.type === 'dropdown' && <Options field={f} save={(options) => saveOptions(f, options)} />}
          </section>
        );
      })}
      <form className="new-field" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <input className="input grow" aria-label={tr('newFieldName')} placeholder={tr('fieldName')} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <select aria-label={tr('newFieldType')} value={type} onChange={(e) => setType(e.target.value as FieldType)}>
          {Object.entries(FIELD_TYPES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button className="btn primary" disabled={!name.trim()}>{tr('addField')}</button>
      </form>
    </>
  );
}

function Options({ field, save }: { field: CustomField; save: (options: Partial<FieldOption>[]) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (id: number, edit: Partial<FieldOption>) => save(field.options.map((o) => (o.id === id ? { ...o, ...edit } : o)));
  return (
    <div className="field-options">
      {field.options.map((o) => (
        <div key={o.id} className="status-line">
          <input key={o.color} type="color" aria-label={trf('optionColor', o.name)} defaultValue={o.color} onBlur={(e) => { if (e.target.value !== o.color) change(o.id, { color: e.target.value }); }} />
          <input
            key={o.name} className="input grow" aria-label={trf('optionName', o.name)} maxLength={100} defaultValue={o.name}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
            onBlur={(e) => {
              const next = e.target.value.trim();
              if (!next) e.target.value = o.name;
              else if (next !== o.name) void change(o.id, { name: next }).then((ok) => { if (!ok) e.target.value = o.name; });
            }}
          />
          <button
            className="tool" aria-label={trf('deleteOption', o.name)}
            onClick={() => { if (confirm(trf('confirmDeleteOption', o.name))) void save(field.options.filter((x) => x.id !== o.id)); }}
          ><X size={14} /></button>
        </div>
      ))}
      <form
        className="add-line"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          void save([...field.options, { name: name.trim(), color: OPTION_COLORS[field.options.length % OPTION_COLORS.length] }])
            .then((ok) => { if (ok) setName(''); setBusy(false); });
        }}
      >
        <Plus size={15} /><input aria-label={trf('addOptionTo', field.name)} placeholder={tr('addOption')} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      </form>
    </div>
  );
}
