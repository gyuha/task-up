import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Collab } from './collab';
import { translate, type Lang } from './i18n';
import {
  createDefaultDb,
  createDefaultDoc,
  createPage,
  uid,
  type OffidiaBlock,
  type OffidiaDoc,
  type OffidiaPage,
} from './types';

export type SaveState = 'loading' | 'saved' | 'saving' | 'error';

interface DocsContextValue {
  doc: OffidiaDoc;
  activePageId: string;
  activePage: OffidiaPage | undefined;
  peekPageId: string | null;
  setActivePageId: (id: string) => void;
  setPeekPageId: (id: string | null) => void;
  saveState: SaveState;
  /** 서버의 문서를 받았는지. 그 전에는 고칠 수 없다. */
  ready: boolean;
  collab: Collab;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  lang: Lang;
  toggleLang: () => void;
  t: (key: string) => string;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  undo: () => void;
  redo: () => void;
  updateDoc: (mutator: (draft: OffidiaDoc) => void, recordUndo?: boolean) => void;
  updatePage: (pageId: string, mutator: (page: OffidiaPage) => void, recordUndo?: boolean) => void;
  addPage: (parent: string | null, opts?: { title?: string; icon?: string; isDb?: boolean; props?: Record<string, unknown>; open?: boolean }) => OffidiaPage;
  duplicatePage: (pageId: string) => void;
  trashPage: (pageId: string) => void;
  restoreTrash: (trashId: string) => void;
  purgeTrash: (trashId: string) => void;
  emptyTrash: () => void;
  saveTemplate: (pageId: string) => void;
  applyTemplate: (tplId: string, parent: string | null) => void;
  deleteTemplate: (tplId: string) => void;
  saveSnapshot: (pageId: string) => void;
  restoreSnapshot: (histId: string) => void;
  importJsonDoc: (raw: string) => boolean;
}

const DocsContext = createContext<DocsContextValue | null>(null);

function normalizeDoc(raw: unknown): OffidiaDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<OffidiaDoc>;
  if (!Array.isArray(d.pages) || d.pages.length === 0) return null;
  return {
    format: 'offidia/notes',
    version: 1,
    docId: d.docId || uid('doc'),
    title: d.title || 'Docs',
    icon: d.icon ?? '📒',
    home: d.home && d.pages.some((p) => p.id === d.home) ? d.home : d.pages[0].id,
    modified: d.modified || new Date().toISOString(),
    pages: d.pages,
    assets: d.assets && typeof d.assets === 'object' ? d.assets : {},
    trash: Array.isArray(d.trash) ? d.trash : [],
    templates: Array.isArray(d.templates) ? d.templates : [],
    history: Array.isArray(d.history) ? d.history : [],
  };
}

