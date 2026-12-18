import { Calendar, CircleChevronDown, ExternalLink, Hash, Link as LinkIcon, SquareCheck, Type, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { CustomField, FieldType, FieldValue } from './api';
import { Menu, MenuItem } from './fields';
import { tr, trf } from './i18n';
import { showToast } from './toast';
import { Popover } from './ui';

export const FIELD_TYPES: Record<FieldType, { label: string; icon: LucideIcon }> = {
  text: { get label() { return tr('ft_text'); }, icon: Type },
  number: { get label() { return tr('ft_number'); }, icon: Hash },
  dropdown: { get label() { return tr('ft_dropdown'); }, icon: CircleChevronDown },
  checkbox: { get label() { return tr('ft_checkbox'); }, icon: SquareCheck },
  date: { get label() { return tr('ft_date'); }, icon: Calendar },
  url: { get label() { return tr('ft_url'); }, icon: LinkIcon },
};

const URL_VALUE = /^https?:\/\/\S+$/;
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** 카드처럼 읽기만 하는 곳에 보일 짧은 글. 값이 없으면 null */
export function fieldSummary(field: CustomField, value: FieldValue | undefined) {
  if (value === undefined || value === false) return null;
  if (field.type === 'checkbox') return field.name;
  const text = field.type === 'dropdown' ? field.options.find((o) => o.id === value)?.name : String(value);
  return text === undefined ? null : `${field.name}: ${text}`;
}

/** 필드 하나의 값을 보여 주고 고친다. className은 바깥 요소(셀, 상세 항목)의 모양이다. */
export function FieldInput({ field, value, onChange, className }: {
  field: CustomField; value: FieldValue | undefined; onChange: (value: FieldValue | null) => void; className: string;
}) {
  // 입력하는 동안에는 남이 값을 바꿔도 쓰던 글을 지우지 않도록 따로 들고 있다가, 입력이 끝날 때 보낸다.
  const [draft, setDraft] = useState<string | null>(null);
  const text = value === undefined ? '' : String(value);

  if (field.type === 'dropdown') {
    const current = field.options.find((o) => o.id === value);
    return (
      <Popover
        label={field.name} className={className} width={220}
        button={current ? <span className="tag" style={{ background: current.color }}>{current.name}</span> : <span className="muted">{tr('empty')}</span>}
      >
        {(close) => (
          <Menu title={field.name}>
            {field.options.length === 0 && <p className="muted field-empty">{tr('noOptions')}</p>}
            {field.options.map((o) => (
              <MenuItem key={o.id} selected={o.id === value} onClick={() => { onChange(o.id); close(); }}>
                <span className="tag" style={{ background: o.color }}>{o.name}</span>
              </MenuItem>
            ))}
            {current && <MenuItem onClick={() => { onChange(null); close(); }}><X size={14} /> {tr('clear')}</MenuItem>}
          </Menu>
        )}
      </Popover>
    );
  }
  if (field.type === 'checkbox') {
    return (
      <label className={`${className} field-input`} onClick={stop}>
        <input type="checkbox" aria-label={field.name} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      </label>
    );
  }
  if (field.type === 'date') {
    return (
      <div className={`${className} field-input`} onClick={stop}>
        <input type="date" aria-label={field.name} value={text} onChange={(e) => onChange(e.target.value || null)} />
      </div>
    );
  }
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = draft.trim();
    if (next === text) return;
    if (next === '') return onChange(null);
    if (field.type === 'number') return Number.isFinite(Number(next)) ? onChange(Number(next)) : showToast(trf('mustBeNumber', field.name));
    if (field.type === 'url' && !URL_VALUE.test(next)) return showToast(trf('mustBeLink', field.name));
    onChange(next);
  };
  return (
    <div className={`${className} field-input`} onClick={stop}>
      <input
        type={field.type === 'number' ? 'number' : 'text'} step="any" aria-label={field.name} maxLength={2000} value={draft ?? text} placeholder={tr('empty')}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      {field.type === 'url' && URL_VALUE.test(text) && (
        <a href={text} target="_blank" rel="noreferrer" aria-label={trf('openField', field.name)} title={tr('openLink')}><ExternalLink size={13} /></a>
      )}
    </div>
  );
}
