import { Image as ImageIcon, Smile } from 'lucide-react';
import { useState } from 'react';
import { BlockEditor } from './BlockEditor';
import { DatabaseView } from './DatabaseView';
import { CoverPicker, IconPicker, PageIcon, resolveCoverStyle } from './IconCoverPicker';
import { useDocs } from './store';
import { SyncedInput } from './Synced';
import type { OffidiaPage } from './types';

export function PageCanvas({ page, compact = false }: { page: OffidiaPage; compact?: boolean }) {
  const { doc, collab, updatePage, t } = useDocs();
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);

  const parentDb = page.parent ? doc.pages.find((p) => p.id === page.parent && p.db) : undefined;
  const coverStyle = resolveCoverStyle(page.cover);

  const pageClass = [
    'of-page',
    page.fullWidth && !compact ? 'full-width' : '',
    page.smallText ? 'small-text' : '',
    page.font === 'serif' ? 'font-serif' : page.font === 'mono' ? 'font-mono' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div>
      {page.cover && (
        <div className="of-cover" style={{ ...coverStyle, height: compact ? 130 : 190 }}>
          {!page.locked && (
            <div className="of-cover-actions">
              <button className="of-cover-btn" onClick={() => { setShowIconPicker(false); setShowCoverPicker((v) => !v); }}>
                {t('changeCover')}
              </button>
              <button className="of-cover-btn" onClick={() => updatePage(page.id, (p) => { p.cover = undefined; })}>
                {t('remove')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className={pageClass} style={compact ? { padding: '24px 32px 120px', maxWidth: '100%' } : undefined}>
        <div className="of-page-head">
          {page.icon && (
            <div
              className={`of-page-icon${page.cover ? ' over-cover' : ''}`}
              onClick={() => {
                if (page.locked) return;
                setShowCoverPicker(false);
                setShowIconPicker((v) => !v);
              }}
              title="Change icon"
            >
              <PageIcon icon={page.icon} size={58} />
            </div>
          )}

          {!page.locked && (
            <div className="of-page-tools">
              {!page.icon && (
                <button
                  onClick={() => {
                    setShowCoverPicker(false);
                    setShowIconPicker((v) => !v);
                  }}
                >
                  <Smile size={14} /> {t('addIcon')}
                </button>
              )}
              {!page.cover && (
                <button
                  onClick={() => {
                    setShowIconPicker(false);
                    setShowCoverPicker((v) => !v);
                  }}
                >
                  <ImageIcon size={14} /> {t('addCover')}
                </button>
              )}
            </div>
          )}

          {showIconPicker && (
            <IconPicker
              current={page.icon}
              onSelect={(icon) => updatePage(page.id, (p) => { p.icon = icon; })}
              onClose={() => setShowIconPicker(false)}
            />
          )}

          {showCoverPicker && (
            <CoverPicker
              current={page.cover}
              onSelect={(cover) => updatePage(page.id, (p) => { p.cover = cover; })}
              onClose={() => setShowCoverPicker(false)}
            />
          )}

          <SyncedInput
            className="of-page-title"
            text={collab.textAt(page.id, 'title')}
            value={page.title}
            readOnly={!!page.locked}
            placeholder={t('untitled')}
            onValue={(title) => updatePage(page.id, (p) => { p.title = title; }, false)}
          />

          {/* Database row properties if this page is a row inside a database */}
          {parentDb?.db && (
            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '6px 12px', padding: '10px 0 14px', borderBottom: '1px solid var(--line)', marginBottom: 14, fontSize: 12.5 }}>
              {parentDb.db.props.filter((pr) => pr.type !== 'title').map((pr) => {
                const val = page.props?.[pr.id];
                return (
                  <div key={pr.id} style={{ display: 'contents' }}>
                    <div style={{ color: 'var(--muted)', display: 'flex', alignItems: 'center' }}>{pr.name}</div>
                    <div>
                      {pr.type === 'select' || pr.type === 'status' ? (
                        <select
                          value={String(val ?? '')}
                          onChange={(e) => updatePage(page.id, (p) => { p.props = { ...(p.props ?? {}), [pr.id]: e.target.value }; })}
                          style={{ padding: '3px 8px', border: '1px solid var(--line)', borderRadius: 5, background: 'var(--bg)', color: 'var(--fg)' }}
                        >
                          <option value="">{t('empty')}</option>
                          {pr.options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                        </select>
                      ) : pr.type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          checked={!!val}
                          onChange={(e) => updatePage(page.id, (p) => { p.props = { ...(p.props ?? {}), [pr.id]: e.target.checked }; })}
                        />
                      ) : (
                        <input
                          type={pr.type === 'date' ? 'date' : pr.type === 'number' ? 'number' : 'text'}
                          value={String(val ?? '')}
                          placeholder={t('empty')}
                          onChange={(e) => updatePage(page.id, (p) => { p.props = { ...(p.props ?? {}), [pr.id]: e.target.value }; }, false)}
                          style={{ border: 0, outline: 'none', background: 'transparent', color: 'var(--fg)', width: '100%' }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {page.db && <DatabaseView dbId={page.id} />}
        <BlockEditor page={page} readOnly={!!page.locked} />
      </div>
    </div>
  );
}
