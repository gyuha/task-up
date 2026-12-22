import type { CSSProperties } from 'react';
import { AlignLeft, IdCard, Paperclip } from 'lucide-react';
import { useList } from '../context';
import { copyTaskId } from '../clipboard';
import { useI18n } from '../i18n';
import { BlockedIcon } from '../Dependencies';
import { FieldInput } from '../FieldInput';
import { AssigneeField, DateField, PriorityField, StatusField } from '../fields';
import { StatusIcon, StatusPill } from '../ui';

export function TableView() {
  const { tasks, space, statusOf, openTask, update } = useList();
  const { t: tr } = useI18n();
  const rows = [...tasks].sort((a, b) => a.id - b.id);
  return (
    <div className="scroll table-view" role="table" style={{ '--n': 4 + space.fields.length } as CSSProperties}>
      <div className="table-grid table-head" role="row">
        <span /><span>{tr('name')}</span><span>{tr('col_assignee')}</span><span>{tr('col_status')}</span><span>{tr('col_dueDate')}</span><span>{tr('col_priority')}</span>{space.fields.map((f) => <span key={f.id}>{f.name}</span>)}
      </div>
      {rows.map((t, i) => {
        const change = (patch: object) => update(t.id, patch);
        return (
          <div key={t.id} className={`table-grid table-row ${t.archived ? 'archived' : ''}`} role="row" data-task={t.title}>
            <span className="muted number">{i + 1}</span>
            <div className="table-name" onClick={() => openTask(t.id)}>
              <StatusIcon status={statusOf(t.statusId)} statuses={space.statuses} />
              <BlockedIcon task={t} />
              <span className="ellipsis">{t.title}</span>
              <button className="tool on-hover copy-id" aria-label={tr('copyId')} title={tr('copyId')} onClick={(e) => { e.stopPropagation(); void copyTaskId(t); }}><IdCard size={13} /></button>
              {t.hasDescription && <AlignLeft size={13} className="muted" />}
              {t.attachmentCount > 0 && <Paperclip size={13} className="muted" />}
            </div>
            <AssigneeField className="cell" names value={t} onChange={change} empty="" />
            <StatusField className="cell" value={t} onChange={change}><StatusPill status={statusOf(t.statusId)} statuses={space.statuses} /></StatusField>
            <DateField className="cell" value={t} onChange={change} empty="" />
            <PriorityField className="cell" value={t} onChange={change} empty="" />
            {space.fields.map((f) => (
              <FieldInput key={f.id} className="cell" field={f} value={t.fields[f.id]} onChange={(value) => change({ fields: { [f.id]: value } })} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
