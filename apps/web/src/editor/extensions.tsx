import { matchesText } from '../hangul';
import { Extension, Node, mergeAttributes, type Editor, type JSONContent, type Range } from '@tiptap/core';
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state';
import { ReactRenderer } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Suggestion } from '@tiptap/suggestion';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style';
import { tr, trEn, trv } from '../i18n';
import { openLightbox } from '../Lightbox';
import { MermaidCharts } from './mermaid';
import { MentionMenu, type MentionItem, type MentionMenuHandle } from './MentionMenu';
import { SlashMenu, type SlashItem, type SlashMenuHandle } from './SlashMenu';

export const BANNER_COLORS = ['red', 'orange', 'yellow', 'blue', 'purple', 'pink', 'green', 'grey'] as const;

/** 색 있는 안내 상자(진한 것과 옅은 것). 왼쪽 책갈피를 누르면 색이 바뀐다. */
const Banner = Node.create({
  name: 'banner',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() { return { color: { default: 'blue' }, strong: { default: false } }; },
  parseHTML() { return [{ tag: 'div[data-banner]', getAttrs: (el) => ({ color: (el as HTMLElement).dataset.color, strong: (el as HTMLElement).dataset.strong === 'true' }) }]; },
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-banner': '', 'data-color': node.attrs.color, 'data-strong': String(node.attrs.strong), class: 'banner' }), 0];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('div');
      const kind = document.createElement('button');
      const body = document.createElement('div');
      kind.type = 'button';
      kind.contentEditable = 'false';
      kind.className = 'banner-kind';
      kind.textContent = '🔖';
      kind.title = tr('ed_bannerColor');
      kind.addEventListener('mousedown', (e) => e.preventDefault());
      let current = node;
      const paint = () => { dom.className = 'banner'; dom.dataset.color = current.attrs.color; dom.dataset.strong = String(current.attrs.strong); };
      kind.addEventListener('click', () => {
        const pos = getPos();
        if (pos === undefined || !editor.isEditable) return;
        const next = BANNER_COLORS[(BANNER_COLORS.indexOf(current.attrs.color) + 1) % BANNER_COLORS.length];
        editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'color', next));
      });
      body.className = 'banner-body';
      dom.append(kind, body);
      paint();
      return {
        dom, contentDOM: body,
        update: (updated) => {
          if (updated.type !== node.type) return false;
          current = updated;
          paint();
          return true;
        },
      };
    };
  },
});

/** 나란히 놓인 열. 열마다 블록을 자유롭게 넣는다. */
const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  parseHTML() { return [{ tag: 'div[data-column]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-column': '', class: 'column' }), 0]; },
});

const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  defining: true,
  parseHTML() { return [{ tag: 'div[data-columns]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-columns': '', class: 'columns' }), 0]; },
});

/** 글줄 안에 놓는 버튼 모양 링크. 누르면 이름과 주소를 고치고, Ctrl/⌘ 키와 함께 누르면 연다. */
const Button = Node.create({
  name: 'button',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() { return { label: { default: 'Button' }, href: { default: '' } }; },
  parseHTML() { return [{ tag: 'a[data-button]', getAttrs: (el) => ({ label: (el as HTMLElement).textContent, href: (el as HTMLElement).getAttribute('href') }) }]; },
  renderHTML({ node }) {
    return ['a', { 'data-button': '', class: 'editor-button', href: node.attrs.href, target: '_blank', rel: 'noreferrer' }, node.attrs.label];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('a');
      dom.className = 'editor-button';
      dom.title = 'Click to edit, Ctrl/⌘+click to open';
      let current = node;
      const paint = () => { dom.textContent = current.attrs.label; };
      dom.addEventListener('click', (e) => {
        e.preventDefault();
        if (e.metaKey || e.ctrlKey || !editor.isEditable) {
          if (/^https?:\/\//.test(current.attrs.href)) window.open(current.attrs.href, '_blank', 'noreferrer');
          return;
        }
        const label = window.prompt(tr('ed_buttonLabelPrompt'), current.attrs.label);
        if (label === null) return;
        const href = window.prompt(tr('ed_buttonLinkPrompt'), current.attrs.href);
        const pos = getPos();
        if (href === null || pos === undefined) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { label: label.trim() || 'Button', href: href.trim() }));
      });
      paint();
      return { dom, update: (updated) => { if (updated.type !== node.type) return false; current = updated; paint(); return true; } };
    };
  },
});

export type MentionSource = {
  users: () => { id: number; name: string; email: string; color: string }[];
  tasks: (query: string) => Promise<{ id: number; title: string }[]>;
  open: (taskId: number) => void;
};

