import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { tr } from '../i18n';
import { Avatar } from '../ui';
import type { User } from '../api';

export type MentionItem = { id: string; kind: 'user' | 'task'; targetId: number; label: string; user?: User };
export type MentionMenuHandle = { onKeyDown: (event: KeyboardEvent) => boolean };

const TABS = [['all', 'ed_all'], ['task', 'tm_tasks'], ['user', 'peopleMenu']] as const;

/** `@` 뒤에 뜨는 목록. 사람과 태스크를 탭으로 거르고, ↑↓·Enter로 고른다. */
export const MentionMenu = forwardRef<MentionMenuHandle, { items: MentionItem[]; query: string; choose: (item: MentionItem) => void }>(
  function MentionMenu({ items, query, choose }, ref) {
    const [tab, setTab] = useState<(typeof TABS)[number][0]>('all');
    const [index, setIndex] = useState(0);
    const list = useRef<HTMLDivElement>(null);
    const shown = tab === 'all' ? items : items.filter((i) => i.kind === tab);
    useEffect(() => setIndex(0), [query, tab]);
    useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [index]);
    useImperativeHandle(ref, () => ({
      onKeyDown: (e) => {
        const step = (n: number) => { if (shown.length) setIndex((i) => (i + n + shown.length) % shown.length); return true; };
        if (e.key === 'ArrowDown') return step(1);
        if (e.key === 'ArrowUp') return step(-1);
        if (e.key === 'ArrowRight' && !query) { setTab(TABS[(TABS.findIndex(([k]) => k === tab) + 1) % TABS.length][0]); return true; }
        if (e.key === 'Enter' || e.key === 'Tab') { if (shown[index]) choose(shown[index]); return shown.length > 0; }
        return false;
      },
    }), [shown, index, tab, query, choose]);

    const groups = [['user', 'peopleMenu'], ['task', 'tm_tasks']] as const;
    return (
      <div className="slash-menu mention-menu" role="listbox" aria-label={tr('ed_mention')}>
        <div className="mention-tabs" role="tablist">
          {TABS.map(([key, name]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onClick={() => setTab(key)}>{tr(name)}</button>
          ))}
        </div>
        <div ref={list}>
          {shown.length === 0 && <p className="slash-empty">{tr('sl_noResults')}</p>}
          {groups.map(([kind, title]) => {
            const rows = shown.filter((i) => i.kind === kind);
            return rows.length > 0 && (
              <section key={kind}>
                <h4>{tr(title)}</h4>
                {rows.map((item) => (
                  <button key={item.id} type="button" role="option" aria-selected={shown[index]?.id === item.id}
                    className={`mention-row${shown[index]?.id === item.id ? ' on' : ''}`}
                    onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setIndex(shown.indexOf(item))} onClick={() => choose(item)}>
                    {item.user ? <Avatar user={item.user} size={22} /> : <span className="slash-icon" aria-hidden>▢</span>}
                    <span className="ellipsis">{item.label}</span>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    );
  },
);
