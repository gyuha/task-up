import {
  History,
  LayoutTemplate,
  Lock,
  Maximize2,
  MoreHorizontal,
  PanelLeftOpen,
  Redo2,
  Star,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HistoryModal, SearchModal, TemplatesModal, TrashModal } from './docs/Modals';
import { PageIcon } from './docs/IconCoverPicker';
import { PageCanvas } from './docs/PageCanvas';
import { Sidebar } from './docs/Sidebar';
import { DocsProvider, useDocs } from './docs/store';
import { createBlock, type OffidiaPage } from './docs/types';
import './docs/offidia.css';

function DocsWorkspace() {
  const {
    doc,
    activePage,
    peekPageId,
    setActivePageId,
    setPeekPageId,
    saveState,
    ready,
    theme,
    sidebarOpen,
    setSidebarOpen,
    undo,
    redo,
    updatePage,
    trashPage,
    saveTemplate,
    addPage,
    importJsonDoc,
    t,
  } = useDocs();

  const [searchOpen, setSearchOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Global Ctrl+P / Cmd+P search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const crumbs = useMemo(() => {
    const list: OffidiaPage[] = [];
    let cur = activePage;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      list.unshift(cur);
      cur = cur.parent ? doc.pages.find((p) => p.id === cur!.parent) : undefined;
    }
    return list;
  }, [doc.pages, activePage]);

  const peekPage = peekPageId ? doc.pages.find((p) => p.id === peekPageId) : undefined;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title || 'offidia-docs'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileImport = async (file: File) => {
    const text = await file.text();
    if (file.name.endsWith('.json')) {
      if (!importJsonDoc(text)) alert('Invalid Offidia JSON file.');
      return;
    }
    // Markdown import: create a new page with lines as blocks
    const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
    const blocks = text.split(/\r?\n/).map((line) => {
      if (line.startsWith('### ')) return createBlock('h3', { html: line.slice(4) });
      if (line.startsWith('## ')) return createBlock('h2', { html: line.slice(3) });
      if (line.startsWith('# ')) return createBlock('h1', { html: line.slice(2) });
      if (line.startsWith('- [x] ')) return createBlock('todo', { html: line.slice(6), checked: true });
      if (line.startsWith('- [ ] ')) return createBlock('todo', { html: line.slice(6), checked: false });
      if (line.startsWith('- ') || line.startsWith('* ')) return createBlock('bullet', { html: line.slice(2) });
      if (line.startsWith('> ')) return createBlock('quote', { html: line.slice(2) });
      if (line.trim() === '---') return createBlock('divider');
      return createBlock('p', { html: line });
    });
    const page = addPage(null, { title, icon: '📝' });
    updatePage(page.id, (p) => { p.blocks = blocks.length ? blocks : [createBlock('p')]; });
  };

  return (
    <div className="offidia-root" data-theme={theme}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.md,.markdown,.txt"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFileImport(f);
          e.target.value = '';
        }}
      />

      {sidebarOpen && (
        <Sidebar
          onOpenSearch={() => setSearchOpen(true)}
          onOpenTrash={() => setTrashOpen(true)}
          onOpenTemplates={() => setTemplatesOpen(true)}
          onExportJson={handleExportJson}
          onImportFile={() => fileInputRef.current?.click()}
        />
      )}

      <div className="of-main">
        {/* Topbar */}
        <header className="of-topbar">
          {!sidebarOpen && (
            <button className="of-icon-btn" title="Show sidebar" onClick={() => setSidebarOpen(true)}>
              <PanelLeftOpen size={16} />
            </button>
          )}
          <div className="of-crumbs">
            {crumbs.map((c, i) => (
              <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {i > 0 && <span style={{ color: 'var(--faint)' }}>/</span>}
                <button className="of-crumb" onClick={() => setActivePageId(c.id)}>
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {c.icon ? <PageIcon icon={c.icon} size={14} /> : '📄'}
                  </span>
                  <span>{c.title || t('untitled')}</span>
                </button>
              </span>
            ))}
          </div>

          <span className={`of-status ${saveState}`}>
            <span className="dot" />
            <span>{saveState === 'saving' ? t('saving') : saveState === 'error' ? t('saveError') : t('saved')}</span>
          </span>

          <button className="of-icon-btn" title="Undo" onClick={undo}><Undo2 size={15} /></button>
          <button className="of-icon-btn" title="Redo" onClick={redo}><Redo2 size={15} /></button>

          {activePage && (
            <>
              <button
                className={`of-tb-btn${activePage.fav != null ? ' fav-on' : ''}`}
                title="Toggle favorite"
                onClick={() => updatePage(activePage.id, (p) => { p.fav = p.fav != null ? undefined : Date.now(); })}
              >
                <Star size={15} fill={activePage.fav != null ? 'currentColor' : 'none'} />
              </button>
              <button className="of-icon-btn" title="Page options" onClick={() => setPageMenuOpen((v) => !v)}>
                <MoreHorizontal size={16} />
              </button>
            </>
          )}
        </header>

        {/* Page Menu Popover */}
        {pageMenuOpen && activePage && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setPageMenuOpen(false)} />
            <div className="of-popover" style={{ right: 14, top: 44, width: 240 }}>
              <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{t('style')}</div>
              <div style={{ display: 'flex', gap: 4, padding: '4px 6px' }}>
                {(['sans', 'serif', 'mono'] as const).map((f) => (
                  <button
                    key={f}
                    className="of-tb-btn"
                    style={{
                      flex: 1,
                      justifyContent: 'center',
                      border: '1px solid var(--line)',
                      background: (activePage.font ?? 'sans') === f ? 'var(--active)' : 'transparent',
                    }}
                    onClick={() => updatePage(activePage.id, (p) => { p.font = f; })}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                className="of-menu-item"
                onClick={() => updatePage(activePage.id, (p) => { p.smallText = !p.smallText; })}
              >
                <span>{t('smallText')}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{activePage.smallText ? t('on') : t('off')}</span>
              </button>
              <button
                className="of-menu-item"
                onClick={() => updatePage(activePage.id, (p) => { p.fullWidth = !p.fullWidth; })}
              >
                <span>{t('fullWidth')}</span>
                <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{activePage.fullWidth ? t('on') : t('off')}</span>
              </button>
              <button
                className="of-menu-item"
                onClick={() => updatePage(activePage.id, (p) => { p.locked = !p.locked; })}
              >
                {activePage.locked ? <Unlock size={14} /> : <Lock size={14} />}
                <span>{activePage.locked ? t('unlockPage') : t('lockPage')}</span>
              </button>
              <div className="of-menu-sep" />
              <button
                className="of-menu-item"
                onClick={() => { setHistoryOpen(true); setPageMenuOpen(false); }}
              >
                <History size={14} /> {t('versionHistory')}
              </button>
              <button
                className="of-menu-item"
                onClick={() => { saveTemplate(activePage.id); setPageMenuOpen(false); }}
              >
                <LayoutTemplate size={14} /> {t('saveAsTemplate')}
              </button>
              <div className="of-menu-sep" />
              <button
                className="of-menu-item danger"
                onClick={() => { trashPage(activePage.id); setPageMenuOpen(false); }}
              >
                <Trash2 size={14} /> {t('moveToTrash')}
              </button>
            </div>
          </>
        )}

        {/* Active Page Scroller */}
        <div className="of-scroller">
          {ready && activePage && <PageCanvas key={activePage.id} page={activePage} />}
        </div>

        {/* Side Peek Drawer */}
        {peekPage && (
          <div className="of-peek">
            <div className="of-peek-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  className="of-icon-btn"
                  title="Open as full page"
                  onClick={() => { setActivePageId(peekPage.id); setPeekPageId(null); }}
                >
                  <Maximize2 size={14} />
                </button>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{peekPage.title || t('untitled')}</span>
              </div>
              <button className="of-icon-btn" title="Close peek" onClick={() => setPeekPageId(null)}>
                <X size={15} />
              </button>
            </div>
            <div className="of-scroller">
              <PageCanvas page={peekPage} compact />
            </div>
          </div>
        )}
      </div>

      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
      {trashOpen && <TrashModal onClose={() => setTrashOpen(false)} />}
      {templatesOpen && <TemplatesModal onClose={() => setTemplatesOpen(false)} />}
      {historyOpen && activePage && <HistoryModal pageId={activePage.id} onClose={() => setHistoryOpen(false)} />}
    </div>
  );
}

export function DocsPage() {
  return (
    <DocsProvider>
      <DocsWorkspace />
    </DocsProvider>
  );
}