/** 글줄 안의 @사람 또는 태스크 링크. 만든 때의 이름을 그대로 간직하고, 태스크는 누르면 연다. */
const Mention = (source: MentionSource) => Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() { return { kind: { default: 'task' }, id: { default: 0 }, label: { default: '' } }; },
  parseHTML() { return [{ tag: 'span[data-mention]', getAttrs: (el) => ({ kind: (el as HTMLElement).dataset.kind, id: Number((el as HTMLElement).dataset.id), label: (el as HTMLElement).textContent }) }]; },
  renderHTML({ node }) {
    return ['span', { 'data-mention': '', 'data-kind': node.attrs.kind, 'data-id': node.attrs.id, class: `mention mention-${node.attrs.kind}` }, node.attrs.kind === 'user' ? `@${node.attrs.label}` : node.attrs.label];
  },
  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement('span');
      let current = node;
      const paint = () => {
        dom.className = `mention mention-${current.attrs.kind}`;
        dom.textContent = current.attrs.kind === 'user' ? `@${current.attrs.label}` : current.attrs.label;
        dom.title = current.attrs.kind === 'task' ? tr('ed_openTask') : '';
      };
      dom.addEventListener('click', () => {
        if (current.attrs.kind !== 'task') return;
        editor.commands.blur(); // 열기 전에 쓰던 글이 저장되게 한다.
        source.open(current.attrs.id);
      });
      paint();
      return { dom, update: (updated) => { if (updated.type !== node.type) return false; current = updated; paint(); return true; } };
    };
  },
  addProseMirrorPlugins() {
    return [Suggestion<MentionItem, MentionItem>({
      editor: this.editor,
      pluginKey: new PluginKey('mentionMenu'),
      char: '@',
      allowSpaces: true, // 태스크 제목에는 공백이 있다
      items: async ({ query }) => {
        const q = query.trim().toLowerCase();
        const users: MentionItem[] = source.users().filter((u) => matchesText(u.name, q))
          .map((u) => ({ id: `user-${u.id}`, kind: 'user', targetId: u.id, label: u.name, user: u }));
        const tasks: MentionItem[] = (await source.tasks(q).catch(() => []))
          .map((t) => ({ id: `task-${t.id}`, kind: 'task', targetId: t.id, label: t.title }));
        return [...users, ...tasks];
      },
      command: ({ editor, range, props }) => {
        editor.chain().focus().insertContentAt(range, [{ type: 'mention', attrs: { kind: props.kind, id: props.targetId, label: props.label } }, { type: 'text', text: ' ' }]).run();
      },
      render: () => {
        let renderer: ReactRenderer<MentionMenuHandle> | undefined;
        const place = (rect: (() => DOMRect | null) | null | undefined) => {
          const box = rect?.();
          if (!renderer || !box) return;
          const el = renderer.element as HTMLElement;
          el.style.position = 'fixed';
          el.style.zIndex = '70';
          el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - 600))}px`;
          const below = box.bottom + 6;
          el.style.top = `${below + 380 > window.innerHeight ? Math.max(8, box.top - 386) : below}px`;
        };
        const propsOf = (p: { items: MentionItem[]; query: string; command: (i: MentionItem) => void }) => ({ items: p.items, query: p.query, choose: (item: MentionItem) => p.command(item) });
        return {
          onStart: (props) => {
            renderer = new ReactRenderer(MentionMenu, { props: propsOf(props), editor: props.editor });
            document.body.append(renderer.element);
            place(props.clientRect);
          },
          onUpdate: (props) => { renderer?.updateProps(propsOf(props)); place(props.clientRect); },
          onKeyDown: ({ event }) => {
            if (event.key === 'Escape') { event.stopPropagation(); return false; }
            return renderer?.ref?.onKeyDown(event) ?? false;
          },
          onExit: () => { renderer?.destroy(); renderer?.element.remove(); renderer = undefined; },
        };
      },
    })];
  },
});

export type UploadFile = (file: File) => Promise<{ id: number; name: string; mime: string; url?: string } | undefined>;

/** url은 첨부가 아닌 곳(Docs)에 올린 파일의 주소다. */
type Saved = { id: number; name: string; mime: string; url?: string };

/** 올라간 파일을 본문에 어떻게 보일지: 이미지·영상은 그대로, 나머지는 내려받는 링크. */
export function mediaContent({ id, name, mime, url }: Saved): JSONContent {
  const src = url ?? `/api/attachments/${id}`;
  if (/^image\/(png|jpeg|gif|webp)$/.test(mime)) return { type: 'image', attrs: { src, alt: name } };
  if (/^video\/(mp4|webm)$/.test(mime)) return { type: 'video', attrs: { src, title: name } };
  return { type: 'text', text: name, marks: [{ type: 'link', attrs: { href: src } }] };
}

/** 영상. 블록 하나로 놓이고 재생 컨트롤을 보인다. */
const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() { return { src: { default: '' }, title: { default: '' } }; },
  parseHTML() { return [{ tag: 'video[src]' }]; },
  renderHTML({ node }) { return ['video', { src: node.attrs.src, title: node.attrs.title, controls: 'true', preload: 'metadata' }]; },
});

/** 본문의 이미지를 크게 본다. 읽기 전용(댓글)에서는 한 번, 편집 중에는 더블클릭으로 연다(한 번 누르면 선택). */
const ImageViewer = Extension.create({
  name: 'imageViewer',
  addProseMirrorPlugins() {
    const editor = this.editor;
    const open = (event: Event) => {
      const target = event.target as HTMLElement;
      if (target.tagName !== 'IMG') return false;
      openLightbox((target as HTMLImageElement).getAttribute('src') ?? '', (target as HTMLImageElement).alt);
      return true;
    };
    return [new Plugin({
      key: new PluginKey('imageViewer'),
      props: { handleDOMEvents: {
        click: (_view, event) => (editor.isEditable ? false : open(event)),
        dblclick: (_view, event) => open(event),
      } },
    })];
  },
});

/** 첨부 목록에서 끈 파일. 이미 올라간 파일이라 다시 올리지 않고 그 주소를 본문에 넣는다. */
export const ATTACHMENT_DRAG = 'application/x-taskup-attachment';

/**
 * 올린 파일을 본문에 넣는다. 편집기는 포커스를 얻을 때의 내용과 달라져야 저장하므로, 넣기 전에 먼저 포커스한다.
 * (`chain().focus()`의 포커스는 나중에 일어나 넣은 뒤의 내용을 처음 값으로 기억한다.)
 */
function insertSaved(editor: Editor, saved: Saved, at: number | null) {
  editor.view.focus();
  if (at === null) editor.chain().focus().insertContent(mediaContent(saved)).run();
  else editor.chain().focus().insertContentAt(at, mediaContent(saved)).run();
  // 이미지·영상을 넣으면 그 블록이 선택된 채라, 이어서 넣는 파일이 덮어쓴다. 커서를 그 뒤로 옮긴다.
  const { state, view } = editor;
  if (state.selection instanceof NodeSelection) view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(state.selection.to), 1)));
}

/** 파일을 끌어다 놓거나 붙여넣으면 올려서 놓은 자리에 넣는다. */
function DropFiles(upload: UploadFile) {
  return Extension.create({
    name: 'dropFiles',
    addProseMirrorPlugins() {
      const editor = this.editor;
      const insert = async (files: File[], at: number | null) => {
        for (const file of files) {
          const saved = await upload(file);
          if (!saved) continue;
          insertSaved(editor, saved, at);
          at = null;
        }
      };
      return [new Plugin({
        key: new PluginKey('dropFiles'),
        props: {
          handleDrop: (view, event) => {
            const files = [...(event.dataTransfer?.files ?? [])];
            view.dom.classList.remove('drop-active');
            const attached = event.dataTransfer?.getData(ATTACHMENT_DRAG);
            if (attached && editor.isEditable) {
              // 브라우저는 끈 이미지를 파일로도 넘기므로, 파일 올리기보다 먼저 확인해야 첨부가 늘지 않는다.
              event.preventDefault();
              const { id, name, mime } = JSON.parse(attached) as Saved;
              insertSaved(editor, { id, name, mime }, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null);
              return true;
            }
            if (!files.length || !editor.isEditable) return false;
            event.preventDefault();
            void insert(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null);
            return true;
          },
          handlePaste: (_view, event) => {
            const files = [...(event.clipboardData?.files ?? [])];
            if (!files.length || !editor.isEditable) return false;
            event.preventDefault();
            void insert(files, null);
            return true;
          },
          handleDOMEvents: {
            dragover: (view, event) => { if (event.dataTransfer?.types.includes('Files')) view.dom.classList.add('drop-active'); return false; },
            dragleave: (view) => { view.dom.classList.remove('drop-active'); return false; },
          },
        },
      })];
    },
  });
}

function pickFile(accept: string): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => resolve(input.files?.[0]), { once: true });
    input.addEventListener('cancel', () => resolve(undefined), { once: true });
    input.click();
  });
}

export function slashItems(upload: UploadFile): SlashItem[] {
  const insertMedia = (accept: string) => async (editor: Editor, range: Range) => {
    editor.chain().focus().deleteRange(range).run();
    const file = await pickFile(accept);
    const saved = file && (await upload(file));
    if (saved) insertSaved(editor, saved, null);
  };
  const chain = (e: Editor, r: Range) => e.chain().focus().deleteRange(r);
  const items: SlashItem[] = [
    { id: 'checklist', title: tr('sl_checklist'), icon: '☑', section: 'Suggestions', keywords: 'todo task', run: (e, r) => void chain(e, r).toggleTaskList().run() },
    { id: 'columns', title: tr('sl_columns'), icon: '▥', section: 'Suggestions', keywords: 'layout', run: () => {}, children: [
      ...([2, 3, 4] as const).map((count): SlashItem => ({ id: `columns-${count}`, title: trv('sl_columnsN', { count: String(count) }), icon: '▥', section: 'Suggestions', keywords: '', run: (e, r) => void chain(e, r).insertContent({
      type: 'columns', content: Array.from({ length: count }, () => ({ type: 'column', content: [{ type: 'paragraph' }] })),
    }).command(({ tr, dispatch }) => {
      // 삽입 뒤 커서는 마지막 열에 있다. 첫 열의 첫 단락으로 옮긴다.
      const { $from } = tr.selection;
      for (let d = $from.depth; d > 0; d--) {
        if ($from.node(d).type.name === 'columns') { dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.start(d) + 2))); break; }
      }
      return true;
    }).run() }))
    ] },
    { id: 'banners', title: tr('sl_banners'), icon: '🔖', section: 'Suggestions', keywords: 'callout note color', run: () => {}, children: [true, false].flatMap((strong) => BANNER_COLORS.map((color): SlashItem => ({
      id: `banner-${strong ? 'strong-' : ''}${color}`, title: trv(strong ? 'sl_strongBanner' : 'sl_banner', { color: strong ? tr(`ed_c_${color}`).toLowerCase() : tr(`ed_c_${color}`) }), icon: '■', color: `var(--banner-${color}${strong ? '' : '-soft'})`,
      section: 'Suggestions', keywords: '',
      run: (e, r) => void chain(e, r).insertContent({ type: 'banner', attrs: { color, strong }, content: [{ type: 'paragraph' }] }).run(),
    }))) },
    { id: 'toggle', title: tr('sl_toggle'), icon: '▸', section: 'Suggestions', keywords: 'collapse details', run: (e, r) => void chain(e, r).setDetails().run() },
    { id: 'button', title: tr('sl_button'), icon: '🔘', section: 'Suggestions', keywords: 'link cta', run: (e, r) => {
      chain(e, r).run();
      const label = window.prompt(tr('ed_buttonLabelPrompt'), 'Button');
      if (label === null) return;
      const href = window.prompt(tr('ed_buttonLinkPrompt'), 'https://');
      if (href === null) return;
      e.chain().focus().insertContent({ type: 'button', attrs: { label: label.trim() || 'Button', href: href.trim() } }).run();
    } },
    { id: 'image', title: tr('sl_image'), icon: '🖼', section: 'Suggestions', keywords: 'picture photo upload', run: (e, r) => void insertMedia('image/png,image/jpeg,image/gif,image/webp')(e, r) },
    { id: 'video', title: tr('sl_video'), icon: '🎬', section: 'Suggestions', keywords: 'movie mp4 upload', run: (e, r) => void insertMedia('video/mp4,video/webm')(e, r) },
    { id: 'file', title: tr('sl_file'), icon: '📎', section: 'Suggestions', keywords: 'attachment upload', run: (e, r) => void insertMedia('')(e, r) },
    { id: 'normal', title: tr('sl_normal'), icon: 'T', section: 'Text', keywords: 'paragraph', run: (e, r) => void chain(e, r).setParagraph().run() },
    { id: 'h1', title: tr('sl_h1'), icon: 'H₁', section: 'Text', keywords: 'title', run: (e, r) => void chain(e, r).setHeading({ level: 1 }).run() },
    { id: 'h2', title: tr('sl_h2'), icon: 'H₂', section: 'Text', keywords: 'title', run: (e, r) => void chain(e, r).setHeading({ level: 2 }).run() },
    { id: 'h3', title: tr('sl_h3'), icon: 'H₃', section: 'Text', keywords: 'title', run: (e, r) => void chain(e, r).setHeading({ level: 3 }).run() },
    { id: 'bullet', title: tr('sl_bullet'), icon: '•', section: 'Text', keywords: 'unordered', run: (e, r) => void chain(e, r).toggleBulletList().run() },
    { id: 'numbered', title: tr('sl_numbered'), icon: '1.', section: 'Text', keywords: 'ordered', run: (e, r) => void chain(e, r).toggleOrderedList().run() },
    { id: 'quote', title: tr('sl_quote'), icon: '❝', section: 'Text', keywords: 'blockquote', run: (e, r) => void chain(e, r).setBlockquote().run() },
    { id: 'code', title: tr('sl_code'), icon: '</>', section: 'Text', keywords: 'pre', run: (e, r) => void chain(e, r).setCodeBlock().run() },
    { id: 'divider', title: tr('sl_divider'), icon: '—', section: 'Text', keywords: 'line rule hr', run: (e, r) => void chain(e, r).setHorizontalRule().run() },
  ];
  // 영어 이름으로도 찾을 수 있게, 영어 제목을 검색어에 덧붙인다.
  const withEnglish = (list: SlashItem[]): SlashItem[] => list.map((i) => ({ ...i, keywords: `${i.keywords} ${trEn(i.id.startsWith('columns-') ? 'sl_columns' : i.id.startsWith('banner-') ? 'sl_banners' : `sl_${i.id}`)}`, ...(i.children ? { children: withEnglish(i.children) } : {}) }));
  return withEnglish(items);
}

/** 빈 줄이나 공백 뒤에 `/`를 치면 블록 메뉴를 연다. */
function Slash(upload: UploadFile, extra: SlashItem[] = []) {
  return Extension.create({
    name: 'slashMenu',
    addProseMirrorPlugins() {
      const all = [...slashItems(upload), ...extra];
      return [Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey('slashMenu'),
        char: '/',
        allowSpaces: false,
        items: ({ query }) => {
          const q = query.trim().toLowerCase();
          return q ? all.filter((i) => `${i.title} ${i.keywords}`.toLowerCase().includes(q)) : all;
        },
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let renderer: ReactRenderer<SlashMenuHandle> | undefined;
          const place = (rect: (() => DOMRect | null) | null | undefined) => {
            const box = rect?.();
            if (!renderer || !box) return;
            const el = renderer.element as HTMLElement;
            el.style.position = 'fixed';
            el.style.zIndex = '70';
            el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - 600))}px`;
            const below = box.bottom + 6;
            el.style.top = `${below + 360 > window.innerHeight ? Math.max(8, box.top - 366) : below}px`;
          };
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashMenu, { props: { items: props.items, query: props.query, choose: (item: SlashItem) => props.command(item) }, editor: props.editor });
              document.body.append(renderer.element);
              place(props.clientRect);
            },
            onUpdate: (props) => {
              renderer?.updateProps({ items: props.items, query: props.query, choose: (item: SlashItem) => props.command(item) });
              place(props.clientRect);
            },
            onKeyDown: ({ event }) => {
              if (event.key === 'Escape') { event.stopPropagation(); return false; }
              return renderer?.ref?.onKeyDown(event) ?? false;
            },
            onExit: () => { renderer?.destroy(); renderer?.element.remove(); renderer = undefined; },
          };
        },
      })];
    },
  });
}

