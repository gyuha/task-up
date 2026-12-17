import { icons } from 'lucide-react';
import { EMOJI_DATA } from './emojiData';

/** 선 아이콘 값은 'icon:이름' 또는 'icon:이름:색'. 이름은 Lucide 아이콘의 케밥 표기다. */
export const ICON_COLORS = ['', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export const ICON_HEX: Record<string, string> = {
  '': '#55534e', gray: '#787774', brown: '#9f6b53', orange: '#d9730d', yellow: '#cb912f', green: '#448361', blue: '#337ea9', purple: '#9065b0', pink: '#c14c8a', red: '#d44c47',
};
const kebab = (key: string) => key.replace(/(?<=[a-z0-9])(?=[A-Z])/g, '-').toLowerCase();

// 같은 그림의 별칭은 하나만 남긴다.
const seen = new Set<unknown>();
export const ICON_NAMES: string[] = [];
const BY_NAME = new Map<string, keyof typeof icons>();
for (const key of Object.keys(icons) as (keyof typeof icons)[]) {
  if (seen.has(icons[key])) continue;
  seen.add(icons[key]);
  const name = kebab(key);
  ICON_NAMES.push(name);
  BY_NAME.set(name, key);
}

const RE = /^icon:([a-z0-9]+(?:-[a-z0-9]+)*)(?::([a-z]+))?$/;
export const isLineIcon = (v: string) => RE.test(v);
export const lineIconValue = (name: string, color = '') => `icon:${name}${color ? `:${color}` : ''}`;
export function lineIconOf(v: string) {
  const m = RE.exec(v);
  return m ? { name: m[1], color: m[2] && m[2] in ICON_HEX ? m[2] : '' } : null;
}

/** 추천: 페이지 아이콘으로 많이 쓰는 것(Lucide에 없는 이름은 빠진다) */
export const FEATURED = `file-text notebook-pen book-open library bookmark calendar clock alarm-clock house building briefcase folder archive inbox
mail message-circle messages-square users user contact star heart flag lightbulb sparkles rocket target trophy medal graduation-cap
list-todo square-check circle-check clipboard-list kanban layout-grid table chart-line chart-pie chart-column database code terminal
bug settings wrench hammer key lock shield bell megaphone link paperclip tag package truck globe map map-pin plane car store
shopping-cart credit-card wallet banknote receipt gift cake coffee utensils camera image video mic headphones palette
pencil zap flame leaf sprout sun moon cloud umbrella heart-pulse dumbbell brain puzzle dices flask-conical atom paw-print cat dog fish bird`.split(/\s+/).filter((n) => BY_NAME.has(n));

export function LineIcon({ value, size = '1em' }: { value: string; size?: number | string }) {
  const ic = lineIconOf(value);
  const key = ic && BY_NAME.get(ic.name);
  if (!ic || !key) return <span aria-hidden>▫</span>;
  const Svg = icons[key];
  return <Svg className="pgi" size={size} color={ICON_HEX[ic.color]} strokeWidth={2} aria-hidden />;
}

/** 이름·영어 낱말로 찾는다. 한글은 이모지 사전의 영어 낱말로 옮겨 찾는다. */
export function searchLineIcons(q: string): string[] {
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const sets = terms.map((t) => {
    if (!/[가-힣]/.test(t)) return [t.replace(/\s/g, '')];
    const words = new Set<string>();
    for (const [, kw] of EMOJI_DATA) {
      const list = kw.split(' ');
      if (list.some((w) => w.includes(t))) for (const w of list) if (/^[a-z]{3,}$/.test(w)) words.add(w);
    }
    return [...words];
  });
  return ICON_NAMES.filter((n) => sets.every((alts) => alts.some((a) => n.replace(/-/g, '').includes(a.replace(/-/g, '')))))
    .sort((a, b) => a.length - b.length);
}
