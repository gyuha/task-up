import {
  Archive, ArchiveRestore, Calendar, ChevronDown, ChevronUp, CircleDot, Flag, FolderInput, IdCard, Link2, ListChecks, Paperclip, Pencil, Plus, SendHorizontal, Tag, Trash2, UserRound, X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { Navigate, useParams } from 'react-router-dom';
import { ApiError, taskRef, useSend, useSpaces, useTask, type Base, type Patch, type TaskDetail } from './api';
import { useList } from './context';
import { Dependencies } from './Dependencies';
import { FIELD_TYPES, FieldInput } from './FieldInput';
import { localDay, longDate, shortDate } from './dates';
import { AssigneeField, DateField, PriorityField, StatusField, TagField } from './fields';
import { AddReaction, Reactions } from './Reactions';
import { ListPicker } from './ListPicker';
import { currentLocale, tr, trf, trv, trx } from './i18n';
import { copyText, copyTaskId } from './clipboard';
import { useLive, usePlace } from './live';
import { EditingNote, Viewers } from './Presence';
import { openLightbox } from './Lightbox';
import { onQuoteComment } from './quoteComment';
import { ATTACHMENT_DRAG } from './editor/extensions';
import { parseDescription } from './editor/richText';
import { CommentBody, CommentEditor } from './editor/CommentEditor';
import { RichEditor } from './editor/RichEditor';
import { Avatar, SpaceBadge, StatusIcon, StatusPill, useEscape } from './ui';

/** hold: 아직 답하지 않은 충돌 창이 있어 화면을 옮기면 안 된다. */
export function TaskModal({ id, close, hold }: { id: number; close: () => void; hold: boolean }) {
  const { data, error } = useTask(id);
  const gone = error instanceof ApiError && error.status === 404;
  const task = gone ? undefined : data;
  usePlace('taskId', id);
  const { space, list, tasks, openTask, update } = useList();
  const send = useSend();
  const lists = (useSpaces().data ?? []).flatMap((s) => s.lists);
  useEscape(close);
  const { view } = useParams();
  const busy = useIsMutating() > 0;
  const { editing } = useLive();
  const index = tasks.findIndex((t) => t.id === id);
  const remove = () => {
    if (confirm(trf('tm_confirmDeleteTask', task!.title))) send.mutate(['DELETE', `tasks/${id}`], { onSuccess: close });
  };
  // 다른 리스트의 태스크를 열었거나 보는 중에 옮겨졌으면 그 리스트로 따라간다. 쓰던 글이나 저장이 남았으면 끝난 뒤에 간다.
  const home = lists.find((l) => l.id === task?.listId);
  if (task && home && list && task.listId !== list.id && !editing && !busy && !hold) return <Navigate to={`/l/${home.code}/${view}?task=${taskRef(task)}`} replace />;
  return createPortal(
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="task-modal" role="dialog" aria-label={task?.title ?? tr('task')}>
        <header className="modal-head">
          <button className="tool" aria-label={tr('tm_prevTask')} disabled={index <= 0} onClick={() => openTask(tasks[index - 1].id)}><ChevronUp size={17} /></button>
          <button className="tool" aria-label={tr('tm_nextTask')} disabled={index < 0 || index === tasks.length - 1} onClick={() => openTask(tasks[index + 1].id)}><ChevronDown size={17} /></button>
          <SpaceBadge space={space} small />
          <span className="muted">{space.name} /</span><ListChecks size={15} /><b>{(home ?? list)?.name}</b>
          <span className="grow" />
          <Viewers taskId={id} />
          {task && home && (
            <button className="tool" aria-label={tr('copyLink')} title={tr('copyLink')} onClick={() => void copyText(`${location.origin}/l/${home.code}/${view}?task=${taskRef(task)}`, tr('linkCopied'))}><Link2 size={16} /></button>
          )}
          {task && !task.parentId && (
            <ListPicker className="tool" current={task.listId} button={<FolderInput size={16} />} pick={(listId) => send.mutate(['PATCH', `tasks/${id}/list`, { listId }])} />
          )}
          {task && (
            <button className="tool" aria-label={tr(task.archived ? 'tm_restoreTask' : 'tm_archiveTask')} title={tr(task.archived ? 'tm_restore' : 'tm_archive')} onClick={() => update(id, { archived: !task.archived })}>
              {task.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
            </button>
          )}
          <button className="tool" aria-label={tr('tm_deleteTask')} title={tr('tm_deleteTask')} disabled={!task} onClick={remove}><Trash2 size={16} /></button>
          <button className="tool" aria-label={tr('tm_close')} onClick={close}><X size={17} /></button>
        </header>
        {gone && <p className="page-message">{tr('tm_gone')}</p>}
        {task && (
          <div className="modal-body">
            <Detail task={task} change={(patch, base) => update(id, patch, base)} />
            <Feed task={task} />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

const copyId = (task: { key: string | null; code: string }) => copyTaskId(task);

const blurOnEnter = (e: KeyboardEvent<HTMLElement>) => {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); }
};

function Detail({ task, change }: { task: TaskDetail; change: (patch: Patch, base?: Base) => void }) {
  const { space, canEdit, allTasks, statusOf, openTask } = useList();
  const parent = allTasks.find((t) => t.id === task.parentId);
  const row = (icon: ReactNode, label: string, field: ReactNode) => (
    <div className="field"><span className="field-label">{icon} {label}</span>{field}</div>
  );
  return (
    <div className="detail">
      <div className="detail-type">
        {parent
          ? <button className="chip" onClick={() => openTask(parent.id)}>{trf('tm_subtaskOf', parent.title)}</button>
          : <span className="chip"><CircleDot size={14} /> {tr('task')}</span>}
        <button className="chip task-id" aria-label={tr('copyId')} title={tr('copyId')} onClick={() => void copyId(task)}><IdCard size={14} /> {taskRef(task)}</button>
        {task.archived && <span className="chip"><Archive size={14} /> {tr('tm_archived')}</span>}
      </div>
      <Title text={task.title} save={(title, base) => change({ title }, { title: base })} />
      <EditingNote taskId={task.id} field="title" />
      <div className="fields">
        {row(<CircleDot size={15} />, tr('col_status'),
          <StatusField className="field-value" value={task} onChange={change}><StatusPill status={statusOf(task.statusId)} statuses={space.statuses} /></StatusField>)}
        {row(<UserRound size={15} />, tr('tm_assignees'), <AssigneeField className="field-value" names value={task} onChange={change} empty={tr('empty')} />)}
        {row(<Calendar size={15} />, tr('tm_dates'), <DateField className="field-value" range value={task} onChange={change} empty={tr('tm_startDue')} />)}
        {row(<Flag size={15} />, tr('col_priority'), <PriorityField className="field-value" value={task} onChange={change} empty={tr('empty')} />)}
        {row(<Tag size={15} />, tr('col_tags'), <TagField className="field-value" value={task} onChange={change} empty={tr('empty')} />)}
        {space.fields.map((f) => {
          const Icon = FIELD_TYPES[f.type].icon;
          return row(<Icon size={15} />, f.name, <FieldInput key={f.id} className="field-value" field={f} value={task.fields[f.id]} onChange={(value) => change({ fields: { [f.id]: value } })} />);
        })}
      </div>
      <EditingNote taskId={task.id} field="description" />
      <RichEditor value={task.description} taskId={task.id} save={(description, base) => change({ description }, { description: base })} />
      <div className="reactions">
        <Reactions reactions={task.reactions} taskId={task.id} commentId={null} />
        {canEdit && <AddReaction taskId={task.id} commentId={null} className="reaction" />}
      </div>
      {!task.parentId && <Subtasks task={task} />}
      <Checklist task={task} />
      <Dependencies task={task} />
      <Attachments task={task} />
    </div>
  );
}

/** 입력을 시작할 때의 값을 기억해, 그사이 남이 바꿔도 입력을 지우지 않고 저장할 때 충돌을 알 수 있게 한다. */
type TextProps = { text: string; save: (text: string, base: string) => void };

function Title({ text, save }: TextProps) {
  const [draft, setDraft] = useState<{ value: string; base: string } | null>(null);
  usePlace('editing', draft && 'title');
  return (
    <input
      className="detail-title" aria-label={tr('tm_taskTitle')} maxLength={500} value={draft?.value ?? text} onKeyDown={blurOnEnter}
      onFocus={() => setDraft({ value: text, base: text })}
      onChange={(e) => setDraft((d) => ({ value: e.target.value, base: d?.base ?? text }))}
      onBlur={() => {
        const title = draft?.value.trim();
        if (title && title !== draft!.base) save(title, draft!.base);
        setDraft(null);
      }}
    />
  );
}

function AddLine({ label, placeholder, add }: { label: string; placeholder: string; add: (title: string) => Promise<unknown> }) {
  const [title, setTitle] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await add(title.trim()).then(() => setTitle(''), () => {});
  };
  return (
    <form className="add-line" onSubmit={submit}>
      <Plus size={15} />
      <input aria-label={label} placeholder={placeholder} maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} />
    </form>
  );
}

function Subtasks({ task }: { task: TaskDetail }) {
  const { space, allTasks, statusOf, openTask, update, create } = useList();
  const subtasks = allTasks.filter((t) => t.parentId === task.id);
  return (
    <section className="detail-section" aria-label={tr('tm_subtasks')}>
      <h3>{tr('tm_subtasks')} {subtasks.length > 0 && <span className="count">{subtasks.length}</span>}</h3>
      {subtasks.map((t) => (
        <div key={t.id} className="line" onClick={() => openTask(t.id)}>
          <StatusField value={t} onChange={(patch) => update(t.id, patch)}><StatusIcon status={statusOf(t.statusId)} statuses={space.statuses} /></StatusField>
          <span className="grow ellipsis">{t.title}</span>
          <AssigneeField value={t} onChange={(patch) => update(t.id, patch)} />
        </div>
      ))}
      <AddLine label={tr('tm_addSubtask')} placeholder={tr('tm_addSubtask')} add={(title) => create({ title, parentId: task.id, statusId: task.statusId })} />
    </section>
  );
}

function Checklist({ task }: { task: TaskDetail }) {
  const send = useSend();
  const done = task.checklist.filter((i) => i.done).length;
  return (
    <section className="detail-section" aria-label={tr('tm_checklist')}>
      <h3>{tr('tm_checklist')} {task.checklist.length > 0 && <span className="count">{done}/{task.checklist.length}</span>}</h3>
      {task.checklist.map((item) => (
        <div key={item.id} className="line">
          <label className="grow check">
            <input type="checkbox" checked={item.done} onChange={() => send.mutate(['PATCH', `checklist/${item.id}`, { done: !item.done }])} />
            <span className={item.done ? 'struck' : ''}>{item.title}</span>
          </label>
          <button className="tool on-hover" aria-label={trf('deleteName', item.title)} onClick={() => send.mutate(['DELETE', `checklist/${item.id}`])}><X size={14} /></button>
        </div>
      ))}
      <AddLine label={tr('tm_addChecklist')} placeholder={tr('tm_addChecklist')} add={(title) => send.mutateAsync(['POST', `tasks/${task.id}/checklist`, { title }])} />
    </section>
  );
}

const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

const isImage = (mime: string) => /^image\/(png|jpeg|gif|webp)$/.test(mime);

function Attachments({ task }: { task: TaskDetail }) {
  const send = useSend();
  const upload = async (files: File[]) => {
    for (const file of files) {
      const form = new FormData();
      form.append('file', file);
      await send.mutateAsync(['POST', `tasks/${task.id}/attachments`, form]).catch(() => {});
    }
  };
  return (
    <section className="detail-section" aria-label={tr('tm_attachments')}>
      <h3>{tr('tm_attachments')} {task.attachments.length > 0 && <span className="count">{task.attachments.length}</span>}</h3>
      <div className="files">
        {task.attachments.map((a) => (
          <div key={a.id} className="file">
            <a
              href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer"
              onDragStart={(e) => e.dataTransfer.setData(ATTACHMENT_DRAG, JSON.stringify({ id: a.id, name: a.name, mime: a.mime }))}
              onClick={(e) => { if (isImage(a.mime)) { e.preventDefault(); openLightbox(`/api/attachments/${a.id}`, a.name); } }}
            >
              {isImage(a.mime) ? <img src={`/api/attachments/${a.id}`} alt={a.name} /> : <span className="file-icon"><Paperclip size={22} /></span>}
              <span className="ellipsis" title={a.name}>{a.name}</span>
            </a>
            <span className="muted">{fileSize(a.size)}</span>
            <button className="tool" aria-label={trf('deleteName', a.name)} onClick={() => { if (confirm(trf('tm_confirmDeleteAttachment', a.name))) send.mutate(['DELETE', `attachments/${a.id}`]); }}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      <label className="add-line attach">
        <Paperclip size={15} /> {send.isPending ? tr('tm_uploading') : tr('tm_attachFile')}
        <input type="file" multiple aria-label={tr('tm_attachFileLabel')} onChange={(e) => { void upload([...e.target.files!]); e.target.value = ''; }} />
      </label>
    </section>
  );
}

const fieldName = (field: string) => tr(`tm_f_${field}`);
// 서버가 남긴 우선순위 기록은 영어 이름이라, 지금 언어의 이름으로 바꿔 보여 준다.
const PRIORITY_NAMES = ['Urgent', 'High', 'Normal', 'Low'];

function ActivityText({ activity: { field, from, to } }: { activity: TaskDetail['activities'][number] }) {
  const { space } = useList();
  const status = (name: string | null) => (
    <span className="activity-status"><i style={{ background: space.statuses.find((s) => s.name === name)?.color }} />{name}</span>
  );
  const show = (value: string) => (field.endsWith('Date') ? shortDate(value) : field === 'priority' && PRIORITY_NAMES.includes(value) ? tr(`priority_${PRIORITY_NAMES.indexOf(value) + 1}`) : value);
  if (field.startsWith('custom:')) {
    const name = field.slice('custom:'.length);
    return to ? <>{from ? trv('tm_a_customChanged', { name, from, to }) : trv('tm_a_customSet', { name, to })}</> : <>{trf('tm_a_customCleared', name)}</>;
  }
  switch (field) {
    case 'created': return <>{tr('tm_a_created')}</>;
    case 'description': return <>{tr('tm_a_description')}</>;
    case 'archived': return <>{tr(to ? 'tm_a_archived' : 'tm_a_restored')}</>;
    case 'list': return <>{trv('tm_a_list', { from: from ?? '', to: to ?? '' })}</>;
    case 'waitingOn': return to ? <>{trv('tm_a_waitOn', { to })}</> : <>{trv('tm_a_waitOff', { from: from ?? '' })}</>;
    case 'attachment': return <>{trv('tm_a_attached', { to: to ?? '' })}</>;
    case 'status': return <>{trx('tm_a_status', { from: status(from), to: status(to) })}</>;
    case 'assignees': return to ? <>{trv('tm_a_assigned', { to })}</> : <>{trv('tm_a_unassigned', { from: from ?? '' })}</>;
    case 'tags': return to ? <>{trv('tm_a_tagAdded', { to })}</> : <>{trv('tm_a_tagRemoved', { from: from ?? '' })}</>;
    default:
      if (!to) return <>{trf('tm_a_removed', fieldName(field))}</>;
      return <>{from ? trv('tm_a_changed', { name: fieldName(field), from: show(from), to: show(to) }) : trv('tm_a_set', { name: fieldName(field), to: show(to) })}</>;
  }
}

const clock = (date: Date) => new Intl.DateTimeFormat(currentLocale(), { hour: 'numeric', minute: '2-digit' }).format(date);

const FEED_WIDTH_KEY = 'taskup:feed-width';
const FEED_MIN = 240;
const FEED_DEFAULT = 315;
/** 저장된 댓글 칸 너비. 다른 태스크를 열어도 같은 너비로 연다. */
const storedFeedWidth = () => {
  const saved = Number(localStorage.getItem(FEED_WIDTH_KEY));
  return Number.isFinite(saved) && saved >= FEED_MIN ? saved : FEED_DEFAULT;
};

/** 입력 상자의 여백이나 안내 문구를 눌러도 글을 쓸 수 있게 편집기에 커서를 둔다. */
function focusEditor(e: MouseEvent<HTMLElement>) {
  const target = e.target as Element;
  if (!e.currentTarget.contains(target) || target.closest('button, input, [contenteditable="true"], .bubble')) return;
  e.preventDefault();
  e.currentTarget.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
}

function Feed({ task }: { task: TaskDetail }) {
  const { users, me, canEdit } = useList();
  const [width, setWidth] = useState(storedFeedWidth);
  // 끌어서 너비를 바꾼다. 왼쪽 가장자리를 왼쪽으로 끌수록 넓어지고, 상세 쪽이 최소 360px은 남는다.
  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    const modal = e.currentTarget.closest('.modal-body') as HTMLElement;
    const max = Math.max(FEED_MIN, modal.clientWidth - 360);
    const [startX, startWidth] = [e.clientX, width];
    let latest = startWidth;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      latest = Math.min(max, Math.max(FEED_MIN, Math.round(startWidth + startX - ev.clientX)));
      setWidth(latest);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      localStorage.setItem(FEED_WIDTH_KEY, String(latest));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };
  const send = useSend();
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  usePlace('editing', body || editingId !== null ? 'comment' : null);
  // 설명에서 글을 골라 "Comment"를 누르면, 쓰던 댓글 뒤에 그 글을 인용으로 붙인다.
  useEffect(() => onQuoteComment((text) => setBody((current) => {
    const quote = { type: 'blockquote', content: text.split('\n').map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' })) };
    const kept = current ? (parseDescription(current).content ?? []) : [];
    return JSON.stringify({ type: 'doc', content: [...kept, quote, { type: 'paragraph' }] });
  })), []);
  const items = [
    ...task.activities.map((a) => ({ kind: 'activity' as const, ...a })),
    ...task.comments.map((c) => ({ kind: 'comment' as const, ...c })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const post = async () => {
    if (!body || send.isPending) return;
    await send.mutateAsync(['POST', `tasks/${task.id}/comments`, { body }]).then(() => setBody(''), () => {});
  };
  return (
    <aside className="feed" aria-label={tr('tm_comments')} style={{ width }}>
      <div className="feed-resize" role="separator" aria-orientation="vertical" aria-label={tr('resizeComments')} onPointerDown={startResize} onDoubleClick={() => { setWidth(FEED_DEFAULT); localStorage.removeItem(FEED_WIDTH_KEY); }} />
      <header><b>{tr('tm_comments')}</b><span className="muted">{tr('tm_created')} {shortDate(localDay(new Date(task.createdAt)))}</span></header>
      {/* column-reverse라서 처음 열 때 최신 항목이 보인다. */}
      <div className="feed-scroll">
        <div className="feed-items">
          {items.map((item, i) => {
            const day = localDay(new Date(item.createdAt));
            const newDay = i === 0 || localDay(new Date(items[i - 1].createdAt)) !== day;
            const user = users.find((u) => u.id === item.userId) ?? { id: item.userId, email: '', name: tr('tm_newMember'), color: '#838383' };
            const time = clock(new Date(item.createdAt));
            return (
              <div key={`${item.kind}-${item.id}`}>
                {newDay && <div className="feed-day"><span>{longDate(day)}</span></div>}
                {item.kind === 'activity' ? (
                  <div className="activity"><span><b>{user.id === me.id ? tr('tm_you') : user.name}</b> <ActivityText activity={item} /></span><time>{time}</time></div>
                ) : (
                  <div className="comment">
                    <Avatar user={user} size={32} />
                    <div className="grow">
                      <div className="comment-head">
                        <div className="grow"><b>{user.name}</b> <time>{time}</time>{item.editedAt && <span className="muted"> {tr('tm_edited')}</span>}</div>
                        {canEdit && !task.reactions.some((r) => r.commentId === item.id) && <AddReaction taskId={task.id} commentId={item.id} className="tool on-hover" />}
                        {user.id === me.id && editingId !== item.id && (
                          <>
                            <button className="tool on-hover" aria-label={tr('tm_editComment')} disabled={editingId !== null} onClick={() => setEditingId(item.id)}><Pencil size={13} /></button>
                            <button className="tool on-hover" aria-label={tr('tm_deleteComment')} onClick={() => send.mutate(['DELETE', `comments/${item.id}`])}><Trash2 size={13} /></button>
                          </>
                        )}
                      </div>
                      {editingId === item.id
                        ? <EditComment taskId={task.id} body={item.body} close={() => setEditingId(null)} save={(text) => send.mutateAsync(['PATCH', `comments/${item.id}`, { body: text }])} />
                        : <CommentBody body={item.body} taskId={task.id} />}
                      {task.reactions.some((r) => r.commentId === item.id) && (
                        <div className="reactions">
                          <Reactions reactions={task.reactions} taskId={task.id} commentId={item.id} />
                          {canEdit && <AddReaction taskId={task.id} commentId={item.id} className="reaction" />}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <EditingNote taskId={task.id} field="comment" />
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void post(); }} onMouseDown={focusEditor}>
        <CommentEditor label={tr('tm_writeComment')} placeholder={tr('tm_writeComment')} taskId={task.id} value={body} onChange={setBody} onSubmit={() => void post()} />
        <div><span className="muted">{tr('tm_sendHint')}</span><button className="btn primary" aria-label={tr('tm_sendComment')} disabled={!body}><SendHorizontal size={14} /></button></div>
      </form>
    </aside>
  );
}

function EditComment({ taskId, body, close, save }: { taskId: number; body: string; close: () => void; save: (body: string) => Promise<unknown> }) {
  const [text, setText] = useState(body);
  const [changed, setChanged] = useState(false);
  useEscape(close);
  const submit = () => {
    if (!text) return;
    if (!changed) close();
    else void save(text).then(close, () => {}); // 실패하면 글을 남겨 둔다.
  };
  return (
    <form className="edit-comment" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="comment-edit-box">
        <CommentEditor label={tr('tm_editComment')} taskId={taskId} value={text} onChange={(v) => { setText(v); setChanged(true); }} onSubmit={submit} autoFocus />
      </div>
      <div className="create-actions"><button type="button" className="btn" onClick={close}>{tr('cancel')}</button><button className="btn primary" disabled={!text}>{tr('save')}</button></div>
    </form>
  );
}
