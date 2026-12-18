import { tr } from '../i18n';
export type BlockType =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'num'
  | 'todo'
  | 'toggle'
  | 'quote'
  | 'callout'
  | 'divider'
  | 'code'
  | 'equation'
  | 'table'
  | 'image'
  | 'bookmark'
  | 'embed'
  | 'toc'
  | 'breadcrumb'
  | 'database';

export interface OffidiaBlock {
  id: string;
  type: BlockType;
  html?: string;
  indent?: number;
  color?: string;
  // todo
  checked?: boolean;
  // toggle / toggle heading
  toggle?: boolean;
  open?: boolean;
  // callout
  icon?: string;
  // code
  lang?: string;
  text?: string;
  // equation
  tex?: string;
  // table
  rows?: string[][];
  hrow?: boolean;
  hcol?: boolean;
  bg?: string[][];
  colW?: (number | null)[];
  // image / embed / bookmark
  src?: string;
  url?: string;
  title?: string;
  desc?: string;
  caption?: string;
  // inline database
  db?: string;
}

export type DbPropType =
  | 'title'
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'date'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'phone'
  | 'formula'
  | 'created'
  | 'updated'
  | 'id';

export interface DbOption {
  id: string;
  name: string;
  color: string;
  group?: 'todo' | 'doing' | 'done';
}

export interface DbProp {
  id: string;
  name: string;
  type: DbPropType;
  options?: DbOption[];
  expr?: string;
  prefix?: string;
  next?: number;
  width?: number;
}

export type DbViewType =
  | 'table'
  | 'board'
  | 'list'
  | 'gallery'
  | 'calendar'
  | 'timeline'
  | 'chart'
  | 'form'
  | 'feed';

export interface DbFilter {
  prop: string;
  op: 'eq' | 'neq' | 'contains' | 'empty' | 'not_empty';
  value: string;
}

export interface DbSort {
  prop: string;
  dir: 'asc' | 'desc';
}

export interface DbView {
  id: string;
  name: string;
  type: DbViewType;
  groupBy?: string;
  dateProp?: string;
  chartType?: 'bar' | 'line' | 'donut';
  hiddenProps?: string[];
  filters?: DbFilter[];
  sorts?: DbSort[];
  calc?: Record<string, 'none' | 'count' | 'sum' | 'avg' | 'min' | 'max'>;
}

export interface DbSchema {
  props: DbProp[];
  views: DbView[];
}

export interface CommentItem {
  id: string;
  text: string;
  author: string;
  created: string;
}

export interface CommentThread {
  id: string;
  resolved?: boolean;
  items: CommentItem[];
}

export interface OffidiaPage {
  id: string;
  title: string;
  icon: string;
  parent: string | null;
  blocks: OffidiaBlock[];
  created: string;
  updated: string;
  cover?: string;
  coverPos?: number;
  font?: 'sans' | 'serif' | 'mono';
  smallText?: boolean;
  fullWidth?: boolean;
  locked?: boolean;
  fav?: number;
  comments?: CommentThread[];
  db?: DbSchema;
  props?: Record<string, unknown>;
}

export interface TrashEntry {
  id: string;
  at: string;
  root: string;
  from: string | null;
  pages: OffidiaPage[];
}

export interface PageTemplate {
  id: string;
  name: string;
  icon: string;
  created: string;
  blocks: OffidiaBlock[];
}

export interface HistoryEntry {
  id: string;
  page: string;
  at: string;
  title: string;
  icon: string;
  blocks: OffidiaBlock[];
}

export interface OffidiaDoc {
  format: 'offidia/notes';
  version: 1;
  docId: string;
  title: string;
  icon: string;
  home: string;
  modified: string;
  pages: OffidiaPage[];
  assets: Record<string, string>;
  trash: TrashEntry[];
  templates: PageTemplate[];
  history: HistoryEntry[];
}

