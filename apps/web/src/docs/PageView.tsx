import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock, Copy, Download, Ellipsis, FileText, ImagePlus, MessageSquare, Smile, Star, Trash2, Type } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api, useSend } from '../api';
import { Menu, MenuItem } from '../fields';
import { NameDialog, Popover } from '../ui';
import { PropsPanel } from './cells';
import { useComputedRows } from './compute';
import { newId } from './dbModel';
import { RowLinks } from './RowLinks';
import { DatabaseView } from './Database';
import { DocEditor } from './DocEditor';
import { CommentsPanel, HistoryDialog } from './PageDialogs';
import { docPath, useDocFavorites, useDocPage, useDocTree, type DocPage, type DocRow } from './docsApi';
import { download, safeName, toMarkdown } from './markdown';
import { DocIcon } from './DocIcon';
import { CoverPicker, IconPicker } from './IconCoverPicker';
import { coverBackground } from './templates';

const FONTS = [['sans', 'Default'], ['serif', 'Serif'], ['mono', 'Mono']] as const;

export function PageView({ code, peek = false }: { code: string; peek?: boolean }) {
  const page = useDocPage(code);
  const navigate = useNavigate();
  if (page.isError) return <p className="page-message">This page does not exist, or it is in the trash.</p>;
  if (!page.data) return null;
  // 다른 주소(코드)로 가면 상태를 새로 시작한다.
  return <Loaded key={page.data.id} page={page.data} code={code} navigate={navigate} peek={peek} />;
}

