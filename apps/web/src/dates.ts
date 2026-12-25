/** 날짜는 모두 'YYYY-MM-DD' 문자열로 다루고, 계산만 UTC로 한다. */
import { currentLocale, tr } from './i18n';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const toUtc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateTime = (d: Date) => new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(d);
export const today = () => localDay(new Date());
export const addDays = (s: string, n: number) => fromUtc(new Date(toUtc(s).getTime() + n * DAY));
export const diffDays = (a: string, b: string) => Math.round((toUtc(a).getTime() - toUtc(b).getTime()) / DAY);
export const weekday = (s: string) => toUtc(s).getUTCDay();
export const dayOfMonth = (s: string) => toUtc(s).getUTCDate();
export const monthStart = (s: string) => `${s.slice(0, 7)}-01`;
export const addMonths = (s: string, n: number) => {
  const d = toUtc(monthStart(s));
  return fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};

const format = (options: Intl.DateTimeFormatOptions) => {
  const cache = new Map<string, Intl.DateTimeFormat>();
  return (s: string) => {
    const locale = currentLocale();
    let f = cache.get(locale);
    if (!f) cache.set(locale, f = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }));
    return f.format(toUtc(s));
  };
};
export const monthLabel = format({ month: 'long', year: 'numeric' });
export const shortDate = format({ month: 'short', day: 'numeric' });
export const weekdayShort = format({ weekday: 'short' });
export const weekdayLong = format({ weekday: 'long' });
export const longDate = format({ weekday: 'long', month: 'long', day: 'numeric' });

/** 해당 달을 포함하는 주 단위 날짜 목록. 일요일에 시작한다. */
export function monthGrid(month: string) {
  const first = monthStart(month);
  const start = addDays(first, -weekday(first));
  const last = addDays(addMonths(first, 1), -1);
  const weeks = Math.ceil((diffDays(last, start) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

export function dueLabel(s: string) {
  const diff = diffDays(s, today());
  if (diff === 0) return tr('today');
  if (diff === 1) return tr('tomorrow');
  if (diff === -1) return tr('yesterday');
  return shortDate(s);
}