export const BLOCK_COLORS = [
  { id: '', label: 'Default' },
  { id: 'gray', label: 'Gray' },
  { id: 'brown', label: 'Brown' },
  { id: 'orange', label: 'Orange' },
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
  { id: 'purple', label: 'Purple' },
  { id: 'pink', label: 'Pink' },
  { id: 'red', label: 'Red' },
] as const;

export const COVER_PRESETS = [
  { id: 'preset:slate', label: 'Slate', css: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)' },
  { id: 'preset:ocean', label: 'Ocean', css: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)' },
  { id: 'preset:sunset', label: 'Sunset', css: 'linear-gradient(135deg, #f97316 0%, #db2777 100%)' },
  { id: 'preset:forest', label: 'Forest', css: 'linear-gradient(135deg, #10b981 0%, #047857 100%)' },
  { id: 'preset:lavender', label: 'Lavender', css: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)' },
  { id: 'preset:sand', label: 'Sand', css: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)' },
  { id: 'preset:rose', label: 'Rose', css: 'linear-gradient(135deg, #f43f5e 0%, #9f1239 100%)' },
  { id: 'preset:paper', label: 'Paper', css: 'linear-gradient(135deg, #e7e5e4 0%, #d6d3d1 100%)' },
] as const;

export const EMOJI_PRESETS = [
  '📄', '📝', '📒', '📚', '💡', '🚀', '🎯', '✅', '📌', '🔥',
  '⭐', '✨', '📊', '📈', '📅', '🗂️', '🧩', '⚙️', '🛠️', '🎨',
  '💬', '🔍', '🏠', '🌍', '💻', '📦', '🎉', '❤️', '🔒', '🧪',
];

export const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  gray: { bg: 'var(--b-gray)', fg: 'var(--t-gray)' },
  brown: { bg: 'var(--b-brown)', fg: 'var(--t-brown)' },
  orange: { bg: 'var(--b-orange)', fg: 'var(--t-orange)' },
  yellow: { bg: 'var(--b-yellow)', fg: 'var(--t-yellow)' },
  green: { bg: 'var(--b-green)', fg: 'var(--t-green)' },
  blue: { bg: 'var(--b-blue)', fg: 'var(--t-blue)' },
  purple: { bg: 'var(--b-purple)', fg: 'var(--t-purple)' },
  pink: { bg: 'var(--b-pink)', fg: 'var(--t-pink)' },
  red: { bg: 'var(--b-red)', fg: 'var(--t-red)' },
};

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createBlock(type: BlockType = 'p', partial: Partial<OffidiaBlock> = {}): OffidiaBlock {
  const base: OffidiaBlock = { id: uid('b'), type, html: '', ...partial };
  if (type === 'todo' && base.checked === undefined) base.checked = false;
  if (type === 'toggle' && base.open === undefined) base.open = true;
  if (type === 'callout' && !base.icon) base.icon = '💡';
  if (type === 'code' && !base.lang) base.lang = 'typescript';
  if (type === 'table' && !base.rows) {
    base.rows = [
      [1, 2, 3].map((n) => `${tr('columnLabel')} ${n}`),
      ['', '', ''],
    ];
    base.hrow = true;
  }
  return base;
}

export function createPage(partial: Partial<OffidiaPage> = {}): OffidiaPage {
  const now = new Date().toISOString();
  return {
    id: uid('p'),
    title: '',
    icon: '',
    parent: null,
    blocks: [createBlock('p')],
    created: now,
    updated: now,
    ...partial,
  };
}