export function DocsProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<OffidiaDoc>(() => createDefaultDoc());
  const [activePageId, setActivePageId] = useState<string>('p_home');
  const [peekPageId, setPeekPageId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('offidia-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const { lang, setLang } = useI18n();
  const toggleLang = useCallback(() => {
    setLang(lang === 'ko' ? 'en' : 'ko');
  }, [lang, setLang]);
  const t = useCallback((key: string) => translate(lang, key), [lang]);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [ready, setReady] = useState(false);
  const [collab] = useState(() => new Collab());
  /** 같은 순간에 여러 번 고쳐도 이어지도록 화면보다 먼저 바뀐다. */
  const docRef = useRef(doc);

  useEffect(() => {
    let first = true;
    return collab.connect({
      onDoc: () => {
        const next = normalizeDoc(collab.json());
        if (next) {
          docRef.current = next;
          setDoc(next);
          if (first) setActivePageId(next.home);
        }
        first = false;
        setReady(true);
      },
      onState: setSaveState,
    });
  }, [collab]);

  const updateDoc = useCallback((mutator: (draft: OffidiaDoc) => void, recordUndo = true) => {
    if (!collab.synced) return;
    const draft: OffidiaDoc = structuredClone(docRef.current);
    mutator(draft);
    draft.modified = new Date().toISOString();
    collab.edit(draft, recordUndo);
  }, [collab]);

  const updatePage = useCallback((pageId: string, mutator: (page: OffidiaPage) => void, recordUndo = true) => {
    updateDoc((draft) => {
      const page = draft.pages.find((p) => p.id === pageId);
      if (!page) return;
      mutator(page);
      page.updated = new Date().toISOString();
    }, recordUndo);
  }, [updateDoc]);

  const undo = useCallback(() => collab.undo(), [collab]);
  const redo = useCallback(() => collab.redo(), [collab]);

  const addPage = useCallback((
    parent: string | null,
    opts?: { title?: string; icon?: string; isDb?: boolean; props?: Record<string, unknown>; open?: boolean },
  ) => {
    const page = createPage({
      parent,
      title: opts?.title ?? '',
      icon: opts?.icon ?? '',
      db: opts?.isDb ? createDefaultDb() : undefined,
      props: opts?.props,
    });
    updateDoc((draft) => {
      draft.pages.push(page);
    });
    if (opts?.open !== false) setActivePageId(page.id);
    return page;
  }, [updateDoc]);

  const duplicatePage = useCallback((pageId: string) => {
    let createdId = '';
    updateDoc((draft) => {
      const src = draft.pages.find((p) => p.id === pageId);
      if (!src) return;
      const copy: OffidiaPage = structuredClone(src);
      copy.id = uid('p');
      copy.title = src.title ? `${src.title} (copy)` : 'Untitled (copy)';
      copy.blocks = copy.blocks.map((b: OffidiaBlock) => ({ ...b, id: uid('b') }));
      copy.created = new Date().toISOString();
      copy.updated = copy.created;
      delete copy.fav;
      draft.pages.push(copy);
      createdId = copy.id;
    });
    if (createdId) setActivePageId(createdId);
  }, [updateDoc]);

  const trashPage = useCallback((pageId: string) => {
    updateDoc((draft) => {
      const ids = new Set<string>([pageId]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const p of draft.pages) {
          if (p.parent && ids.has(p.parent) && !ids.has(p.id)) {
            ids.add(p.id);
            grew = true;
          }
        }
      }
      const removed = draft.pages.filter((p) => ids.has(p.id));
      if (!removed.length) return;
      const root = removed.find((p) => p.id === pageId)!;
      draft.pages = draft.pages.filter((p) => !ids.has(p.id));
      draft.trash.unshift({
        id: uid('tr'),
        at: new Date().toISOString(),
        root: root.id,
        from: root.parent,
        pages: removed,
      });
      if (draft.pages.length === 0) {
        const fresh = createPage({ title: '' });
        draft.pages.push(fresh);
        draft.home = fresh.id;
      } else if (!draft.pages.some((p) => p.id === draft.home)) {
        draft.home = draft.pages[0].id;
      }
    });
    setPeekPageId((cur) => (cur === pageId ? null : cur));
  }, [updateDoc]);

  const restoreTrash = useCallback((trashId: string) => {
    updateDoc((draft) => {
      const idx = draft.trash.findIndex((t) => t.id === trashId);
      if (idx < 0) return;
      const entry = draft.trash[idx];
      draft.trash.splice(idx, 1);
      for (const p of entry.pages) {
        if (p.id === entry.root && p.parent && !draft.pages.some((x) => x.id === p.parent)) {
          p.parent = null;
        }
        draft.pages.push(p);
      }
    });
  }, [updateDoc]);

  const purgeTrash = useCallback((trashId: string) => {
    updateDoc((draft) => {
      draft.trash = draft.trash.filter((t) => t.id !== trashId);
    });
  }, [updateDoc]);

  const emptyTrash = useCallback(() => {
    updateDoc((draft) => {
      draft.trash = [];
    });
  }, [updateDoc]);

  const saveTemplate = useCallback((pageId: string) => {
    updateDoc((draft) => {
      const p = draft.pages.find((x) => x.id === pageId);
      if (!p) return;
      draft.templates.unshift({
        id: uid('tpl'),
        name: p.title || 'Untitled template',
        icon: p.icon || '📄',
        created: new Date().toISOString(),
        blocks: structuredClone(p.blocks),
      });
    });
  }, [updateDoc]);

  const applyTemplate = useCallback((tplId: string, parent: string | null) => {
    let createdId = '';
    updateDoc((draft) => {
      const tpl = draft.templates.find((t) => t.id === tplId);
      if (!tpl) return;
      const p = createPage({
        parent,
        title: tpl.name,
        icon: tpl.icon,
        blocks: tpl.blocks.map((b) => ({ ...structuredClone(b), id: uid('b') })),
      });
      draft.pages.push(p);
      createdId = p.id;
    });
    if (createdId) setActivePageId(createdId);
  }, [updateDoc]);

  const deleteTemplate = useCallback((tplId: string) => {
    updateDoc((draft) => {
      draft.templates = draft.templates.filter((t) => t.id !== tplId);
    });
  }, [updateDoc]);

  const saveSnapshot = useCallback((pageId: string) => {
    updateDoc((draft) => {
      const p = draft.pages.find((x) => x.id === pageId);
      if (!p) return;
      draft.history.unshift({
        id: uid('h'),
        page: p.id,
        at: new Date().toISOString(),
        title: p.title,
        icon: p.icon,
        blocks: structuredClone(p.blocks),
      });
    });
  }, [updateDoc]);

  const restoreSnapshot = useCallback((histId: string) => {
    updateDoc((draft) => {
      const h = draft.history.find((x) => x.id === histId);
      if (!h) return;
      const p = draft.pages.find((x) => x.id === h.page);
      if (!p) return;
      p.title = h.title;
      p.icon = h.icon;
      p.blocks = structuredClone(h.blocks);
      p.updated = new Date().toISOString();
    });
  }, [updateDoc]);

  const importJsonDoc = useCallback((raw: string) => {
    try {
      const parsed = normalizeDoc(JSON.parse(raw));
      if (!parsed) return false;
      updateDoc((draft) => {
        Object.assign(draft, parsed);
      });
      setActivePageId(parsed.home);
      return true;
    } catch {
      return false;
    }
  }, [updateDoc]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try { localStorage.setItem('offidia-theme', next); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // Ensure activePageId always points to an existing page
  const activePage = useMemo(() => {
    return doc.pages.find((p) => p.id === activePageId) ?? doc.pages[0];
  }, [doc.pages, activePageId]);

  useEffect(() => {
    if (activePage && activePage.id !== activePageId) {
      setActivePageId(activePage.id);
    }
  }, [activePage, activePageId]);

  // Global keyboard shortcuts: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Shift+L
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        toggleTheme();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleTheme]);

  const value = useMemo<DocsContextValue>(() => ({
    doc,
    activePageId: activePage?.id ?? '',
    activePage,
    peekPageId,
    setActivePageId,
    setPeekPageId,
    saveState,
    ready,
    collab,
    theme,
    toggleTheme,
    lang,
    toggleLang,
    t,
    sidebarOpen,
    setSidebarOpen,
    undo,
    redo,
    updateDoc,
    updatePage,
    addPage,
    duplicatePage,
    trashPage,
    restoreTrash,
    purgeTrash,
    emptyTrash,
    saveTemplate,
    applyTemplate,
    deleteTemplate,
    saveSnapshot,
    restoreSnapshot,
    importJsonDoc,
  }), [
    doc, activePage, peekPageId, saveState, ready, collab, theme, toggleTheme, lang, toggleLang, t, sidebarOpen,
    undo, redo, updateDoc, updatePage, addPage, duplicatePage, trashPage,
    restoreTrash, purgeTrash, emptyTrash, saveTemplate, applyTemplate,
    deleteTemplate, saveSnapshot, restoreSnapshot, importJsonDoc,
  ]);

  return <DocsContext.Provider value={value}>{children}</DocsContext.Provider>;
}

export function useDocs() {
  const ctx = useContext(DocsContext);
  if (!ctx) throw new Error('useDocs must be used within DocsProvider');
  return ctx;
}
