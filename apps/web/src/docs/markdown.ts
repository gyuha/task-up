import type { JSONContent } from '@tiptap/core';
import { parseDescription } from '../editor/richText';

/** TipTap 문서를 Markdown으로 바꾼다. Markdown에 없는 블록(안내 상자, 열, 버튼 등)은 가까운 모양으로 풀어 쓴다. */
export function toMarkdown(content: string): string {
  const inline = (nodes: JSONContent[] = []): string => nodes.map((n) => {
    if (n.type === 'hardBreak') return '  \n';
    if (n.type === 'mention') return `${n.attrs?.kind === 'user' ? '@' : ''}${n.attrs?.label ?? ''}`;
    if (n.type === 'button') return `[${n.attrs?.label ?? ''}](${n.attrs?.href ?? ''})`;
    if (n.type !== 'text') return inline(n.content);
    let t = n.text ?? '';
    for (const m of n.marks ?? []) {
      if (m.type === 'bold') t = `**${t}**`;
      else if (m.type === 'italic') t = `*${t}*`;
      else if (m.type === 'strike') t = `~~${t}~~`;
      else if (m.type === 'code') t = `\`${t}\``;
      else if (m.type === 'link') t = `[${t}](${m.attrs?.href ?? ''})`;
    }
    return t;
  }).join('');

  const block = (n: JSONContent, indent = ''): string => {
    const kids = (n.content ?? []).map((c) => block(c, indent)).filter((s) => s !== '');
    switch (n.type) {
      case 'paragraph': return indent + inline(n.content);
      case 'heading': return `${'#'.repeat(Number(n.attrs?.level ?? 1))} ${inline(n.content)}`;
      case 'bulletList': return (n.content ?? []).map((li) => item(li, '- ', indent)).join('\n');
      case 'orderedList': return (n.content ?? []).map((li, i) => item(li, `${i + 1}. `, indent)).join('\n');
      case 'taskList': return (n.content ?? []).map((li) => item(li, `- [${li.attrs?.checked ? 'x' : ' '}] `, indent)).join('\n');
      case 'blockquote': return kids.join('\n\n').split('\n').map((l) => `> ${l}`).join('\n');
      case 'banner': return kids.join('\n\n').split('\n').map((l) => `> ${l}`).join('\n');
      case 'codeBlock': return `\`\`\`${n.attrs?.language ?? ''}\n${(n.content ?? []).map((c) => c.text ?? '').join('')}\n\`\`\``;
      case 'horizontalRule': return '---';
      case 'image': return `![${n.attrs?.alt ?? ''}](${n.attrs?.src ?? ''})`;
      case 'video': return `[${n.attrs?.title || 'video'}](${n.attrs?.src ?? ''})`;
      case 'details': return kids.join('\n\n');
      case 'detailsSummary': return `**${inline(n.content)}**`;
      default: return kids.join('\n\n');
    }
  };
  const item = (li: JSONContent, bullet: string, indent: string): string => {
    const [first, ...rest] = li.content ?? [];
    const head = `${indent}${bullet}${first ? inline(first.content) : ''}`;
    const nested = rest.map((c) => block(c, `${indent}  `));
    return [head, ...nested].join('\n');
  };
  return `${block(parseDescription(content))}\n`;
}

export const safeName = (name: string) => (name.trim() || 'Untitled').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const csvEscape = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** 간단한 CSV 읽기: 따옴표, 줄바꿈, 이중 따옴표를 처리한다. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}
