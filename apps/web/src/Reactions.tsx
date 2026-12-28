import { useQuery } from '@tanstack/react-query';
import { Clock, Dumbbell, Flag, Hand, Hash, Lightbulb, PawPrint, Pizza, Plane, Search, Smile, SmilePlus, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSend, type Reaction, type User } from './api';
import { useList } from './context';
import { matchesText } from './hangul';
import { tr, trf, useI18n } from './i18n';
import { Avatar, Popover } from './ui';

/** emojibase의 분류 번호와 아이콘. 2번은 피부색 같은 조각이라 뺀다. */
const GROUPS: [id: number, icon: LucideIcon][] = [
  [0, Smile], [1, Hand], [3, PawPrint], [4, Pizza], [5, Plane], [6, Dumbbell], [7, Lightbulb], [8, Hash], [9, Flag],
];
/** 유니코드 17·18의 새 이모지. 아직 글꼴에 없어 빈 네모로 보이므로 뺀다. */
const TOO_NEW = new Set('1FAEA 1FAEF 1FAC8 1F9D1-200D-1FA70 1FACD 1F6D8 1FA8A 1FA8E 1FAEB 1FAF9 1FAFA 1FACC 1FADD 1F6D9 1FA8B 1FA8C 1FA8D'.split(' '));
const RECENT_KEY = 'taskup:recent-emojis';
const RECENT_MAX = 16;
const COMMON = ['👍', '❤️', '😄', '🎉', '👏', '🙏', '👀', '🔥', '✅', '💯', '😮', '😢'];

const recentEmojis = (): string[] => {
  try { return [...new Set([...JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[], ...COMMON])].slice(0, RECENT_MAX); } catch { return COMMON; }
};
const remember = (emoji: string) => localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...recentEmojis().filter((e) => e !== emoji)].slice(0, RECENT_MAX)));

/** 이모지 자료는 커서 선택 창을 처음 열 때 불러온다. 화면 언어와 상관없이 한국어와 영어로 모두 찾는다. */
async function loadEmojis() {
  const [ko, en] = await Promise.all([import('emojibase-data/ko/compact.json'), import('emojibase-data/en/compact.json')]);
  const english = new Map(en.default.map((e) => [e.hexcode, e]));
  return ko.default.filter((e) => e.group !== undefined && e.group !== 2 && !TOO_NEW.has(e.hexcode)).sort((a, b) => a.order! - b.order!).map((e) => {
    const other = english.get(e.hexcode);
    return { emoji: e.unicode, group: e.group, ko: e.label, en: other?.label ?? e.label, words: [e.label, ...(e.tags ?? []), other?.label, ...(other?.tags ?? [])].join('|') };
  });
}

const useEmojis = () => useQuery({ queryKey: ['emojis'], queryFn: loadEmojis, staleTime: Infinity });

/** 댓글이나 설명(commentId가 null)에 단 반응을 바꾼다. */
function useReact(taskId: number, commentId: number | null) {
  const send = useSend();
  return (emoji: string, on: boolean) => send.mutate(['PUT', `${commentId === null ? `tasks/${taskId}` : `comments/${commentId}`}/reactions`, { emoji, on }]);
}

type Target = { taskId: number; commentId: number | null };

/** 단 반응을 이모지별로 묶어 보여 준다. 누르면 내 반응을 더하거나 뺀다. */
export function Reactions({ reactions, taskId, commentId }: Target & { reactions: Reaction[] }) {
  const { users, me, canEdit } = useList();
  const react = useReact(taskId, commentId);
  const groups = new Map<string, number[]>();
  for (const r of reactions) if (r.commentId === commentId) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r.userId]);
  return (
    <>
      {[...groups].map(([emoji, userIds]) => {
        const mine = userIds.includes(me.id);
        const people = userIds.map((id) => {
          const user = users.find((u) => u.id === id);
          return { id, user, name: id === me.id ? tr('tm_you') : user?.name ?? tr('tm_newMember') };
        });
        return (
          <WhoReacted key={emoji} emoji={emoji} people={people}>
            <button type="button" className="reaction" aria-pressed={mine} aria-label={`${emoji} ${userIds.length}: ${people.map((p) => p.name).join(', ')}`} disabled={!canEdit} onClick={() => react(emoji, !mine)}>
              <span className="emoji">{emoji}</span> {userIds.length}
            </button>
          </WhoReacted>
        );
      })}
    </>
  );
}