/** 편집기를 쓰는 화면이 더하는 블록과 `/` 메뉴 항목(Docs의 연결된 데이터베이스 보기 등) */
export type EditorExtras = { extensions?: Node[]; slash?: SlashItem[] };

export function editorExtensions(upload: UploadFile, mentions: MentionSource, placeholder = tr('ed_placeholder'), extras: EditorExtras = {}) {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noreferrer' } } }),
    TaskList, TaskItem.configure({ nested: true }),
    Table, TableRow, TableHeader, TableCell, // 표. 스킬(CLI)이 남긴 마크다운 표를 보여 주고, 쓸 때는 Tab으로 칸을 옮긴다.
    Image.configure({ allowBase64: false, resize: { enabled: true, directions: ['bottom-right', 'bottom-left', 'top-right', 'top-left'], minWidth: 60, minHeight: 40, alwaysPreserveAspectRatio: true } }),
    Details.configure({ persist: true }), DetailsSummary, DetailsContent,
    TextStyle, Color, BackgroundColor, TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Video, Banner, Columns, Column, Button,
    Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'detailsSummary' ? tr('ed_toggleTitle') : placeholder) }),
    Slash(upload, extras.slash), Mention(mentions), DropFiles(upload), ImageViewer, MermaidCharts,
    ...(extras.extensions ?? []),
  ];
}
