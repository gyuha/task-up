import { CornerDownLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Patch, TaskFields } from './api';
import { useList } from './context';
import { useI18n } from './i18n';
import { AssigneeField, DateField, PriorityField, StatusField, TagField } from './fields';
import { Dialog, StatusIcon, StatusPill, useEscape } from './ui';

function useDraft(preset: Patch, listId?: number) {
  const { space, create } = useList();
  const empty: TaskFields = {
    title: '', statusId: (space.statuses.find((s) => s.type === 'active') ?? space.statuses[0]).id,
    priority: null, startDate: null, dueDate: null, assigneeIds: [], tagIds: [], ...preset,
  };
  const [draft, setDraft] = useState<TaskFields & { description?: string }>(empty);
  const [busy, setBusy] = useState(false);
  const set = (patch: Patch) => setDraft((d) => ({ ...d, ...patch }));
  const save = async (e: FormEvent, done?: () => void) => {
    e.preventDefault();
    if (!draft.title.trim() || busy) return;
    setBusy(true);
    try {
      await create(draft, listId);
      setDraft(empty);
      done?.();
    } catch {
      // 오류는 토스트로 표시되며 입력은 남겨 둔다.
    } finally {
      setBusy(false);
    }
  };
  return { draft, set, save, ready: draft.title.trim() !== '' && !busy };
}

/** List와 Board의 "Add Task". 저장해도 닫지 않아 연속으로 입력할 수 있다. */
export function InlineCreate({ preset, close, card }: { preset: Patch; close: () => void; card?: boolean }) {
  const { space, statusOf } = useList();
  const { t } = useI18n();
  const { draft, set, save, ready } = useDraft(preset);
  useEscape(close);
  return (
    <form className={card ? 'card create-card' : 'create-row'} onSubmit={save}>
      {!card && <StatusIcon status={statusOf(draft.statusId)} statuses={space.statuses} />}
      <input autoFocus aria-label={t('taskName')} placeholder={t('taskName')} maxLength={500} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
      <div className="create-tools">
        <AssigneeField className="chip" value={draft} onChange={set} />
        <DateField className="chip" value={draft} onChange={set} />
        <PriorityField className="chip" value={draft} onChange={set} />
        <TagField className="chip" value={draft} onChange={set} />
      </div>
      <div className="create-actions">
        <button type="button" className="btn" onClick={close}>{t('cancel')}</button>
        <button className="btn primary" disabled={!ready}>{t('save')} <CornerDownLeft size={13} /></button>
      </div>
    </form>
  );
}

export function CreateTaskDialog({ close, preset = {} }: { close: () => void; preset?: Patch }) {
  const { space, list, lists, statusOf } = useList();
  const { t } = useI18n();
  // Space 화면(리스트를 합친 보기)에서는 만들 리스트를 고른다.
  const [listId, setListId] = useState<number | undefined>(lists[0]?.id);
  const { draft, set, save, ready } = useDraft(preset, listId);
  return (
    <Dialog title={t('createTask')} close={close}>
      <form className="create-dialog" onSubmit={(e) => save(e, close)}>
        <input className="title-input" autoFocus aria-label={t('taskName')} placeholder={t('taskName')} maxLength={500} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        <textarea className="input" aria-label={t('addDescription')} placeholder={t('addDescription')} rows={4} value={draft.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
        {!list && lists.length > 1 && (
          <select className="input" aria-label={t('col_list')} value={listId} onChange={(e) => setListId(Number(e.target.value))}>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
        <div className="create-tools">
          <StatusField className="plain" value={draft} onChange={set}><StatusPill status={statusOf(draft.statusId)} statuses={space.statuses} /></StatusField>
          <AssigneeField className="chip" value={draft} onChange={set} empty={t('col_assignee')} />
          <DateField className="chip" value={draft} onChange={set} empty={t('col_dueDate')} />
          <PriorityField className="chip" value={draft} onChange={set} empty={t('col_priority')} />
          <TagField className="chip" value={draft} onChange={set} empty={t('col_tags')} />
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={close}>{t('cancel')}</button>
          <button className="btn primary" disabled={!ready}>{t('createTask')}</button>
        </div>
      </form>
    </Dialog>
  );
}