/** 반응에 마우스를 올리거나 초점을 주면 누가 눌렀는지 보여 준다. 누를 수 없는 버튼(viewer)은 마우스 이벤트를 받지 않아 감싸서 받는다. */
function WhoReacted({ emoji, people, children }: { emoji: string; people: { id: number; user?: User; name: string }[]; children: ReactNode }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const show = (e: { currentTarget: HTMLElement }) => setAnchor(e.currentTarget);
  const hide = () => setAnchor(null);
  return (
    <span className="reaction-who" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {anchor && <WhoCard anchor={anchor} emoji={emoji} people={people} />}
    </span>
  );
}

function WhoCard({ anchor, emoji, people }: { anchor: HTMLElement; emoji: string; people: { id: number; user?: User; name: string }[] }) {
  const { lang } = useI18n();
  const name = useEmojis().data?.find((e) => e.emoji === emoji)?.[lang === 'ko' ? 'ko' : 'en'];
  const card = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = card.current!;
    const below = a.bottom + 6;
    setStyle({ left: Math.max(8, Math.min(a.left, window.innerWidth - w - 8)), top: below + h < window.innerHeight - 8 ? below : Math.max(8, a.top - h - 6) });
  }, [anchor, name, people.length]);
  return createPortal(
    <div ref={card} className="popover who-card" role="tooltip" style={style}>
      {name && <p className="muted">{name}</p>}
      <ul>{people.map((p) => <li key={p.id}>{p.user && <Avatar user={p.user} size={24} />}<span className="grow">{p.name}</span><span className="emoji">{emoji}</span></li>)}</ul>
    </div>,
    document.body,
  );
}

export function AddReaction({ taskId, commentId, className }: Target & { className: string }) {
  const react = useReact(taskId, commentId);
  return (
    <Popover label={tr('addReaction')} className={className} width={336} button={<SmilePlus size={15} />}>
      {(close) => <EmojiPicker pick={(emoji) => { remember(emoji); react(emoji, true); close(); }} />}
    </Popover>
  );
}

function EmojiPicker({ pick }: { pick: (emoji: string) => void }) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  const [recent] = useState(recentEmojis);
  const scroll = useRef<HTMLDivElement>(null);
  const { data: emojis = [], isPending } = useEmojis();
  const names = new Map(emojis.map((e) => [e.emoji, e[lang === 'ko' ? 'ko' : 'en']]));
  const grid = (list: string[]) => (
    <div className="emoji-picker-grid">
      {list.map((e) => <button key={e} type="button" className="emoji" aria-label={names.get(e) ?? e} title={names.get(e)} onClick={() => pick(e)}>{e}</button>)}
    </div>
  );
  const found = query.trim() ? emojis.filter((e) => e.emoji === query.trim() || matchesText(e.words, query)).map((e) => e.emoji) : null;
  const jump = (id: string) => { setQuery(''); requestAnimationFrame(() => scroll.current?.querySelector(`[data-group="${id}"]`)?.scrollIntoView()); };
  return (
    <div className="emoji-picker">
      <label className="emoji-picker-search">
        <Search size={15} /><input type="search" autoFocus aria-label={t('searchEmoji')} placeholder={t('searchEmoji')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="emoji-picker-scroll" ref={scroll}>
        {found ? (found.length || isPending ? grid(found) : <p className="muted">{trf('noEmoji', query.trim())}</p>) : (
          <>
            <section data-group="recent" aria-label={t('emoji_recent')}><h4>{t('emoji_recent')}</h4>{grid(recent)}</section>
            {emojis.length > 0 && GROUPS.map(([id]) => (
              <section key={id} data-group={id} aria-label={t(`emoji_${id}`)}><h4>{t(`emoji_${id}`)}</h4>{grid(emojis.filter((e) => e.group === id).map((e) => e.emoji))}</section>
            ))}
          </>
        )}
      </div>
      <div className="emoji-picker-groups">
        {([['recent', Clock], ...GROUPS] as [string | number, LucideIcon][]).map(([id, Icon]) => (
          <button key={id} type="button" className="tool" aria-label={t(`emoji_${id}`)} title={t(`emoji_${id}`)} onClick={() => jump(String(id))}><Icon size={17} /></button>
        ))}
      </div>
    </div>
  );
}
