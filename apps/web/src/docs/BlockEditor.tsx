import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Sigma,
  Sparkles,
  Table as TableIcon,
  Trash2,
  Type,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type * as Y from 'yjs';
import { tr } from '../i18n';
import { DatabaseView } from './DatabaseView';
import { TableBlock } from './TableBlock';
import { useDocs } from './store';
import { Carets, richField, SyncedInput, useSynced } from './Synced';
import {
  BLOCK_COLORS,
  createBlock,
  stripHtml,
  type BlockType,
  type DbViewType,
  type OffidiaBlock,
  type OffidiaPage,
} from './types';

interface SlashItem {
  id: string;
  section: '기본 블록' | '미디어' | '고급 블록' | '데이터베이스';
  type: BlockType;
  label: string;
  hint: string;
  keywords: string;
  icon: ReactNode;
  dbView?: DbViewType;
  fullPageDb?: boolean;
  subpage?: boolean;
  toggleHeading?: boolean;
}

const SLASH_ITEMS: SlashItem[] = [
  // 기본 블록
  { id: 'p', section: '기본 블록', type: 'p', label: '텍스트', hint: '일반 문단', keywords: 'text paragraph p 텍스트 문단 본문', icon: <Type size={15} /> },
  { id: 'h1', section: '기본 블록', type: 'h1', label: '제목 1', hint: '큰 제목', keywords: 'h1 heading title 제목 헤딩', icon: <Heading1 size={15} /> },
  { id: 'h2', section: '기본 블록', type: 'h2', label: '제목 2', hint: '중간 제목', keywords: 'h2 heading title 제목 헤딩', icon: <Heading2 size={15} /> },
  { id: 'h3', section: '기본 블록', type: 'h3', label: '제목 3', hint: '작은 제목', keywords: 'h3 heading 제목 헤딩', icon: <Heading3 size={15} /> },
  { id: 'bullet', section: '기본 블록', type: 'bullet', label: '글머리 기호 목록', hint: '- 로도 만들 수 있어요', keywords: 'bullet list ul 목록 글머리', icon: <List size={15} /> },
  { id: 'num', section: '기본 블록', type: 'num', label: '번호 매기기 목록', hint: '1. 로도 만들 수 있어요', keywords: 'number numbered ordered ol 번호 목록', icon: <ListOrdered size={15} /> },
  { id: 'todo', section: '기본 블록', type: 'todo', label: '할 일 목록', hint: '[] 로도 만들 수 있어요', keywords: 'todo check task checkbox 할일 체크', icon: <ListChecks size={15} /> },
  { id: 'toggle', section: '기본 블록', type: 'toggle', label: '토글 목록', hint: '>> 로도 만들 수 있어요', keywords: 'toggle collapse 토글 접기', icon: <ChevronRight size={15} /> },
  { id: 'quote', section: '기본 블록', type: 'quote', label: '인용', hint: '> 로도 만들 수 있어요', keywords: 'quote blockquote 인용', icon: <Quote size={15} /> },
  { id: 'callout', section: '기본 블록', type: 'callout', label: '콜아웃', hint: '눈에 띄는 상자', keywords: 'callout note 콜아웃 강조 상자', icon: <Sparkles size={15} /> },
  { id: 'code', section: '기본 블록', type: 'code', label: '코드', hint: '``` 로도 만들 수 있어요', keywords: 'code snippet 코드', icon: <Code2 size={15} /> },
  { id: 'divider', section: '기본 블록', type: 'divider', label: '구분선', hint: '--- 로도 만들 수 있어요', keywords: 'divider hr line separator 구분선 줄', icon: <Minus size={15} /> },
  { id: 'page', section: '기본 블록', type: 'p', label: '하위 페이지', hint: '이 페이지 아래 새 페이지', keywords: 'page subpage 페이지 하위', icon: <span style={{ fontSize: 12 }}>📄</span>, subpage: true },

  // 미디어
  { id: 'image', section: '미디어', type: 'image', label: '이미지', hint: '이미지 주소로 삽입', keywords: 'image picture photo img 이미지 사진 그림', icon: <ImageIcon size={15} /> },
  { id: 'bookmark', section: '미디어', type: 'bookmark', label: '웹 북마크', hint: '주소를 북마크 카드로', keywords: 'bookmark web link url 북마크 링크 주소 웹', icon: <Link2 size={15} /> },
  { id: 'embed', section: '미디어', type: 'embed', label: '임베드', hint: 'YouTube · Figma · 웹 페이지', keywords: 'embed iframe youtube vimeo figma map codepen 임베드 유튜브', icon: <span style={{ fontSize: 12 }}>🌐</span> },

  // 고급 블록
  { id: 'th1', section: '고급 블록', type: 'h1', label: '토글 제목 1', hint: '접고 펼 수 있는 큰 제목', keywords: 'toggle heading h1 토글 제목 접기', icon: <span style={{ fontSize: 11, fontWeight: 700 }}>▸H1</span>, toggleHeading: true },
  { id: 'th2', section: '고급 블록', type: 'h2', label: '토글 제목 2', hint: '접고 펼 수 있는 중간 제목', keywords: 'toggle heading h2 토글 제목 접기', icon: <span style={{ fontSize: 11, fontWeight: 700 }}>▸H2</span>, toggleHeading: true },
  { id: 'th3', section: '고급 블록', type: 'h3', label: '토글 제목 3', hint: '접고 펼 수 있는 작은 제목', keywords: 'toggle heading h3 토글 제목 접기', icon: <span style={{ fontSize: 11, fontWeight: 700 }}>▸H3</span>, toggleHeading: true },
  { id: 'table', section: '고급 블록', type: 'table', label: '단순 표', hint: '행과 열이 있는 표', keywords: 'table grid 표 테이블', icon: <TableIcon size={15} /> },
  { id: 'equation', section: '고급 블록', type: 'equation', label: '수식 (TeX)', hint: '블록 수식', keywords: 'equation math tex 수식 수학', icon: <Sigma size={15} /> },
  { id: 'toc', section: '고급 블록', type: 'toc', label: '목차', hint: '페이지 제목 자동 목차', keywords: 'toc outline 목차', icon: <List size={15} /> },
  { id: 'breadcrumb', section: '고급 블록', type: 'breadcrumb', label: '이동 경로', hint: '현재 페이지 경로 표시', keywords: 'breadcrumb path 이동 경로', icon: <span style={{ fontSize: 12 }}>🧭</span> },

  // 데이터베이스
  { id: 'db-table', section: '데이터베이스', type: 'database', label: '표 보기', hint: '인라인 데이터베이스', keywords: 'database table db 데이터베이스 표 테이블 디비', icon: <Database size={15} />, dbView: 'table' },
  { id: 'db-board', section: '데이터베이스', type: 'database', label: '보드 보기', hint: '상태별 칸반 보드', keywords: 'database board kanban db 데이터베이스 보드 칸반', icon: <Database size={15} />, dbView: 'board' },
  { id: 'db-list', section: '데이터베이스', type: 'database', label: '목록 보기', hint: '페이지 목록 데이터베이스', keywords: 'database list db 데이터베이스 목록 리스트', icon: <Database size={15} />, dbView: 'list' },
  { id: 'db-gallery', section: '데이터베이스', type: 'database', label: '갤러리 보기', hint: '카드로 보는 데이터베이스', keywords: 'database gallery card db 데이터베이스 갤러리 카드', icon: <Database size={15} />, dbView: 'gallery' },
  { id: 'db-calendar', section: '데이터베이스', type: 'database', label: '캘린더 보기', hint: '날짜별 달력', keywords: 'database calendar db 데이터베이스 캘린더 달력 일정', icon: <Database size={15} />, dbView: 'calendar' },
  { id: 'db-timeline', section: '데이터베이스', type: 'database', label: '타임라인 보기', hint: '날짜 막대(간트)', keywords: 'database timeline gantt db 데이터베이스 타임라인 간트', icon: <Database size={15} />, dbView: 'timeline' },
  { id: 'db-chart', section: '데이터베이스', type: 'database', label: '차트 보기', hint: '막대·선·도넛 차트', keywords: 'database chart graph db 데이터베이스 차트 그래프', icon: <Database size={15} />, dbView: 'chart' },
  { id: 'db-form', section: '데이터베이스', type: 'database', label: '양식 보기', hint: '입력 양식으로 행 추가', keywords: 'database form survey db 데이터베이스 양식 폼 설문', icon: <Database size={15} />, dbView: 'form' },
  { id: 'db-feed', section: '데이터베이스', type: 'database', label: '피드 보기', hint: '카드 피드 데이터베이스', keywords: 'database feed db 데이터베이스 피드', icon: <Database size={15} />, dbView: 'feed' },
  { id: 'db-page', section: '데이터베이스', type: 'database', label: '데이터베이스 - 전체 페이지', hint: '새 페이지로 만드는 표', keywords: 'database full page db 데이터베이스 전체 페이지', icon: <span style={{ fontSize: 12 }}>🗂️</span>, fullPageDb: true },
];

