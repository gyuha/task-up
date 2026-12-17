import type { Editor, Range } from '@tiptap/core';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

export type SlashItem = {
  id: string; title: string; icon: string; section: 'Suggestions' | 'Text'; keywords: string; color?: string;
  run: (editor: Editor, range: Range) => void;
  /** 있으면 고르는 대신 하위 단계 목록을 연다(예: Columns → 2·3·4 Columns). */
  children?: SlashItem[];
};
export type SlashMenuHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

/** `/` 입력 뒤에 뜨는 블록 목록. 글자를 더 치면 좁혀지고, ↑↓·Enter로 고른다. */
export const SlashMenu = forwardRef<SlashMenuHandle, { items: SlashItem[]; query: string; choose: (item: SlashItem) => void }>(
  function SlashMenu({ items, query, choose }, ref) {
    const [index, setIndex] = useState(0);
    const [parent, setParent] = useState<SlashItem | null>(null);
    const list = useRef<HTMLDivElement>(null);
    useEffect(() => { setIndex(0); setParent(null); }, [query]);
    const shown = parent?.children ?? items;
    const pick = (item: SlashItem) => {
      if (item.children) { setParent(item); setIndex(0); } else choose(item);
    };
    useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [index]);
    useImperativeHandle(ref, () => ({
      onKeyDown: (e) => {
        if (!shown.length) return false;
        const step = (n: number) => { setIndex((i) => (i + n + shown.length) % shown.length); return true; };
        if (e.key === 'ArrowDown') return step(1);
        if (e.key === 'ArrowUp') return step(-1);
        if (e.key === 'Enter' || e.key === 'Tab') { pick(shown[index] ?? shown[0]); return true; }
        if (e.key === 'ArrowLeft' && parent) { setParent(null); setIndex(0); return true; }
        return false;
      },
    }), [shown, index, parent, choose]);

    if (!items.length) return <div className="slash-menu" role="listbox" aria-label="Blocks"><p className="slash-empty">No results</p></div>;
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
    const sections = ['Suggestions', 'Text'] as const;
    return (
      <div className="slash-menu" role="listbox" aria-label="Blocks" ref={list}>
        {sections.map((section) => {
          const rows = items.filter((i) => i.section === section);
          return rows.length > 0 && (
            <section key={section}>
              <h4>{section}</h4>
              <div className="slash-grid">
                {rows.map((item) => (
                  <button
                    key={item.id} type="button" role="option" aria-selected={items[index]?.id === item.id}
                    className={items[index]?.id === item.id ? 'on' : ''}
                    onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setIndex(items.indexOf(item))} onClick={() => pick(item)}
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