export function createDefaultDb(): DbSchema {
  return {
    props: [
      { id: 'title', name: tr('dbName'), type: 'title', width: 240 },
      {
        id: 'status',
        name: tr('dbStatus'),
        type: 'status',
        width: 130,
        options: [
          { id: 'todo', name: tr('stTodo'), color: 'gray', group: 'todo' },
          { id: 'doing', name: tr('stDoing'), color: 'blue', group: 'doing' },
          { id: 'done', name: tr('stDone'), color: 'green', group: 'done' },
        ],
      },
      {
        id: 'priority',
        name: tr('dbPriority'),
        type: 'select',
        width: 110,
        options: [
          { id: 'high', name: tr('prHigh'), color: 'red' },
          { id: 'med', name: tr('prMed'), color: 'yellow' },
          { id: 'low', name: tr('prLow'), color: 'gray' },
        ],
      },
      { id: 'due', name: tr('dbDue'), type: 'date', width: 140 },
      { id: 'done', name: tr('dbChecked'), type: 'checkbox', width: 85 },
    ],
    views: [
      { id: uid('v'), name: tr('vTable'), type: 'table' },
      { id: uid('v'), name: tr('vBoard'), type: 'board', groupBy: 'status' },
      { id: uid('v'), name: tr('vList'), type: 'list' },
      { id: uid('v'), name: tr('vGallery'), type: 'gallery' },
      { id: uid('v'), name: tr('vCalendar'), type: 'calendar', dateProp: 'due' },
      { id: uid('v'), name: tr('vTimeline'), type: 'timeline', dateProp: 'due' },
      { id: uid('v'), name: tr('vChart'), type: 'chart', groupBy: 'status', chartType: 'bar' },
      { id: uid('v'), name: tr('vForm'), type: 'form' },
      { id: uid('v'), name: tr('vFeed'), type: 'feed' },
    ],
  };
}

export function createDefaultDoc(): OffidiaDoc {
  const now = new Date().toISOString();
  const homeId = 'p_home';
  const dbId = 'p_launch_db';
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  return {
    format: 'offidia/notes',
    version: 1,
    docId: uid('doc'),
    title: 'Docs',
    icon: '📒',
    home: homeId,
    modified: now,
    assets: {},
    trash: [],
    templates: [],
    history: [],
    pages: [
      {
        id: homeId,
        title: 'Welcome to Docs',
        icon: '📒',
        cover: 'preset:ocean',
        parent: null,
        created: now,
        updated: now,
        fav: 1,
        blocks: [
          createBlock('callout', {
            icon: '✨',
            color: 'blue',
            html: 'Type <code>/</code> for the block menu, or use Markdown shortcuts like <code># </code>, <code>- </code>, <code>[] </code>, <code>&gt; </code>, and <code>---</code>.',
          }),
          createBlock('h2', { html: 'Quick Start' }),
          createBlock('todo', { html: 'Try typing <b>/</b> on a new line to insert headings, callouts, tables, code, or databases', checked: false }),
          createBlock('todo', { html: 'Select any text to open the inline formatting toolbar', checked: false }),
          createBlock('todo', { html: 'Press <code>Ctrl+P</code> (or <code>⌘P</code>) to search across all pages and database rows', checked: false }),
          createBlock('divider'),
          createBlock('h2', { html: 'Launch Plan (Inline Database)' }),
          createBlock('database', { db: dbId }),
        ],
      },
      {
        id: dbId,
        title: 'Launch Plan',
        icon: '🚀',
        parent: homeId,
        created: now,
        updated: now,
        blocks: [createBlock('p', { html: 'Track milestones across Table, Board, Calendar, Timeline, Chart, Form, and Feed views.' })],
        db: createDefaultDb(),
      },
      {
        id: uid('p'),
        title: 'Finalize release notes',
        icon: '📝',
        parent: dbId,
        created: now,
        updated: now,
        blocks: [createBlock('p', { html: 'Draft and review the changelog before launch.' })],
        props: { status: 'doing', priority: 'high', due: today, done: false },
      },
      {
        id: uid('p'),
        title: 'Design system QA',
        icon: '🎨',
        parent: dbId,
        created: now,
        updated: now,
        blocks: [createBlock('p', { html: 'Verify light and dark theme contrast across all views.' })],
        props: { status: 'todo', priority: 'med', due: nextWeek, done: false },
      },
      {
        id: uid('p'),
        title: 'Ship v1.0',
        icon: '✅',
        parent: dbId,
        created: now,
        updated: now,
        blocks: [createBlock('p', { html: 'Published and announced to the team.' })],
        props: { status: 'done', priority: 'high', due: today, done: true },
      },
    ],
  };
}

export function stripHtml(html = ''): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
