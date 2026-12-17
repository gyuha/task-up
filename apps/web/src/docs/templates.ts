import type { JSONContent } from '@tiptap/core';

const text = (t: string): JSONContent[] => (t ? [{ type: 'text', text: t }] : []);
const p = (t = ''): JSONContent => ({ type: 'paragraph', content: text(t) });
const h = (level: number, t: string): JSONContent => ({ type: 'heading', attrs: { level }, content: text(t) });
const bullets = (...items: string[]): JSONContent => ({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) });
const todos = (...items: string[]): JSONContent => ({ type: 'taskList', content: items.map((t) => ({ type: 'taskItem', attrs: { checked: false }, content: [p(t)] })) });
const doc = (...content: JSONContent[]) => JSON.stringify({ type: 'doc', content });

export type BuiltinTemplate = { id: string; name: string; icon: string; title: string; content: string };

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  { id: 'meeting', name: 'Meeting notes', icon: '📝', title: 'Meeting notes', content: doc(h(2, 'Attendees'), bullets(''), h(2, 'Agenda'), bullets(''), h(2, 'Notes'), p(), h(2, 'Action items'), todos('')) },
  { id: 'todo', name: 'To-do list', icon: '✅', title: 'To-do list', content: doc(todos('', '', '')) },
  { id: 'journal', name: 'Journal', icon: '📔', title: 'Journal', content: doc(h(2, 'Today'), p(), h(2, 'Grateful for'), bullets(''), h(2, 'Tomorrow'), todos('')) },
  { id: 'project', name: 'Project plan', icon: '🗂️', title: 'Project plan', content: doc(h(2, 'Goal'), p(), h(2, 'Scope'), bullets(''), h(2, 'Milestones'), todos('', ''), h(2, 'Risks'), bullets('')) },
  { id: 'reading', name: 'Reading list', icon: '📚', title: 'Reading list', content: doc(h(2, 'To read'), todos('', ''), h(2, 'Reading'), bullets(''), h(2, 'Finished'), bullets('')) },
  { id: 'weekly', name: 'Weekly plan', icon: '📅', title: 'Weekly plan', content: doc(h(2, 'Monday'), todos(''), h(2, 'Tuesday'), todos(''), h(2, 'Wednesday'), todos(''), h(2, 'Thursday'), todos(''), h(2, 'Friday'), todos('')) },
];

export const EMOJIS = ['📄', '📝', '📘', '📙', '📗', '📕', '📚', '📔', '🗂️', '📅', '📌', '📎', '🔖', '💡', '🎯', '🚀', '⭐', '🔥', '✅', '⚙️', '🛠️', '🧪', '🧭', '🔒', '🔑', '💬', '📣', '🏠', '🌱', '🌍', '🎨', '🎵', '📷', '🧠', '💰', '📊', '📈', '🗓️', '👥', '🙂', '❤️', '🐱', '🍀', '☕'];

/** 커버 값: 'c:이름'(단색) · 'g:이름'(그라데이션) · '/api/docs/files/…'(올린 이미지) · 'https://…'(주소) */
export const COVERS: Record<string, string> = {
  'c:red': '#e16259', 'c:orange': '#f0a35e', 'c:yellow': '#f5d76e', 'c:green': '#6fbf9a', 'c:blue': '#5b9bd5', 'c:purple': '#9a7fd1', 'c:pink': '#e58fb5', 'c:gray': '#9b9a97',
  'g:sunrise': 'linear-gradient(120deg,#f6d365,#fda085)', 'g:peach': 'linear-gradient(120deg,#ffecd2,#fcb69f)', 'g:rose': 'linear-gradient(120deg,#ff9a9e,#fecfef)',
  'g:sunset': 'linear-gradient(135deg,#fa709a,#fee140)', 'g:lavender': 'linear-gradient(120deg,#a18cd1,#fbc2eb)', 'g:sky': 'linear-gradient(120deg,#a1c4fd,#c2e9fb)',
  'g:ocean': 'linear-gradient(135deg,#2193b0,#6dd5ed)', 'g:mint': 'linear-gradient(120deg,#84fab0,#8fd3f4)', 'g:forest': 'linear-gradient(135deg,#134e5e,#71b280)',
  'g:aurora': 'linear-gradient(135deg,#43cea2,#185a9d)', 'g:dusk': 'linear-gradient(135deg,#2c3e50,#fd746c)', 'g:night': 'linear-gradient(135deg,#0f2027,#203a43,#2c5364)',
  'g:grape': 'linear-gradient(135deg,#667eea,#764ba2)', 'g:candy': 'linear-gradient(135deg,#ff6a88,#ff99ac,#fcb69f)', 'g:sand': 'linear-gradient(120deg,#e6dada,#c9b8a4)', 'g:steel': 'linear-gradient(135deg,#bdc3c7,#2c3e50)',
};
const isImage = (v: string) => v.startsWith('/api/docs/files/') || /^https?:\/\//.test(v);
/** 커버를 칠하는 CSS background. 없거나 알 수 없는 값이면 빈 문자열 */
export const coverBackground = (cover: string) => (COVERS[cover] ?? (isImage(cover) ? `center / cover no-repeat url("${cover.replace(/"/g, '%22')}")` : ''));
export const isImageIcon = isImage;