export function BlockEditor({ page, readOnly = false }: { page: OffidiaPage; readOnly?: boolean }) {
  const { updatePage, addPage, collab, t } = useDocs();
  const editableRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const slashItemRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const [slash, setSlash] = useState<{ blockId: string; query: string; x: number; y: number; idx: number } | null>(null);
  const [blockMenu, setBlockMenu] = useState<{ blockId: string; x: number; y: number } | null>(null);
  const [fmtBar, setFmtBar] = useState<{ x: number; y: number } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const focusBlock = useCallback((id: string, toEnd = true) => {
    requestAnimationFrame(() => {
      const el = editableRefs.current[id];
      if (!el) return;
      el.focus();
      if (toEnd) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });
  }, []);

  // Floating selection format toolbar
  useEffect(() => {
    const onSel = () => {
      if (readOnly) { setFmtBar(null); return; }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        setFmtBar(null);
        return;
      }
      const anchor = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      if (!anchor?.closest('.of-editable')) {
        setFmtBar(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0) { setFmtBar(null); return; }
      setFmtBar({ x: Math.max(12, rect.left + rect.width / 2 - 110), y: Math.max(12, rect.top - 42) });
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [readOnly]);

  const mutateBlock = (blockId: string, fn: (b: OffidiaBlock) => void, recordUndo = true) => {
    updatePage(page.id, (p) => {
      const b = p.blocks.find((x) => x.id === blockId);
      if (b) fn(b);
    }, recordUndo);
  };

  const insertAfter = (afterId: string, type: BlockType = 'p', partial: Partial<OffidiaBlock> = {}) => {
    let created: OffidiaBlock;
    if (type === 'database') {
      const dbPage = addPage(page.id, { title: 'Untitled Database', icon: '📊', isDb: true, open: false });
      created = createBlock('database', { db: dbPage.id });
    } else {
      created = createBlock(type, partial);
    }
    updatePage(page.id, (p) => {
      const idx = p.blocks.findIndex((b) => b.id === afterId);
      p.blocks.splice(idx + 1, 0, created);
    });
    focusBlock(created.id);
    return created;
  };

  const turnInto = (blockId: string, type: BlockType) => {
    if (type === 'database') {
      const dbPage = addPage(page.id, { title: 'Untitled Database', icon: '📊', isDb: true, open: false });
      mutateBlock(blockId, (b) => { b.type = 'database'; b.db = dbPage.id; b.html = ''; });
      return;
    }
    mutateBlock(blockId, (b) => {
      const fresh = createBlock(type, { html: b.html || '' });
      Object.assign(b, fresh, { id: b.id });
    });
    focusBlock(blockId);
  };

  const deleteBlock = (blockId: string) => {
    const idx = page.blocks.findIndex((b) => b.id === blockId);
    const prevId = idx > 0 ? page.blocks[idx - 1].id : null;
    updatePage(page.id, (p) => {
      if (p.blocks.length <= 1) {
        p.blocks = [createBlock('p')];
      } else {
        p.blocks = p.blocks.filter((b) => b.id !== blockId);
      }
    });
    if (prevId) focusBlock(prevId, true);
  };

  const duplicateBlock = (blockId: string) => {
    updatePage(page.id, (p) => {
      const idx = p.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return;
      const copy = { ...structuredClone(p.blocks[idx]), id: createBlock().id };
      p.blocks.splice(idx + 1, 0, copy);
    });
  };

  const reorderBlock = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    updatePage(page.id, (p) => {
      const fromIdx = p.blocks.findIndex((b) => b.id === fromId);
      const toIdx = p.blocks.findIndex((b) => b.id === toId);
      if (fromIdx < 0 || toIdx < 0) return;
      const [item] = p.blocks.splice(fromIdx, 1);
      p.blocks.splice(toIdx, 0, item);
    });
  };

  const filteredSlash = slash
    ? SLASH_ITEMS.filter((it) => {
        const q = slash.query.toLowerCase();
        return !q || it.label.toLowerCase().includes(q) || it.keywords.includes(q);
      })
    : [];

  const applySlash = (item: SlashItem) => {
    if (!slash) return;
    const el = editableRefs.current[slash.blockId];
    if (el) el.innerHTML = '';
    mutateBlock(slash.blockId, (b) => { b.html = ''; }, false);

    if (item.subpage) {
      addPage(page.id, { title: '' });
      setSlash(null);
      return;
    }
    if (item.fullPageDb) {
      addPage(page.id, { title: 'Untitled Database', icon: '📊', isDb: true, open: true });
      setSlash(null);
      return;
    }
    if (item.toggleHeading) {
      mutateBlock(slash.blockId, (b) => {
        b.type = item.type;
        b.toggle = true;
        b.open = true;
      });
      focusBlock(slash.blockId);
      setSlash(null);
      return;
    }
    if (item.type === 'database' && item.dbView) {
      const dbPage = addPage(page.id, { title: 'Untitled Database', icon: '📊', isDb: true, open: false });
      mutateBlock(slash.blockId, (b) => { b.type = 'database'; b.db = dbPage.id; b.html = ''; });
      setSlash(null);
      return;
    }

    turnInto(slash.blockId, item.type);
    setSlash(null);
  };

  // Scroll active slash menu item into view when navigating with arrow keys
  useEffect(() => {
    if (!slash) return;
    slashItemRefs.current[slash.idx]?.scrollIntoView({ block: 'nearest' });
  }, [slash?.idx, slash?.query]);

  const handleEditableInput = (block: OffidiaBlock, el: HTMLDivElement, html: string) => {
    const text = el.textContent ?? '';
    // Markdown shortcuts at start of line
    const mdMap: [RegExp, BlockType][] = [
      [/^# $/, 'h1'],
      [/^## $/, 'h2'],
      [/^### $/, 'h3'],
      [/^[-*] $/, 'bullet'],
      [/^1\. $/, 'num'],
      [/^\[\] $/, 'todo'],
      [/^\[ \] $/, 'todo'],
      [/^> $/, 'quote'],
      [/^>> $/, 'toggle'],
      [/^---$/, 'divider'],
      [/^```$/, 'code'],
    ];
    for (const [re, targetType] of mdMap) {
      if (re.test(text)) {
        el.innerHTML = '';
        mutateBlock(block.id, (b) => { b.html = ''; }, false);
        turnInto(block.id, targetType);
        setSlash(null);
        return;
      }
    }

    // Slash menu trigger
    if (text.startsWith('/')) {
      const r = el.getBoundingClientRect();
      setSlash({
        blockId: block.id,
        query: text.slice(1),
        x: Math.min(r.left, window.innerWidth - 250),
        y: Math.min(r.bottom + 4, window.innerHeight - 320),
        idx: 0,
      });
    } else if (slash?.blockId === block.id) {
      setSlash(null);
    }

    mutateBlock(block.id, (b) => { b.html = html; }, false);
  };

  const handleEditableKeyDown = (block: OffidiaBlock, idx: number, e: KeyboardEvent<HTMLDivElement>) => {
    if (slash && slash.blockId === block.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlash((s) => (s ? { ...s, idx: Math.min(s.idx + 1, Math.max(0, filteredSlash.length - 1)) } : null));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlash((s) => (s ? { ...s, idx: Math.max(0, s.idx - 1) } : null));
        return;
      }
      if (e.key === 'Enter' && filteredSlash[slash.idx]) {
        e.preventDefault();
        applySlash(filteredSlash[slash.idx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlash(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const continueType: BlockType =
        block.type === 'bullet' || block.type === 'num' || block.type === 'todo' ? block.type : 'p';
      if ((block.type === 'bullet' || block.type === 'num' || block.type === 'todo') && !stripHtml(block.html)) {
        turnInto(block.id, 'p');
      } else {
        insertAfter(block.id, continueType, { indent: block.indent });
      }
      return;
    }

    if (e.key === 'Backspace' && !stripHtml(e.currentTarget.innerHTML)) {
      e.preventDefault();
      if (block.type !== 'p') {
        turnInto(block.id, 'p');
      } else if (page.blocks.length > 1) {
        deleteBlock(block.id);
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      mutateBlock(block.id, (b) => {
        const cur = b.indent ?? 0;
        b.indent = e.shiftKey ? Math.max(0, cur - 1) : Math.min(4, cur + 1);
      });
      return;
    }

    if (e.key === 'ArrowUp' && idx > 0) {
      const sel = window.getSelection();
      if (sel && sel.anchorOffset === 0) {
        e.preventDefault();
        focusBlock(page.blocks[idx - 1].id, true);
      }
    } else if (e.key === 'ArrowDown' && idx < page.blocks.length - 1) {
      const sel = window.getSelection();
      const len = (e.currentTarget.textContent ?? '').length;
      if (sel && sel.anchorOffset >= len) {
        e.preventDefault();
        focusBlock(page.blocks[idx + 1].id, false);
      }
    }
  };

  let numCounter = 0;

  return (
    <div className="of-blocks">
      {page.blocks.map((block, idx) => {
        if (block.type === 'num') numCounter++;
        else numCounter = 0;
        const currentNum = numCounter;

        const colorStyle = block.color
          ? block.type === 'callout'
            ? { background: `var(--b-${block.color})` }
            : { color: `var(--t-${block.color})` }
          : undefined;

        return (
          <div
            key={block.id}
            className={`of-block-row${dragOverId === block.id ? ' drag-over' : ''}`}
            style={{ marginLeft: (block.indent ?? 0) * 24 }}
            draggable={!readOnly}
            onDragStart={() => setDragId(block.id)}
            onDragOver={(e) => { e.preventDefault(); setDragOverId(block.id); }}
            onDragLeave={() => setDragOverId(null)}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId) reorderBlock(dragId, block.id);
              setDragId(null);
              setDragOverId(null);
            }}
          >
            {!readOnly && (
              <div className="of-gutter">
                <button
                  className="of-gutter-btn"
                  title={tr('addBlockBelow')}
                  onClick={() => insertAfter(block.id, 'p')}
                >
                  <Plus size={14} />
                </button>
                <button
                  className="of-gutter-btn"
                  title={tr('blockMenuDrag')}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setBlockMenu({ blockId: block.id, x: r.left, y: r.bottom + 4 });
                  }}
                >
                  <GripVertical size={14} />
                </button>
              </div>
            )}

            <div className="of-block-body" style={block.type !== 'callout' ? colorStyle : undefined}>
              {block.type === 'divider' ? (
                <hr className="of-b-divider" />
              ) : block.type === 'code' ? (
                <div className="of-b-code">
                  <div className="of-b-code-head">
                    <select
                      value={block.lang || 'typescript'}
                      disabled={readOnly}
                      onChange={(e) => mutateBlock(block.id, (b) => { b.lang = e.target.value; })}
                      style={{ border: 0, background: 'transparent', color: 'inherit', fontSize: 11 }}
                    >
                      {['typescript', 'javascript', 'python', 'bash', 'json', 'html', 'css', 'sql', 'markdown', 'plain'].map((l) => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                    <button
                      className="of-tb-btn"
                      onClick={() => navigator.clipboard?.writeText(block.text || '')}
                    >
                      <Copy size={12} /> Copy
                    </button>
                  </div>
                  <SyncedInput
                    multiline
                    text={collab.textAt(page.id, 'text', block.id)}
                    value={block.text ?? ''}
                    readOnly={readOnly}
                    placeholder="Write code…"
                    onValue={(text) => mutateBlock(block.id, (b) => { b.text = text; }, false)}
                  />
                </div>
              ) : block.type === 'equation' ? (
                <div className="of-b-eq">
                  <SyncedInput
                    text={collab.textAt(page.id, 'tex', block.id)}
                    value={block.tex ?? ''}
                    readOnly={readOnly}
                    placeholder="E = mc^2 (TeX equation)"
                    onValue={(tex) => mutateBlock(block.id, (b) => { b.tex = tex; }, false)}
                    style={{ width: '100%', border: 0, outline: 'none', background: 'transparent', textAlign: 'center', color: 'inherit', font: 'inherit' }}
                  />
                </div>
              ) : block.type === 'table' ? (
                <TableBlock
                  pageId={page.id}
                  block={block}
                  readOnly={readOnly}
                  onMutate={(fn, recordUndo = true) => mutateBlock(block.id, fn, recordUndo)}
                />
              ) : block.type === 'image' ? (
                <div style={{ margin: '6px 0' }}>
                  {block.src ? (
                    <img src={block.src} alt={block.caption || ''} style={{ maxWidth: '100%', borderRadius: 6, display: 'block' }} />
                  ) : null}
                  {!readOnly && (
                    <input
                      value={block.src ?? ''}
                      placeholder="Paste image URL…"
                      onChange={(e) => mutateBlock(block.id, (b) => { b.src = e.target.value; }, false)}
                      style={{ width: '100%', marginTop: 4, padding: '5px 8px', border: '1px solid var(--line)', borderRadius: 5, background: 'var(--side)', color: 'var(--fg)', fontSize: 12 }}
                    />
                  )}
                </div>
              ) : block.type === 'bookmark' ? (
                <div>
                  {block.url ? (
                    <a className="of-b-bookmark" href={block.url} target="_blank" rel="noreferrer">
                      <span style={{ fontWeight: 500 }}>{block.title || block.url}</span>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{block.url}</span>
                    </a>
                  ) : null}
                  {!readOnly && (
                    <input
                      value={block.url ?? ''}
                      placeholder="Paste link URL (https://…)"
                      onChange={(e) => mutateBlock(block.id, (b) => { b.url = e.target.value; }, false)}
                      style={{ width: '100%', padding: '5px 8px', border: '1px solid var(--line)', borderRadius: 5, background: 'var(--side)', color: 'var(--fg)', fontSize: 12 }}
                    />
                  )}
                </div>
              ) : block.type === 'toc' ? (
                <div style={{ padding: '8px 12px', background: 'var(--side)', borderRadius: 6, fontSize: 12 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--muted)' }}>Table of Contents</div>
                  {page.blocks.filter((b) => b.type === 'h1' || b.type === 'h2' || b.type === 'h3').map((h) => (
                    <div
                      key={h.id}
                      style={{ paddingLeft: h.type === 'h1' ? 0 : h.type === 'h2' ? 14 : 28, paddingBlock: 2, color: 'var(--accent)', cursor: 'pointer' }}
                      onClick={() => focusBlock(h.id)}
                    >
                      {stripHtml(h.html) || 'Untitled heading'}
                    </div>
                  ))}
                </div>
              ) : block.type === 'database' && block.db ? (
                <DatabaseView dbId={block.db} />
              ) : (
                <div
                  className={
                    block.type === 'h1' ? 'of-b-h1' :
                    block.type === 'h2' ? 'of-b-h2' :
                    block.type === 'h3' ? 'of-b-h3' :
                    block.type === 'bullet' ? 'of-b-bullet' :
                    block.type === 'num' ? 'of-b-num' :
                    block.type === 'todo' ? 'of-b-todo' :
                    block.type === 'toggle' ? 'of-b-toggle' :
                    block.type === 'quote' ? 'of-b-quote' :
                    block.type === 'callout' ? 'of-b-callout' : ''
                  }
                  style={block.type === 'callout' ? colorStyle : undefined}
                >
                  {block.type === 'bullet' && <span className="of-bullet-dot">•</span>}
                  {block.type === 'num' && <span className="of-bullet-dot" style={{ fontWeight: 500 }}>{currentNum}.</span>}
                  {block.type === 'todo' && (
                    <input
                      type="checkbox"
                      className="of-todo-check"
                      checked={!!block.checked}
                      disabled={readOnly}
                      onChange={(e) => mutateBlock(block.id, (b) => { b.checked = e.target.checked; })}
                    />
                  )}
                  {block.type === 'toggle' && (
                    <button
                      className="of-icon-btn"
                      onClick={() => mutateBlock(block.id, (b) => { b.open = !b.open; })}
                    >
                      {block.open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                  )}
                  {block.type === 'callout' && <span style={{ fontSize: 17, lineHeight: 1.3 }}>{block.icon || '💡'}</span>}

                  <EditableBlock
                    text={collab.textAt(page.id, 'html', block.id)}
                    block={block}
                    readOnly={readOnly}
                    className={`of-editable${block.type === 'todo' && block.checked ? ' of-todo-done' : ''}`}
                    placeholder={
                      block.type === 'h1' ? t('h1Ph') :
                      block.type === 'h2' ? t('h2Ph') :
                      block.type === 'h3' ? t('h3Ph') :
                      block.type === 'todo' ? t('todoPh') :
                      block.type === 'quote' ? t('quotePh') :
                      t('slashPh')
                    }
                    setRef={(el) => { editableRefs.current[block.id] = el; }}
                    onInput={(el, html) => handleEditableInput(block, el, html)}
                    onKeyDown={(e) => handleEditableKeyDown(block, idx, e)}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
      {!readOnly && (
        <div
          className="of-tail"
          onClick={() => {
            // 페이지 아래 빈 영역을 누르면 끝에 빈 문단을 두고 거기에 커서를 놓는다.
            const last = page.blocks[page.blocks.length - 1];
            if (last && last.type === 'p' && !stripHtml(last.html ?? '')) focusBlock(last.id);
            else insertAfter(last?.id ?? '', 'p');
          }}
        />
      )}

      {/* Slash Command Menu */}
      {slash && filteredSlash.length > 0 && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setSlash(null)} />
          <div className="of-popover" style={{ left: slash.x, top: slash.y, width: 290, maxHeight: 360 }}>
            {filteredSlash.map((item, i) => {
              const showSection = !slash.query && (i === 0 || filteredSlash[i - 1].section !== item.section);
              return (
                <div key={item.id}>
                  {showSection && (
                    <div style={{ padding: '6px 8px 3px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>
                      {item.section}
                    </div>
                  )}
                  <button
                    ref={(el) => { slashItemRefs.current[i] = el; }}
                    className={`of-menu-item${i === slash.idx ? ' sel' : ''}`}
                    onMouseEnter={() => setSlash((s) => (s ? { ...s, idx: i } : null))}
                    onMouseDown={(e) => { e.preventDefault(); applySlash(item); }}
                  >
                    <span style={{ width: 22, display: 'inline-flex', justifyContent: 'center', color: 'var(--muted)' }}>{item.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, lineHeight: 1.25 }}>{item.label}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.hint}</div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Block Context Menu */}
      {blockMenu && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setBlockMenu(null)} />
          <div className="of-popover" style={{ left: Math.min(blockMenu.x, window.innerWidth - 230), top: Math.min(blockMenu.y, window.innerHeight - 320) }}>
            <button className="of-menu-item" onClick={() => { duplicateBlock(blockMenu.blockId); setBlockMenu(null); }}>
              <Copy size={14} /> {t('duplicate')}
            </button>
            <button className="of-menu-item danger" onClick={() => { deleteBlock(blockMenu.blockId); setBlockMenu(null); }}>
              <Trash2 size={14} /> {t('delete')}
            </button>
            <div className="of-menu-sep" />
            <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{t('turnInto')}</div>
            {SLASH_ITEMS.slice(0, 10).map((item) => (
              <button
                key={item.type}
                className="of-menu-item"
                onClick={() => { turnInto(blockMenu.blockId, item.type); setBlockMenu(null); }}
              >
                {item.icon} <span>{item.label}</span>
              </button>
            ))}
            <div className="of-menu-sep" />
            <div style={{ padding: '4px 8px', fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>{t('color')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '4px 8px' }}>
              {BLOCK_COLORS.map((c) => (
                <button
                  key={c.id || 'default'}
                  title={c.label}
                  onClick={() => { mutateBlock(blockMenu.blockId, (b) => { b.color = c.id || undefined; }); setBlockMenu(null); }}
                  style={{
                    width: 22, height: 22, borderRadius: 4, border: '1px solid var(--line)', cursor: 'pointer',
                    background: c.id ? `var(--b-${c.id})` : 'var(--bg)',
                    color: c.id ? `var(--t-${c.id})` : 'var(--fg)',
                    fontSize: 11, fontWeight: 700,
                  }}
                >
                  A
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Selection Floating Format Toolbar */}
      {fmtBar && (
        <div className="of-fmtbar" style={{ left: fmtBar.x, top: fmtBar.y }} onMouseDown={(e) => e.preventDefault()}>
          <button onClick={() => document.execCommand('bold')}><b>B</b></button>
          <button onClick={() => document.execCommand('italic')}><i>I</i></button>
          <button onClick={() => document.execCommand('underline')}><u>U</u></button>
          <button onClick={() => document.execCommand('strikeThrough')}><s>S</s></button>
          <button
            onClick={() => {
              const sel = window.getSelection();
              if (!sel || sel.isCollapsed) return;
              document.execCommand('insertHTML', false, `<code>${sel.toString()}</code>`);
            }}
          >
            <code>&lt;/&gt;</code>
          </button>
          <button
            onClick={() => {
              const url = prompt('Link URL:');
              if (url) document.execCommand('createLink', false, url);
            }}
          >
            <Link2 size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

function EditableBlock({
  text,
  block,
  readOnly,
  className,
  placeholder,
  setRef,
  onInput,
  onKeyDown,
}: {
  text: Y.Text | undefined;
  block: OffidiaBlock;
  readOnly: boolean;
  className: string;
  placeholder: string;
  setRef: (el: HTMLDivElement | null) => void;
  onInput: (el: HTMLDivElement, html: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const push = useSynced(localRef, richField, text, block.html ?? '');

  return (
    <>
      <div
        ref={(el) => {
          localRef.current = el;
          setRef(el);
        }}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        className={className}
        data-ph={placeholder}
        style={{ flex: 1 }}
        onInput={(e) => { const el = e.currentTarget; push((html) => onInput(el, html)); }}
        onKeyDown={onKeyDown}
      />
      <Carets field={localRef} kind={richField} text={text} />
    </>
  );
}
