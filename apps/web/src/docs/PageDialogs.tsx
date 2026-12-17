import { Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, useSend, useUsers } from '../api';
import { Avatar, Dialog } from '../ui';
import { DocEditor } from './DocEditor';
import { useDocComments, useDocVersions, type DocComment, type DocPage, type DocVersion } from './docsApi';
import { useMe } from '../api';
import { useQuery } from '@tanstack/react-query';

const when = (iso: string) => new Date(iso).toLocaleString();

export function CommentsPanel({ pageId, close }: { pageId: number; close: () => void }) {
  const comments = useDocComments(pageId).data ?? [];
  const send = useSend();
  const users = useUsers().data ?? [];
  const me = useMe().data;
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [reply, setReply] = useState('');
  const [fresh, setFresh] = useState(0);
  const roots = comments.filter((c) => !c.parentId);
  const post = (body: string, parentId: number | null, done: () => void) => {
    if (!body) return;
    send.mutate(['POST', `docs/pages/${pageId}/comments`, { body, parentId }], { onSuccess: done });
  };
  const item = (c: DocComment) => {
    const author = users.find((u) => u.id === c.userId);
    return (
      <div key={c.id} className={`doc-comment${c.resolved ? ' resolved' : ''}`}>
        <div className="doc-comment-head">
          {author && <Avatar user={author} size={20} />}<b>{author?.name ?? 'Someone'}</b><span className="muted">{when(c.createdAt)}</span>
          <span className="grow" />
          {!c.parentId && <button className="side-action" aria-label={c.resolved ? 'Reopen' : 'Resolve'} title={c.resolved ? 'Reopen' : 'Resolve'} onClick={() => send.mutate(['PATCH', `docs/comments/${c.id}`, { resolved: !c.resolved }])}><Check size={14} /></button>}
          {(c.userId === me?.id || me?.role === 'admin') && <button className="side-action" aria-label="Delete comment" title="Delete" onClick={() => send.mutate(['DELETE', `docs/comments/${c.id}`])}><Trash2 size={14} /></button>}
        </div>
        <DocEditor pageId={pageId} value={c.body} editable={false} className="doc-comment-body rich" label="Comment" />
      </div>
    );
  };
  return (
    <aside className="doc-panel" aria-label="Comments">
      <div className="doc-panel-head"><b className="grow">Comments</b><button className="btn" onClick={close}>Close</button></div>
      <div className="doc-panel-list">
        {roots.length === 0 && <p className="muted">No comments yet.</p>}
        {roots.map((c) => (
          <div key={c.id} className="doc-thread">
            {item(c)}
            {comments.filter((r) => r.parentId === c.id).map(item)}
            {replyTo === c.id
              ? (
                <div className="doc-compose">
                  <DocEditor pageId={pageId} value={reply} onChange={setReply} autoFocus label="Reply" className="comment-input rich" placeholder="Reply…" onSubmit={() => post(reply, c.id, () => { setReply(''); setReplyTo(null); })} />
                  <div className="dialog-actions"><button className="btn" onClick={() => setReplyTo(null)}>Cancel</button><button className="btn primary" disabled={!reply} onClick={() => post(reply, c.id, () => { setReply(''); setReplyTo(null); })}>Reply</button></div>
                </div>
              )
              : <button className="link" onClick={() => { setReplyTo(c.id); setReply(''); }}>Reply</button>}
          </div>
        ))}
      </div>
      <div className="doc-compose">
        <DocEditor key={fresh} pageId={pageId} value={draft} onChange={setDraft} label="New comment" className="comment-input rich" placeholder="Write a comment…" onSubmit={() => post(draft, null, () => { setDraft(''); setFresh((n) => n + 1); })} />
        <div className="dialog-actions"><button className="btn primary" disabled={!draft} onClick={() => post(draft, null, () => { setDraft(''); setFresh((n) => n + 1); })}>Comment</button></div>
      </div>
    </aside>
  );
}

export function HistoryDialog({ page, flush, close }: { page: DocPage; flush: () => Promise<void>; close: () => void }) {
  const versions = useDocVersions(page.id).data ?? [];
  const send = useSend();
  const [picked, setPicked] = useState<number | null>(null);
  const preview = useQuery({ queryKey: ['docs', 'version', page.id, picked], queryFn: () => api<DocVersion & { content: string }>('GET', `docs/pages/${page.id}/versions/${picked}`), enabled: picked !== null });
  return (
    <Dialog title="Version history" close={close}>
      <div className="doc-history">
        <div className="doc-history-list">
          {versions.length === 0 && <p className="muted">No versions yet. Versions are saved automatically as you edit.</p>}
          {versions.map((v) => (
            <button key={v.id} className={`menu-item${picked === v.id ? ' selected' : ''}`} onClick={() => setPicked(v.id)}>{when(v.createdAt)}<span className="muted ellipsis"> {v.title}</span></button>
          ))}
        </div>
        <div className="doc-history-preview">
          {preview.data ? <DocEditor key={preview.data.id} pageId={page.id} value={preview.data.content} editable={false} className="doc-comment-body rich" label="Version preview" /> : <p className="muted">Select a version to preview it.</p>}
        </div>
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={async () => { await flush(); send.mutate(['POST', `docs/pages/${page.id}/versions`]); }}>Save version now</button>
        <button className="btn" onClick={close}>Close</button>
        <button className="btn primary" disabled={picked === null} onClick={() => { send.mutate(['POST', `docs/pages/${page.id}/versions/${picked}/restore`], { onSuccess: close }); }}>Restore</button>
      </div>
    </Dialog>
  );
}
