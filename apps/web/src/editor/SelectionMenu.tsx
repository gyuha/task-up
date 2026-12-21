import type { Editor } from '@tiptap/react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ChevronDown, Code, Italic, Link as LinkIcon, List, MessageSquare,
  MoreHorizontal, Strikethrough, Underline as UnderlineIcon,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { tr, trv } from '../i18n';

export const COLORS = [
  ['Red', '#d9534f', '#fdeaea'], ['Orange', '#ef7d1f', '#fdecd6'], ['Yellow', '#c99a00', '#fff1b8'], ['Green', '#2f9460', '#d9f2e3'],
  ['Blue', '#2f7de1', '#dbeafe'], ['Purple', '#6b4fe0', '#e6e0ff'], ['Pink', '#e0457b', '#fbdce8'], ['Grey', '#7a7a7a', '#e6e6e6'],
] as const;

const prevent = (e: { preventDefault: () => void }) => e.preventDefault();

/** 누르면 아래로 목록이 펼쳐진다. 선택 영역을 잃지 않도록 마우스 누름은 편집기에서 빼앗지 않는다. */
function Dropdown({ label, trigger, children, className = '' }: { label: string; trigger: ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  return (
    <div className={`sel-drop ${className}`} ref={box}>
      <button type="button" className={`sel-btn${open ? ' on' : ''}`} aria-label={label} aria-haspopup="menu" aria-expanded={open} title={label}
        onMouseDown={prevent} onClick={() => setOpen(!open)}>{trigger}<ChevronDown size={12} /></button>
      {open && <div className="sel-menu" role="menu" aria-label={label} onMouseDown={prevent}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Item({ icon: Icon, label, on, run }: { icon?: LucideIcon; label: string; on?: boolean; run: () => void }) {
  return (
    <button type="button" role="menuitem" className={`sel-item${on ? ' on' : ''}`} onMouseDown={prevent} onClick={run}>
      {Icon && <Icon size={14} />}{label}
    </button>
  );
}

const TEXT_BLOCKS = [
  ['sl_normal', (e: Editor) => e.chain().focus().clearNodes().run(), () => false],
  ['sl_h1', (e: Editor) => e.chain().focus().setHeading({ level: 1 }).run(), (e: Editor) => e.isActive('heading', { level: 1 })],
  ['sl_h2', (e: Editor) => e.chain().focus().setHeading({ level: 2 }).run(), (e: Editor) => e.isActive('heading', { level: 2 })],
  ['sl_h3', (e: Editor) => e.chain().focus().setHeading({ level: 3 }).run(), (e: Editor) => e.isActive('heading', { level: 3 })],
  ['sl_quote', (e: Editor) => e.chain().focus().toggleBlockquote().run(), (e: Editor) => e.isActive('blockquote')],
  ['sl_code', (e: Editor) => e.chain().focus().toggleCodeBlock().run(), (e: Editor) => e.isActive('codeBlock')],
] as const;

const ALIGNS = [['left', 'ed_alignLeft', AlignLeft], ['center', 'ed_alignCenter', AlignCenter], ['right', 'ed_alignRight', AlignRight], ['justify', 'ed_justify', AlignJustify]] as const;

/** 글을 선택하면 뜨는 서식 도구 줄. 목록·글 종류·색·굵게 등·정렬·링크·더보기. `comment`가 있으면 선택한 글을 인용해 댓글로 쓰는 버튼도 보인다. */
export function SelectionMenu({ editor, comment }: { editor: Editor; comment?: (quoted: string) => void }) {
  // 편집기가 바뀔 때마다(선택 이동 포함) 현재 서식을 다시 읽는다.
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    editor.on('transaction', rerender);
    return () => { editor.off('transaction', rerender); };
  }, [editor]);
  const e = editor;
  const state = {
    heading: ([1, 2, 3] as const).find((level) => e.isActive('heading', { level })),
    quote: e.isActive('blockquote'), code: e.isActive('codeBlock'),
    align: ALIGNS.find(([a]) => e.isActive({ textAlign: a }))?.[0] ?? 'left',
    color: e.getAttributes('textStyle').color as string | undefined,
    bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), inlineCode: e.isActive('code'), link: e.isActive('link'),
  };
  const textLabel = state.heading ? tr(`sl_h${state.heading}`) : state.quote ? tr('sl_quote') : state.code ? tr('sl_code') : tr('sl_sec_Text');
  const AlignIcon = ALIGNS.find(([a]) => a === state.align)![2];
  const mark = (key: keyof typeof state, label: string, Icon: LucideIcon, run: () => void) => (
    <button type="button" className={`sel-btn${state[key] ? ' on' : ''}`} aria-label={label} title={label} aria-pressed={Boolean(state[key])} onMouseDown={prevent} onClick={run}><Icon size={15} /></button>
  );
  const link = () => {
    const href = window.prompt(tr('ed_linkPrompt'), editor.getAttributes('link').href ?? 'https://');
    if (href === null) return;
    if (!href.trim()) editor.chain().focus().unsetLink().run();
    else editor.chain().focus().setLink({ href: href.trim() }).run();
  };
  const quote = () => {
    const { from, to } = editor.state.selection;
    comment?.(editor.state.doc.textBetween(from, to, '\n'));
  };
  return (
    <>
      {comment && (
        <>
          <button type="button" className="sel-btn text" aria-label={tr('ed_commentOnSel')} onMouseDown={prevent} onClick={quote}><MessageSquare size={15} /> {tr('ed_comment')}</button>
          <span className="sel-sep" />
        </>
      )}
      <Dropdown label={tr('ed_list')} trigger={<List size={15} />}>
        {(close) => (
          <>
            <Item label={tr('sl_bullet')} on={editor.isActive('bulletList')} run={() => { editor.chain().focus().toggleBulletList().run(); close(); }} />
            <Item label={tr('sl_numbered')} on={editor.isActive('orderedList')} run={() => { editor.chain().focus().toggleOrderedList().run(); close(); }} />
            <Item label={tr('sl_checklist')} on={editor.isActive('taskList')} run={() => { editor.chain().focus().toggleTaskList().run(); close(); }} />
          </>
        )}
      </Dropdown>
      <Dropdown label={tr('ed_textStyle')} className="wide" trigger={<span>{textLabel}</span>}>
        {(close) => TEXT_BLOCKS.map(([name, run, active]) => (
          <Item key={name} label={tr(name)} on={name === 'sl_normal' ? !state.heading && !state.quote && !state.code : active(editor)} run={() => { run(editor); close(); }} />
        ))}
      </Dropdown>
      <span className="sel-sep" />
      <Dropdown label={tr('ed_textColor')} trigger={<span className="sel-a" style={state.color ? { color: state.color } : undefined}>A</span>}>
        {(close) => (
          <div className="sel-colors">
            <b>{tr('ed_textColor')}</b>
            <div>
              <button type="button" className="swatch none" aria-label={tr('ed_defaultTextColor')} title={tr('ed_default')} onMouseDown={prevent} onClick={() => { editor.chain().focus().unsetColor().run(); close(); }}>A</button>
              {COLORS.map(([name, color]) => (
                <button key={name} type="button" className="swatch" aria-label={trv('ed_colorText', { name: tr(`ed_c_${name.toLowerCase()}`) })} title={tr(`ed_c_${name.toLowerCase()}`)} style={{ color }} onMouseDown={prevent} onClick={() => { editor.chain().focus().setColor(color).run(); close(); }}>A</button>
              ))}
            </div>
            <b>{tr('ed_background')}</b>
            <div>
              <button type="button" className="swatch none" aria-label={tr('ed_noBackground')} title={tr('ed_none')} onMouseDown={prevent} onClick={() => { editor.chain().focus().unsetBackgroundColor().run(); close(); }}>✕</button>
              {COLORS.map(([name, , soft]) => (
                <button key={name} type="button" className="swatch" aria-label={trv('ed_colorBg', { name: tr(`ed_c_${name.toLowerCase()}`) })} title={tr(`ed_c_${name.toLowerCase()}`)} style={{ background: soft }} onMouseDown={prevent} onClick={() => { editor.chain().focus().setBackgroundColor(soft).run(); close(); }} />
              ))}
            </div>
          </div>
        )}
      </Dropdown>
      {mark('bold', tr('ed_bold'), Bold, () => editor.chain().focus().toggleBold().run())}
      {mark('italic', tr('ed_italic'), Italic, () => editor.chain().focus().toggleItalic().run())}
      {mark('underline', tr('ed_underline'), UnderlineIcon, () => editor.chain().focus().toggleUnderline().run())}
      {mark('strike', tr('ed_strike'), Strikethrough, () => editor.chain().focus().toggleStrike().run())}
      {mark('inlineCode', tr('ed_inlineCode'), Code, () => editor.chain().focus().toggleCode().run())}
      <Dropdown label={tr('ed_align')} trigger={<AlignIcon size={15} />}>
        {(close) => ALIGNS.map(([value, name, Icon]) => (
          <Item key={value} icon={Icon} label={tr(name)} on={state.align === value} run={() => { editor.chain().focus().setTextAlign(value).run(); close(); }} />
        ))}
      </Dropdown>
      <span className="sel-sep" />
      {mark('link', tr('ed_link'), LinkIcon, link)}
      <Dropdown label={tr('ed_more')} trigger={<MoreHorizontal size={15} />}>
        {(close) => <Item label={tr('ed_clear')} run={() => { editor.chain().focus().unsetAllMarks().clearNodes().unsetTextAlign().run(); close(); }} />}
      </Dropdown>
    </>
  );
}
