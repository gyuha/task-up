import type { Editor, Range } from '@tiptap/core';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { tr } from '../i18n';

export type SlashItem = {
  id: string; title: string; icon: string; section: 'Suggestions' | 'Text'; keywords: string; color?: string;
  run: (editor: Editor, range: Range) => void;
  /** 있으면 고르는 대신 하위 단계 목록을 연다(예: Columns → 2·3·4 Columns). */
  children?: SlashItem[];
};
const SECTIONS = ['Suggestions', 'Text'] as const;
export type SlashMenuHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

/** `/` 입력 뒤에 뜨는 블록 목록. 글자를 더 치면 좁혀지고, ↑↓·Enter로 고른다. */
export const SlashMenu = forwardRef<SlashMenuHandle, { items: SlashItem[]; query: string; choose: (item: SlashItem) => void }>(
  function SlashMenu({ items, query, choose }, ref) {
    const [index, setIndex] = useState(0);
    const [parent, setParent] = useState<SlashItem | null>(null);
    const list = useRef<HTMLDivElement>(null);
    useEffect(() => { setIndex(0); setParent(null); }, [query]);
    // 화면에 그려지는 순서(구역별 2열). 방향키 이동도 이 배치를 따른다.
    const ordered = SECTIONS.flatMap((section) => items.filter((i) => i.section === section));
    const shown = parent?.children ?? ordered;
    const rows = SECTIONS.flatMap((section) => {
      const own = ordered.filter((i) => i.section === section);
      return Array.from({ length: Math.ceil(own.length / 2) }, (_, r) => own.slice(r * 2, r * 2 + 2).map((i) => ordered.indexOf(i)));
    });
    const pick = (item: SlashItem) => {
      if (item.children) { setParent(item); setIndex(0); } else choose(item);
    };
    useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [index]);
    useImperativeHandle(ref, () => ({
      onKeyDown: (e) => {
        if (!shown.length) return false;
        const step = (n: number) => { setIndex((i) => (i + n + shown.length) % shown.length); return true; };
        // 하위 목록은 한 줄이라 ↑↓만 쓰고, 첫 목록은 같은 열의 위·아래 줄로 옮긴다.
        const vertical = (n: number) => {
          if (parent) return step(n);
          const r = rows.findIndex((row) => row.includes(index));
          const col = rows[r]?.indexOf(index) ?? 0;
          const next = rows[(r + n + rows.length) % rows.length];
          setIndex(next[Math.min(col, next.length - 1)]);
          return true;
        };
        if (e.key === 'ArrowDown') return vertical(1);
        if (e.key === 'ArrowUp') return vertical(-1);
        if (e.key === 'ArrowRight' && !parent) return step(1);
        if (e.key === 'ArrowLeft' && !parent) return step(-1);
        if (e.key === 'Enter' || e.key === 'Tab') { pick(shown[index] ?? shown[0]); return true; }
        if (e.key === 'ArrowLeft' && parent) { setParent(null); setIndex(0); return true; }
        return false;
      },
    }), [shown, index, parent, choose]);

    if (!items.length) return <div className="slash-menu" role="listbox" aria-label={tr('sl_blocks')}><p className="slash-empty">{tr('sl_noResults')}</p></div>;
    if (parent) {
      return (
        <div className="slash-menu sub" role="listbox" aria-label={parent.title}>
          {shown.map((item, i) => (
            <button
              key={item.id} type="button" role="option" aria-selected={i === index} className={i === index ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setIndex(i)} onClick={() => pick(item)}
            >
              <span className="slash-icon" aria-hidden style={item.color ? { color: item.color } : undefined}>{item.icon}</span>{item.title}
            </button>
          ))}
        </div>
      );
    }
    return (
      <div className="slash-menu" role="listbox" aria-label={tr('sl_blocks')} ref={list}>
        {SECTIONS.map((section) => {
          const own = ordered.filter((i) => i.section === section);
          return own.length > 0 && (
            <section key={section}>
              <h4>{tr(`sl_sec_${section}`)}</h4>
              <div className="slash-grid">
                {own.map((item) => (
                  <button
                    key={item.id} type="button" role="option" aria-selected={ordered[index]?.id === item.id}
                    className={ordered[index]?.id === item.id ? 'on' : ''}
                    onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setIndex(ordered.indexOf(item))} onClick={() => pick(item)}
                  >
                    <span className="slash-icon" aria-hidden style={item.color ? { color: item.color } : undefined}>{item.icon}</span>{item.title}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    );
  },
);
