import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDocs } from './store';
import { stripHtml } from './types';

export function SearchModal({ onClose }: { onClose: () => void }) {
  const { doc, setActivePageId, t } = useDocs();
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return doc.pages
      .map((p) => {
        const title = p.title || t('untitled');
        const body = p.blocks.map((b) => stripHtml(b.html || b.text || '')).join(' ');
        const propsText = p.props ? Object.values(p.props).map(String).join(' ') : '';
        const haystack = `${title} ${body} ${propsText}`.toLowerCase();
        if (q && !haystack.includes(q)) return null;
        return { page: p, snippet: body.slice(0, 110) };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 30);
  }, [doc.pages, query]);

  useEffect(() => { setIdx(0); }, [query]);

  return (
    <div className="of-modal-backdrop" onClick={onClose}>
      <div className="of-modal" onClick={(e) => e.stopPropagation()}>
        <div className="of-modal-head" style={{ gap: 8 }}>
          <Search size={16} color="var(--muted)" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
              if (e.key === 'Enter' && results[idx]) {
                setActivePageId(results[idx].page.id);
                onClose();
              }
            }}
            placeholder={t('searchPh')}
            style={{ flex: 1, border: 0, outline: 'none', background: 'transparent', color: 'var(--fg)', fontSize: 14 }}
          />
          <button className="of-icon-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="of-modal-body" style={{ padding: 8 }}>
          {results.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>{t('noResults')}</div>
          ) : (
            results.map((r, i) => (
              <button
                key={r.page.id}
                className={`of-menu-item${i === idx ? ' sel' : ''}`}
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '8px 10px' }}
                onClick={() => { setActivePageId(r.page.id); onClose(); }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
                  <span>{r.page.icon || '📄'}</span>
                  <span>{r.page.title || t('untitled')}</span>
                </div>
                {r.snippet && (
                  <div style={{ fontSize: 11, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%' }}>
                    {r.snippet}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function TrashModal({ onClose }: { onClose: () => void }) {
  const { doc, restoreTrash, purgeTrash, emptyTrash, t } = useDocs();
  return (
    <div className="of-modal-backdrop" onClick={onClose}>
      <div className="of-modal" onClick={(e) => e.stopPropagation()}>
        <div className="of-modal-head">
          <span>{t('trash')} ({doc.trash.length})</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {doc.trash.length > 0 && (
              <button className="of-tb-btn" style={{ color: 'var(--danger)' }} onClick={emptyTrash}>{t('emptyTrash')}</button>
            )}
            <button className="of-icon-btn" onClick={onClose}><X size={16} /></button>
          </div>
        </div>
        <div className="of-modal-body">
          {doc.trash.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>{t('trashEmpty')}</div>
          ) : (
            doc.trash.map((entry) => {
              const root = entry.pages.find((p) => p.id === entry.root) ?? entry.pages[0];
              return (
                <div key={entry.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 4px', borderBottom: '1px solid var(--line)' }}>
                  <span>{root?.icon || '📄'}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{root?.title || t('untitled')}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {entry.pages.length} {t('pagesUnit')} · {new Date(entry.at).toLocaleString()}
                    </div>
                  </div>
                  <button className="of-tb-btn" onClick={() => restoreTrash(entry.id)}><RotateCcw size={13} /> {t('restore')}</button>
                  <button className="of-icon-btn" style={{ color: 'var(--danger)' }} onClick={() => purgeTrash(entry.id)}><Trash2 size={14} /></button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function TemplatesModal({ onClose }: { onClose: () => void }) {
  const { doc, applyTemplate, deleteTemplate, t } = useDocs();
  return (
    <div className="of-modal-backdrop" onClick={onClose}>
      <div className="of-modal" onClick={(e) => e.stopPropagation()}>
        <div className="of-modal-head">
          <span>{t('templates')} ({doc.templates.length})</span>
          <button className="of-icon-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="of-modal-body">
          {doc.templates.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
              {t('noTemplates')}
            </div>
          ) : (
            doc.templates.map((tpl) => (
              <div key={tpl.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 4px', borderBottom: '1px solid var(--line)' }}>
                <span>{tpl.icon || '📄'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>{tpl.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tpl.blocks.length} {t('blocksUnit')}</div>
                </div>
                <button className="of-tb-btn" onClick={() => { applyTemplate(tpl.id, null); onClose(); }}>{t('use')}</button>
                <button className="of-icon-btn" style={{ color: 'var(--danger)' }} onClick={() => deleteTemplate(tpl.id)}><Trash2 size={14} /></button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function HistoryModal({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const { doc, saveSnapshot, restoreSnapshot, t } = useDocs();
  const entries = doc.history.filter((h) => h.page === pageId);
  return (
    <div className="of-modal-backdrop" onClick={onClose}>
      <div className="of-modal" onClick={(e) => e.stopPropagation()}>
        <div className="of-modal-head">
          <span>{t('versionHistory')}</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button className="of-tb-btn" onClick={() => saveSnapshot(pageId)}>{t('saveSnapshot')}</button>
            <button className="of-icon-btn" onClick={onClose}><X size={16} /></button>
          </div>
        </div>
        <div className="of-modal-body">
          {entries.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>{t('noHistory')}</div>
          ) : (
            entries.map((h) => (
              <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 4px', borderBottom: '1px solid var(--line)' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>{h.title || t('untitled')}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {new Date(h.at).toLocaleString()} · {h.blocks.length} {t('blocksUnit')}
                  </div>
                </div>
                <button className="of-tb-btn" onClick={() => { restoreSnapshot(h.id); onClose(); }}><RotateCcw size={13} /> {t('restore')}</button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
