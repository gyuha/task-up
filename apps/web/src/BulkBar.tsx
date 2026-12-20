import { Archive, ArchiveRestore, CheckCheck, FolderInput, Trash2, X } from 'lucide-react';
import { useSend, type Patch, type Task } from './api';
import { useList } from './context';
import { trf, useI18n } from './i18n';
import { AssigneeField, DateField, PriorityField, StatusField, TagField } from './fields';
import { ListPicker } from './ListPicker';

/** 모든 태스크에 공통인 값 */
const common = (tasks: Task[], key: 'assigneeIds' | 'tagIds') => tasks[0][key].filter((id) => tasks.every((t) => t[key].includes(id)));
const same = <K extends 'priority' | 'startDate' | 'dueDate' | 'statusId'>(tasks: Task[], key: K) => (tasks.every((t) => t[key] === tasks[0][key]) ? tasks[0][key] : null);

export function BulkBar({ tasks, clear, allIds, select }: { tasks: Task[]; clear: () => void; allIds?: number[]; select?: (ids: number[]) => void }) {
  const { update } = useList();
  const { t } = useI18n();
  const send = useSend();
  const value = {
    statusId: same(tasks, 'statusId') ?? 0, priority: same(tasks, 'priority'),
    startDate: same(tasks, 'startDate'), dueDate: same(tasks, 'dueDate'),
    assigneeIds: common(tasks, 'assigneeIds'), tagIds: common(tasks, 'tagIds'),
  };
  const change = (patch: Patch) => {
    for (const t of tasks) {
      const next = { ...patch };
      // 담당자와 태그는 통째로 바꾸지 않고, 고른 것만 각 태스크에 더하거나 뺀다.
      for (const key of ['assigneeIds', 'tagIds'] as const) {
        const ids = patch[key];
        if (ids) next[key] = [...t[key].filter((id) => ids.includes(id) || !value[key].includes(id)), ...ids.filter((id) => !t[key].includes(id))];
      }
      update(t.id, next);
    }
  };
  const allSelected = !!allIds && allIds.every((id) => tasks.some((t) => t.id === id));
  const archived = tasks.every((t) => t.archived);
  const moveTo = async (listId: number) => {
    await Promise.allSettled(tasks.map((t) => send.mutateAsync(['PATCH', `tasks/${t.id}/list`, { listId }])));
    clear();
  };
  const remove = async () => {
    if (!confirm(trf('confirmDeleteTasks', String(tasks.length)))) return;
    await Promise.allSettled(tasks.map((t) => send.mutateAsync(['DELETE', `tasks/${t.id}`])));
    clear();
  };
  return (
    <div className="bulk-bar" role="toolbar" aria-label={t('bulkActions')}>
      <b>{trf('nSelected', String(tasks.length))}</b>
      {allIds && select && (
        <button type="button" className="chip" onClick={() => (allSelected ? clear() : select(allIds))}>
          <CheckCheck size={14} /> {t(allSelected ? 'deselectAll' : 'selectAll')}
        </button>
      )}
      <StatusField className="chip" value={value} onChange={change}>{t('col_status')}</StatusField>
      <AssigneeField className="chip" value={value} onChange={change} empty={t('col_assignee')} />
      <DateField className="chip" value={value} onChange={change} empty={t('dates')} />
      <PriorityField className="chip" value={value} onChange={change} empty={t('col_priority')} />
      <TagField className="chip" value={value} onChange={change} empty={t('col_tags')} />
      <ListPicker className="tool" button={<FolderInput size={15} />} pick={(listId) => void moveTo(listId)} />
      <button className="tool" aria-label={t(archived ? 'restoreSelected' : 'archiveSelected')} title={t(archived ? 'restore' : 'archive')} onClick={() => { change({ archived: !archived }); clear(); }}>
        {archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
      </button>
      <button className="tool" aria-label={t('deleteSelected')} title={t('delete')} onClick={() => void remove()}><Trash2 size={15} /></button>
      <button className="tool" aria-label={t('clearSelection')} title={t('clearSelection')} onClick={clear}><X size={15} /></button>
    </div>
  );
}
