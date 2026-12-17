import { Dices } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api';
import { Popover } from '../ui';
import { EMOJI_CATS, EMOJI_DATA } from './emojiData';
import { FEATURED, ICON_COLORS, ICON_HEX, ICON_NAMES, LineIcon, lineIconOf, lineIconValue, searchLineIcons } from './pageIcons';
import { COVERS } from './templates';

const RECENT_KEY = 'taskup:docs-emoji-recent';
const recent = (): string[] => { try { return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[]).filter((x) => typeof x === 'string'); } catch { return []; } };
const remember = (e: string) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 20))); } catch { /* 저장소를 못 쓰면 최근 목록만 없다 */ } };

const PI_RECENT_KEY = 'taskup:docs-icon-recent';
const PI_COLOR_KEY = 'taskup:docs-icon-color';
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; } };
const write = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장소를 못 쓰면 기억만 못 한다 */ } };
const COLOR_LABEL: Record<string, string> = { '': 'Default', gray: 'Gray', brown: 'Brown', orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue', purple: 'Purple', pink: 'Pink', red: 'Red' };
const PAGE = 300;

type Tab = { id: string; label: string; body: ReactNode };

/** 탭과 오른쪽 위 "Remove"를 가진 고르기 창. offidia의 아이콘·커버 고르기와 같은 모양 */
function Picker({ tabs, onRemove }: { tabs: Tab[]; onRemove?: () => void }) {
  const [at, setAt] = useState(tabs[0].id);
  return (
    <div className="epick">
      <div className="ep-tabs" role="tablist">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={at === t.id} className={`ep-tab${at === t.id ? ' on' : ''}`} onClick={() => setAt(t.id)}>{t.label}</button>)}
        <span className="grow" />
        {onRemove && <button className="ep-x" onClick={onRemove}>Remove</button>}
      </div>
      {tabs.find((t) => t.id === at)?.body}
    </div>
  );
}

async function upload(pageId: number, file: File): Promise<string | null> {
  const form = new FormData();
  form.append('file', file);
  try { return (await api<{ url: string }>('POST', `docs/pages/${pageId}/files`, form)).url; } catch { return null; }
}

function UploadTab({ pageId, onPick, hint, urlLabel }: { pageId: number; onPick: (v: string) => void; hint: string; urlLabel: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="ep-up">
      <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden aria-label="Image file" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setBusy(true);
        const v = await upload(pageId, f);
        setBusy(false);
        if (v) onPick(v);
      }} />
      <button className="primary" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Uploading…' : 'Upload an image'}</button>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (/^https?:\/\//.test(url.trim())) onPick(url.trim()); }}>
        <input type="text" aria-label={urlLabel} placeholder={urlLabel} value={url} onChange={(e) => setUrl(e.target.value)} />
        <button disabled={!/^https?:\/\//.test(url.trim())}>Add</button>
      </form>
      <small>{hint}</small>
    </div>
  );
}

function EmojiTab({ onPick }: { onPick: (e: string) => void }) {
  const [q, setQ] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const known = useMemo(() => new Map(EMOJI_DATA.map((e) => [e[0], e])), []);
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = terms.length ? EMOJI_DATA.filter((e) => e[0] === terms[0] || terms.every((t) => e[1].includes(t))) : [];
  const pick = (e: string) => { remember(e); onPick(e); };
  const grid = (list: [string, string, string][]) => (
    <div className="emoji-grid">{list.map((e) => <button key={e[0]} type="button" title={e[1].split(' ').filter(Boolean).slice(0, 4).join(' ')} onClick={() => pick(e[0])}>{e[0]}</button>)}</div>
  );
  const jump = (key: string) => { const s = scroll.current?.querySelector<HTMLElement>(`[data-cat="${key}"]`); if (s && scroll.current) scroll.current.scrollTop = s.offsetTop - scroll.current.offsetTop; };
  const last = recent().map((e) => known.get(e) ?? [e, '', ''] as [string, string, string]);
  const randomPool = EMOJI_DATA.filter((e) => e[2] !== 'flags' && e[2] !== 'symbols');
  return (
    <div>
      <div className="ep-search">
        <input type="text" autoFocus aria-label="Search emoji" placeholder="Search (e.g. 책, heart, rocket)" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (hits[0]) pick(hits[0][0]); } }} />
        <button className="ep-rand" title="Random" aria-label="Random emoji" onClick={() => pick(randomPool[Math.floor(Math.random() * randomPool.length)][0])}><Dices size={16} /></button>
      </div>
      {!q.trim() && (
        <div className="ep-cats">
          {last.length > 0 && <button title="Recent" onClick={() => jump('recent')}>🕘</button>}
          {EMOJI_CATS.map(([key, em, label]) => <button key={key} title={label} onClick={() => jump(key)}>{em}</button>)}
        </div>
      )}
      <div className="ep-scroll" ref={scroll}>
        {q.trim()
          ? (hits.length ? grid(hits) : <div className="ep-none">No results</div>)
          : (
            <>
              {last.length > 0 && <><div className="ep-sec" data-cat="recent">Recent</div>{grid(last)}</>}
              {EMOJI_CATS.map(([key, , label]) => <div key={key}><div className="ep-sec" data-cat={key}>{label}</div>{grid(EMOJI_DATA.filter((e) => e[2] === key))}</div>)}
            </>
          )}
      </div>
    </div>
  );
}