function Loaded({ page, code, navigate, peek }: { page: DocPage; code: string; navigate: (to: string) => void; peek: boolean }) {
  const client = useQueryClient();
  const send = useSend();
  const tree = useDocTree().data ?? [];
  const favorite = (useDocFavorites().data ?? []).includes(page.id);
  const parentDb = useDocPage(page.inDb && page.parentId ? String(page.parentId) : undefined).data;
  const computed = useComputedRows(parentDb?.db ?? null, page.inDb ? [page as unknown as DocRow] : []);
  const rowPage = computed.rows[0] ?? page;
  const [title, setTitle] = useState(page.title);
  const [conflict, setConflict] = useState<DocPage | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [panel, setPanel] = useState<'comments' | null>(null);
  const [dialog, setDialog] = useState<'history' | 'template' | 'rowTemplate' | null>(null);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const rev = useRef(page.rev);
  const pending = useRef<string | null>(null);
  const inFlight = useRef(false);
  const hold = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const titleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const titleDirty = useRef(false);
  const titleFocus = useRef(false);

  const store = (next: DocPage) => client.setQueryData(['docs', 'page', code], next);

  const flush = async () => {
    clearTimeout(timer.current);
    if (pending.current === null || inFlight.current) return;
    const content = pending.current;
    pending.current = null;
    inFlight.current = true;
    setSaved('saving');
    try {
      const next = await api<DocPage>('PATCH', `docs/pages/${page.id}`, { content, rev: rev.current });
      rev.current = next.rev;
      if (pending.current === null) store(next);
      setSaved('saved');
    } catch (e) {
      if (e instanceof ApiError && e.conflict) { pending.current = content; setConflict(e.conflict as unknown as DocPage); } else pending.current = pending.current ?? content;
      setSaved('idle');
    } finally {
      inFlight.current = false;
      hold.current = pending.current !== null;
      if (pending.current !== null && !conflict) timer.current = setTimeout(flush, 800);
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const edit = (content: string) => {
    pending.current = content;
    hold.current = true;
    setSaved('idle');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), 800);
  };

  const saveTitle = () => {
    clearTimeout(titleTimer.current);
    if (!titleDirty.current) return;
    titleDirty.current = false;
    send.mutate(['PATCH', `docs/pages/${page.id}`, { title }]);
  };
  const saveTitleRef = useRef(saveTitle);
  saveTitleRef.current = saveTitle;

  // 떠날 때 못 보낸 글을 보낸다.
  useEffect(() => () => { void flushRef.current(); saveTitleRef.current(); }, []);
  // 남이 바꾼 제목은 내가 고치는 중이 아닐 때만 반영한다. 서버가 낸 새 판은 내가 보낸 글이 없을 때만 받는다.
  useEffect(() => { if (!titleFocus.current && !titleDirty.current) setTitle(page.title); }, [page.title]);
  useEffect(() => { if (pending.current === null && !inFlight.current) rev.current = page.rev; }, [page.rev]);

  const patch = (body: Record<string, unknown>) => send.mutate(['PATCH', `docs/pages/${page.id}`, body]);
  const trash = () => send.mutate(['DELETE', `docs/pages/${page.id}`], { onSuccess: () => navigate(page.parentId && !page.inDb ? `/docs/${tree.find((p) => p.id === page.parentId)?.code ?? ''}` : page.inDb && parentDb ? docPath(parentDb) : '/docs') });
  const duplicate = () => send.mutate(['POST', `docs/pages/${page.id}/duplicate`], { onSuccess: (p: DocPage) => navigate(docPath(p)) });
  const toggleFavorite = () => send.mutate([favorite ? 'DELETE' : 'PUT', `docs/pages/${page.id}/favorite`]);

  const crumbs: { code: string; title: string; icon: string }[] = [];
  for (let at = page.parentId ? tree.find((p) => p.id === page.parentId) : undefined; at; at = at.parentId ? tree.find((p) => p.id === at!.parentId) : undefined) crumbs.unshift(at);
  if (page.inDb && parentDb) {
    for (let at = parentDb.parentId ? tree.find((p) => p.id === parentDb.parentId) : undefined; at; at = at.parentId ? tree.find((p) => p.id === at!.parentId) : undefined) crumbs.unshift(at);
    crumbs.push(parentDb);
  }
  const cover = coverBackground(page.cover);
  const wide = page.fullWidth || page.kind === 'database';

  return (
    <div className="doc-scroll">
      <div className="doc-top">
        <div className="doc-crumbs" style={peek ? { visibility: 'hidden' } : undefined}>
          {crumbs.map((c) => <span key={c.code} className="crumb"><Link to={`/docs/${c.code}`}><DocIcon icon={c.icon} fallback="📄" /> {c.title || 'Untitled'}</Link><ChevronRight size={12} /></span>)}
          <span className="crumb here"><DocIcon icon={page.icon} fallback="📄" /> {page.title || 'Untitled'}</span>
        </div>
        <span className="doc-saved muted" role="status">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</span>
        <button className="btn icon" aria-label="Comments" title="Comments" onClick={() => setPanel(panel ? null : 'comments')}><MessageSquare size={15} /></button>
        <button className="btn icon" aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'} title="Favorite" onClick={toggleFavorite}><Star size={15} fill={favorite ? 'currentColor' : 'none'} /></button>
        <Popover label="Page menu" className="btn icon" button={<Ellipsis size={16} />} width={230}>
          {(close) => (
            <Menu>
              {page.kind === 'page' && !page.inDb && <MenuItem selected={page.fullWidth} onClick={() => { close(); patch({ fullWidth: !page.fullWidth }); }}>Full width</MenuItem>}
              <div className="menu-title">Font</div>
              {FONTS.map(([id, name]) => <MenuItem key={id} selected={page.font === id} onClick={() => { close(); patch({ font: id }); }}><Type size={14} /> {name}</MenuItem>)}
              <MenuItem onClick={() => { close(); duplicate(); }}><Copy size={14} /> Duplicate</MenuItem>
              <MenuItem onClick={() => { close(); setDialog('history'); }}><Clock size={14} /> Version history</MenuItem>
              {page.kind === 'page' && <MenuItem onClick={() => { close(); download(`${safeName(page.title)}.md`, `# ${page.title || 'Untitled'}\n\n${toMarkdown(page.content)}`, 'text/markdown'); }}><Download size={14} /> Export as Markdown</MenuItem>}
              {page.kind === 'page' && !page.inDb && <MenuItem onClick={() => { close(); setDialog('template'); }}><FileText size={14} /> Save as template</MenuItem>}
              {page.inDb && parentDb?.db && <MenuItem onClick={() => { close(); setDialog('rowTemplate'); }}><FileText size={14} /> Save as database template</MenuItem>}
              <MenuItem onClick={() => { close(); trash(); }}><Trash2 size={14} /> Move to trash</MenuItem>
            </Menu>
          )}
        </Popover>
      </div>
      <div className="doc-layout">
        <div className={`doc-main font-${page.font}`}>
          {cover && (
            <div className="doc-cover" style={{ background: cover }}>
              <div className="cover-tools">
                <CoverPicker pageId={page.id} label="Change cover" hasCover className="cover-btn" button="Change cover" onPick={(c) => patch({ cover: c })} />
                <button onClick={() => patch({ cover: '' })}>Remove</button>
              </div>
            </div>
          )}
          <div className={`doc-page${wide ? ' wide' : ''}${cover ? ' has-cover' : ''}${page.icon ? ' has-icon' : ''}`}>
            {(!page.icon || !cover) && (
              <div className="doc-head-tools">
                {!page.icon && <IconPicker pageId={page.id} label="Add icon" hasIcon={false} button={<><Smile size={14} /> Add icon</>} onPick={(i) => patch({ icon: i })} />}
                {!cover && <CoverPicker pageId={page.id} label="Add cover" hasCover={false} button={<><ImagePlus size={14} /> Add cover</>} onPick={(c) => patch({ cover: c })} />}
              </div>
            )}
            {page.icon && <IconPicker pageId={page.id} label="Change icon" hasIcon className="doc-icon" button={<DocIcon icon={page.icon} />} onPick={(i) => patch({ icon: i })} />}
            <input
              className="doc-title" aria-label="Page title" placeholder="Untitled" maxLength={200} value={title}
              onFocus={() => { titleFocus.current = true; }}
              onChange={(e) => { setTitle(e.target.value); titleDirty.current = true; clearTimeout(titleTimer.current); titleTimer.current = setTimeout(() => saveTitleRef.current(), 600); }}
              onBlur={() => { titleFocus.current = false; saveTitle(); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); (document.querySelector('.doc-body') as HTMLElement | null)?.focus(); } }}
            />
            {conflict && (
              <div className="doc-conflict" role="alert">
                <span className="grow">Someone else changed this page while you were editing.</span>
                <button className="btn" onClick={() => { pending.current = null; hold.current = false; rev.current = conflict.rev; store(conflict); setConflict(null); setResetKey((k) => k + 1); }}>Load theirs</button>
                <button className="btn primary" onClick={() => { rev.current = conflict.rev; setConflict(null); void flush(); }}>Keep mine</button>
              </div>
            )}
            {page.inDb && parentDb?.db && <><PropsPanel row={rowPage} db={parentDb.db} errors={computed.errors.get(page.id)} /><RowLinks row={page} dbId={parentDb.id} /></>}
            {page.kind === 'database'
              ? <DatabaseView page={page} />
              : <DocEditor key={resetKey} pageId={page.id} value={page.content} hold={hold} onChange={edit} />}
          </div>
        </div>
        {panel === 'comments' && <CommentsPanel pageId={page.id} close={() => setPanel(null)} />}
      </div>
      {dialog === 'history' && <HistoryDialog page={page} flush={flush} close={() => setDialog(null)} />}
      {dialog === 'rowTemplate' && parentDb?.db && (
        <NameDialog title="Save as database template" initial={page.title} close={() => setDialog(null)} submit={(name) => {
          const { _parent: _p, _deps: _d, ...props } = page.props;
          send.mutate(['PATCH', `docs/pages/${parentDb.id}`, { db: { ...parentDb.db, templates: [...(parentDb.db!.templates ?? []), { id: newId(), name, title: page.title, props, content: page.content }] } }]);
        }} />
      )}
      {dialog === 'template' && <NameDialog title="Save as template" initial={page.title} close={() => setDialog(null)} submit={(name) => send.mutate(['POST', 'docs/templates', { name, pageId: page.id }])} />}
    </div>
  );
}
