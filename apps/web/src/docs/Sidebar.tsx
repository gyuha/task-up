import {
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FilePlus,
  FileText,
  LayoutTemplate,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  Plus,
  Search,
  Star,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageIcon } from './IconCoverPicker';
import { useDocs } from './store';
import type { OffidiaPage } from './types';

interface SidebarProps {
  onOpenSearch: () => void;
  onOpenTrash: () => void;
  onOpenTemplates: () => void;
  onExportJson: () => void;
  onImportFile: () => void;
}

export function Sidebar({
  onOpenSearch,
  onOpenTrash,
  onOpenTemplates,
  onExportJson,
  onImportFile,
}: SidebarProps) {
  const {
    doc,
    activePageId,
    setActivePageId,
    addPage,
    duplicatePage,
    trashPage,
    updatePage,
    theme,
    toggleTheme,
    t,
    setSidebarOpen,
  } = useDocs();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({ p_home: true });
  const [menuFor, setMenuFor] = useState<{ id: string; x: number; y: number } | null>(null);

  const dbIds = useMemo(() => new Set(doc.pages.filter((p) => p.db).map((p) => p.id)), [doc.pages]);

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, OffidiaPage[]>();
    for (const p of doc.pages) {
      // Hide database rows from the main sidebar tree (they live inside their database)
      if (p.parent && dbIds.has(p.parent)) continue;
      const key = p.parent && doc.pages.some((x) => x.id === p.parent) ? p.parent : null;
      const list = map.get(key) ?? [];
      list.push(p);
      map.set(key, list);
    }
    return map;
  }, [doc.pages, dbIds]);

  const favorites = useMemo(
    () => doc.pages.filter((p) => p.fav != null).sort((a, b) => (a.fav ?? 0) - (b.fav ?? 0)),
    [doc.pages],
  );

  const renderTree = (parentId: string | null, depth: number) => {
    const list = childrenMap.get(parentId) ?? [];
    return list.map((page) => {
      const kids = childrenMap.get(page.id) ?? [];
      const isOpen = !!expanded[page.id];
      const isActive = page.id === activePageId;
      return (
        <div key={page.id}>
          <div
            className={`of-side-row${isActive ? ' active' : ''}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            onClick={() => setActivePageId(page.id)}
          >
            <button
              className="of-icon-btn"
              style={{ width: 18, height: 18, visibility: kids.length ? 'visible' : 'hidden' }}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => ({ ...prev, [page.id]: !prev[page.id] }));
              }}
              aria-label="Toggle subpages"
            >
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            <span style={{ display: 'inline-flex', alignItems: 'center' }}>
              {page.icon ? <PageIcon icon={page.icon} size={15} /> : page.db ? <Database size={14} /> : <FileText size={14} />}
            </span>
            <span className="of-row-title">{page.title || t('untitled')}</span>
            <span className="of-row-acts" onClick={(e) => e.stopPropagation()}>
              <button
                className="of-icon-btn"
                title="Add subpage"
                onClick={() => {
                  setExpanded((prev) => ({ ...prev, [page.id]: true }));
                  addPage(page.id);
                }}
              >
                <Plus size={13} />
              </button>
              <button
                className="of-icon-btn"
                title="Page actions"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenuFor({ id: page.id, x: r.right + 4, y: r.top });
                }}
              >
                <MoreHorizontal size={13} />
              </button>
            </span>
          </div>
          {isOpen && kids.length > 0 && renderTree(page.id, depth + 1)}
        </div>
      );
    });
  };

  const menuPage = menuFor ? doc.pages.find((p) => p.id === menuFor.id) : null;

  return (
    <aside className="of-sidebar">
      <div className="of-side-head">
        <span>{doc.icon || '📒'}</span>
        <span className="of-ws-title">{doc.title || 'Docs'}</span>
        <button className="of-icon-btn" title="Hide sidebar" onClick={() => setSidebarOpen(false)}>
          <PanelLeftClose size={15} />
        </button>
      </div>

      <div className="of-side-quick">
        <button className="of-side-row" onClick={onOpenSearch}>
          <Search size={14} />
          <span className="of-row-title">{t('search')}</span>
          <span style={{ fontSize: 11, color: 'var(--faint)' }}>⌘P</span>
        </button>
        <button className="of-side-row" onClick={() => addPage(null)}>
          <FilePlus size={14} />
          <span className="of-row-title">{t('newPage')}</span>
        </button>
        <button className="of-side-row" onClick={() => addPage(null, { title: t('newDb'), icon: '📊', isDb: true })}>
          <Database size={14} />
          <span className="of-row-title">{t('newDb')}</span>
        </button>
      </div>

      <div className="of-side-scroll">
        {favorites.length > 0 && (
          <>
            <div className="of-side-sec">
              <span>{t('favorites')}</span>
            </div>
            {favorites.map((p) => (
              <div
                key={`fav-${p.id}`}
                className={`of-side-row${p.id === activePageId ? ' active' : ''}`}
                onClick={() => setActivePageId(p.id)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                  {p.icon ? <PageIcon icon={p.icon} size={14} /> : '📄'}
                </span>
                <span className="of-row-title">{p.title || t('untitled')}</span>
              </div>
            ))}
          </>
        )}

        <div className="of-side-sec">
          <span>{t('pages')}</span>
          <button className="of-icon-btn" title={t('newPage')} onClick={() => addPage(null)}>
            <Plus size={13} />
          </button>
        </div>
        {renderTree(null, 0)}
      </div>

      <div className="of-side-foot">
        <button className="of-side-row" onClick={onOpenTemplates}>
          <LayoutTemplate size={14} />
          <span className="of-row-title">{t('templates')} ({doc.templates.length})</span>
        </button>
        <button className="of-side-row" onClick={onImportFile}>
          <Upload size={14} />
          <span className="of-row-title">{t('importFile')}</span>
        </button>
        <button className="of-side-row" onClick={onExportJson}>
          <Download size={14} />
          <span className="of-row-title">{t('exportJson')}</span>
        </button>
        <button className="of-side-row" onClick={onOpenTrash}>
          <Trash2 size={14} />
          <span className="of-row-title">{t('trash')} ({doc.trash.length})</span>
        </button>
        <button className="of-side-row" onClick={toggleTheme}>
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          <span className="of-row-title">{theme === 'dark' ? t('lightMode') : t('darkMode')}</span>
        </button>
      </div>

      {menuFor && menuPage && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setMenuFor(null)} />
          <div className="of-popover" style={{ left: Math.min(menuFor.x, window.innerWidth - 230), top: Math.min(menuFor.y, window.innerHeight - 240) }}>
            <button
              className="of-menu-item"
              onClick={() => {
                updatePage(menuPage.id, (p) => { p.fav = p.fav != null ? undefined : Date.now(); });
                setMenuFor(null);
              }}
            >
              <Star size={14} /> {menuPage.fav != null ? t('removeFav') : t('addFav')}
            </button>
            <button
              className="of-menu-item"
              onClick={() => { duplicatePage(menuPage.id); setMenuFor(null); }}
            >
              <Copy size={14} /> {t('duplicate')}
            </button>
            <button
              className="of-menu-item"
              onClick={() => { addPage(menuPage.id); setMenuFor(null); }}
            >
              <Plus size={14} /> {t('addSubpage')}
            </button>
            <div className="of-menu-sep" />
            <button
              className="of-menu-item danger"
              onClick={() => { trashPage(menuPage.id); setMenuFor(null); }}
            >
              <Trash2 size={14} /> {t('moveToTrash')}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