function LineTab({ onPick }: { onPick: (v: string) => void }) {
  const [q, setQ] = useState('');
  const [color, setColor] = useState<string>(() => { const c = read<string>(PI_COLOR_KEY, ''); return ICON_COLORS.includes(c as never) ? c : ''; });
  const [shown, setShown] = useState(PAGE);
  const hits = q.trim() ? searchLineIcons(q) : [];
  const last = read<string[]>(PI_RECENT_KEY, []).filter((v) => typeof v === 'string' && lineIconOf(v));
  const pick = (name: string) => {
    const v = lineIconValue(name, color);
    write(PI_RECENT_KEY, [v, ...last.filter((x) => lineIconOf(x)?.name !== name)].slice(0, 20));
    onPick(v);
  };
  const grid = (names: string[], tint: boolean) => (
    <div className="emoji-grid pi-grid">{names.map((n) => <button key={n} type="button" title={n} aria-label={n} onClick={() => pick(n)}><LineIcon value={lineIconValue(n, tint ? color : '')} size={20} /></button>)}</div>
  );
  return (
    <div>
      <div className="ep-search">
        <input type="text" autoFocus aria-label="Search icons" placeholder="Search (e.g. 집, calendar, rocket)" spellCheck={false} value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (hits[0]) pick(hits[0]); } }} />
        <button className="ep-rand" title="Random" aria-label="Random icon" onClick={() => pick(ICON_NAMES[Math.floor(Math.random() * ICON_NAMES.length)])}><Dices size={16} /></button>
      </div>
      <div className="pi-colors" role="radiogroup" aria-label="Icon color">
        {ICON_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={COLOR_LABEL[c]} title={COLOR_LABEL[c]} className={`pi-sw${color === c ? ' on' : ''}`} style={{ '--sw': ICON_HEX[c] } as React.CSSProperties}
            onClick={() => { setColor(c); write(PI_COLOR_KEY, c); }} />
        ))}
      </div>
      <div className="ep-scroll" onScroll={(e) => { const el = e.currentTarget; if (!q.trim() && el.scrollTop + el.clientHeight > el.scrollHeight - 200) setShown((n) => Math.min(n + PAGE, ICON_NAMES.length)); }}>
        {q.trim()
          ? (hits.length ? grid(hits.slice(0, 400), true) : <div className="ep-none">No results</div>)
          : (
            <>
              {last.length > 0 && <><div className="ep-sec">Recent</div><div className="emoji-grid pi-grid">{last.map((v) => <button key={v} type="button" title={lineIconOf(v)!.name} aria-label={lineIconOf(v)!.name} onClick={() => onPick(v)}><LineIcon value={v} size={20} /></button>)}</div></>}
              <div className="ep-sec">Suggested</div>{grid(FEATURED, true)}
              <div className="ep-sec">All icons</div>{grid(ICON_NAMES.slice(0, shown), true)}
              <div className="ep-credit">Icons: Lucide · ISC License</div>
            </>
          )}
      </div>
    </div>
  );
}

/** 아이콘 고르기: 이모지(검색·분류·최근·무작위)와 이미지 올리기 */
export function IconPicker({ pageId, button, label, hasIcon, onPick, className = 'btn ghost' }: {
  pageId: number; button: ReactNode; label: string; hasIcon: boolean; onPick: (icon: string) => void; className?: string;
}) {
  return (
    <Popover label={label} className={className} button={button} width={356}>
      {(close) => (
        <Picker
          onRemove={hasIcon ? () => { close(); onPick(''); } : undefined}
          tabs={[
            { id: 'emoji', label: 'Emoji', body: <EmojiTab onPick={(e) => { close(); onPick(e); }} /> },
            { id: 'icons', label: 'Icons', body: <LineTab onPick={(v) => { close(); onPick(v); }} /> },
            { id: 'upload', label: 'Upload', body: <UploadTab pageId={pageId} onPick={(v) => { close(); onPick(v); }} urlLabel="Or paste an image link…" hint="Uploaded images are shown square, so a 280×280 image works best." /> },
          ]}
        />
      )}
    </Popover>
  );
}

/** 커버 고르기: 단색·그라데이션 갤러리와 이미지 올리기 */
export function CoverPicker({ pageId, button, label, hasCover, onPick, className = 'btn ghost' }: {
  pageId: number; button: ReactNode; label: string; hasCover: boolean; onPick: (cover: string) => void; className?: string;
}) {
  return (
    <Popover label={label} className={className} button={button} width={356}>
      {(close) => (
        <Picker
          onRemove={hasCover ? () => { close(); onPick(''); } : undefined}
          tabs={[
            {
              id: 'gallery', label: 'Gallery',
              body: (
                <div className="ep-up">
                  <div className="cv-grid">
                    {Object.entries(COVERS).map(([id, bg]) => <button key={id} type="button" aria-label={`Cover ${id.slice(2)}`} title={id.slice(2)} style={{ background: bg }} onClick={() => { close(); onPick(id); }} />)}
                  </div>
                </div>
              ),
            },
            { id: 'upload', label: 'Upload', body: <UploadTab pageId={pageId} onPick={(v) => { close(); onPick(v); }} urlLabel="Or paste an image link…" hint="Wide images work best. Uploaded images are stored on this server." /> },
          ]}
        />
      )}
    </Popover>
  );
}


