import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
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
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  lang: Lang;
  toggleLang: () => void;
  t: (key: string) => string;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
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

  const undoStack = useRef<OffidiaDoc[]>([]);
  const redoStack = useRef<OffidiaDoc[]>([]);
  const saveTimer = useRef<number | null>(null);
  const loadedRef = useRef(false);

  // Load from server
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/docs/document', { credentials: 'include' });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (cancelled) return;
        if (data.content) {
          const parsed = normalizeDoc(JSON.parse(data.content));
          if (parsed) {
            setDoc(parsed);
            setActivePageId(parsed.home);
          }
        }
        loadedRef.current = true;
        setSaveState('saved');
      } catch {
        if (!cancelled) {
          loadedRef.current = true;
          setSaveState('error');
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const scheduleSave = useCallback((nextDoc: OffidiaDoc) => {
    if (!loadedRef.current) return;
    setSaveState('saving');
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/docs/document', {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: JSON.stringify(nextDoc) }),
        });
        setSaveState(res.ok ? 'saved' : 'error');
      } catch {
        setSaveState('error');
      }
    }, 500);
  }, []);

  const updateDoc = useCallback((mutator: (draft: OffidiaDoc) => void, recordUndo = true) => {
    setDoc((prev) => {
      if (recordUndo) {
        undoStack.current = [...undoStack.current.slice(-49), prev];
        redoStack.current = [];
      }
      const draft: OffidiaDoc = structuredClone(prev);
      mutator(draft);
      draft.modified = new Date().toISOString();
      scheduleSave(draft);
      return draft;
    });
  }, [scheduleSave]);

  const updatePage = useCallback((pageId: string, mutator: (page: OffidiaPage) => void, recordUndo = true) => {
    updateDoc((draft) => {
      const page = draft.pages.find((p) => p.id === pageId);
      if (!page) return;
      mutator(page);
      page.updated = new Date().toISOString();
    }, recordUndo);
  }, [updateDoc]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    setDoc((cur) => {
      redoStack.current.push(cur);
      scheduleSave(prev);
      return prev;
    });
  }, [scheduleSave]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    setDoc((cur) => {
      undoStack.current.push(cur);
      scheduleSave(next);
      return next;
    });
  }, [scheduleSave]);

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
    theme,
    toggleTheme,
    lang,
    toggleLang,
    t,
    sidebarOpen,
    setSidebarOpen,
    canUndo: undoStack.current.length > 0,
    canRedo: redoStack.current.length > 0,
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
    doc, activePage, peekPageId, saveState, theme, toggleTheme, lang, toggleLang, t, sidebarOpen,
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
