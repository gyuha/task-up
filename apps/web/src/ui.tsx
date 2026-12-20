import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Book, Briefcase, Camera, Code, FlaskConical, Folder, Globe, Heart, House, Lightbulb, Music, Palette, Rocket, ShoppingCart, Star, Zap, type LucideIcon } from 'lucide-react';
import type { Space, Status, Tag, User } from './api';
import { useI18n } from './i18n';

export function Popover({ button, children, label, className = 'plain', width }: {
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  label: string;
  className?: string;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={anchor} type="button" className={className} aria-label={label} title={label} aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
      >
        {button}
      </button>
      {open && <PopoverPanel anchor={anchor.current!} close={close} width={width}>{children(close)}</PopoverPanel>}
    </>
  );
}

function PopoverPanel({ anchor, close, width, children }: {
  anchor: HTMLElement; close: () => void; width?: number; children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = panel.current!;
    const below = a.bottom + 6;
    const top = below + h < window.innerHeight - 8 ? below : Math.max(8, Math.min(a.top - h - 6, window.innerHeight - h - 8));
    setStyle({ left: Math.max(8, Math.min(a.left, window.innerWidth - w - 8)), top });
  }, [anchor]);
  useEscape(close);
  return createPortal(
    // 포털이라도 React 이벤트는 부모로 전파되므로 여기서 막는다.
    <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => e.stopPropagation()}>
      <div className="backdrop" onClick={close} />
      <div ref={panel} className="popover" role="dialog" style={{ width, ...style }}>{children}</div>
    </div>,
    document.body,
  );
}

const escapeStack: (() => void)[] = [];
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.isComposing) escapeStack.at(-1)?.();
});

/** 가장 나중에 열린 레이어만 Escape로 닫는다. */
export function useEscape(handler: () => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const entry = () => latest.current();
    escapeStack.push(entry);
    return () => { escapeStack.splice(escapeStack.indexOf(entry), 1); };
  }, []);
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  useEscape(close);
  return createPortal(
    <div className="overlay" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) close(); }}>
      <div className="dialog" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function NameDialog({ title, initial = '', submit, close }: {
  title: string; initial?: string; submit: (name: string) => void; close: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(initial);
  return (
    <Dialog title={title} close={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { submit(name.trim()); close(); } }}>
        <input className="input" autoFocus aria-label={t('name')} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={close}>{t('cancel')}</button>
          <button className="btn primary" disabled={!name.trim()}>{t('save')}</button>
        </div>
      </form>
    </Dialog>
  );
}

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
};

/** Space 아이콘으로 고를 수 있는 lucide 아이콘. 서버의 허용 목록(spaces.ts SPACE_ICONS)과 같아야 한다. */
export const SPACE_ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase, rocket: Rocket, star: Star, heart: Heart, house: House, folder: Folder, book: Book, code: Code,
  'flask-conical': FlaskConical, lightbulb: Lightbulb, 'shopping-cart': ShoppingCart, palette: Palette, camera: Camera, music: Music, globe: Globe, zap: Zap,
};

/** 배경색이 밝으면 어두운 글자, 어두우면 흰 글자를 쓴다(WCAG 상대 휘도 기준). */
function contrastOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#202020' : '#fff';
}

/** 배경색 위에 아이콘을 얹는다. 아이콘을 고르지 않았으면 이름의 첫 글자를 보여 준다. */
export function SpaceBadge({ space, small }: { space: Pick<Space, 'name' | 'color' | 'icon'>; small?: boolean }) {
  const Icon = SPACE_ICONS[space.icon];
  return (
    <span className={`space-badge${small ? ' small' : ''}`} style={{ background: space.color, color: contrastOn(space.color), boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.12)' }}>
      {Icon ? <Icon size={small ? 9 : 12} strokeWidth={2.4} aria-hidden /> : space.name[0].toUpperCase()}
    </span>
  );
}

export function Avatar({ user, size = 20 }: { user: User; size?: number }) {
  return (
    <span className="avatar" title={user.name} style={{ background: user.color, width: size, height: size, fontSize: size * 0.43 }}>
      {initials(user.name)}
    </span>
  );
}

export function StatusIcon({ status, statuses, color = status.color, size = 16 }: {
  status: Status; statuses: Status[]; color?: string; size?: number;
}) {
  if (status.type === 'done' || status.type === 'closed') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="7" fill={color} />
        <path d="m5 8.3 2.1 2.1L11 6.2" stroke={color === '#fff' ? '#646464' : '#fff'} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const active = statuses.filter((s) => s.type === 'active');
  const ratio = status.type === 'open' ? 0 : (active.indexOf(status) + 1) / (active.length + 1);
  const length = 2 * Math.PI * 2;
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="6.3" fill="none" stroke={color} strokeWidth="1.4" strokeDasharray={ratio ? undefined : '2.6 1.36'} />
      {ratio > 0 && (
        <circle cx="8" cy="8" r="2" fill="none" stroke={color} strokeWidth="4" strokeDasharray={`${length * ratio} ${length}`} transform="rotate(-90 8 8)" />
      )}
    </svg>
  );
}

export function StatusPill({ status, statuses }: { status: Status; statuses: Status[] }) {
  return (
    <span className="status-pill" style={{ background: status.color }}>
      <StatusIcon status={status} statuses={statuses} color="#fff" size={14} />
      {status.name}
    </span>
  );
}

export const TagChip = ({ tag }: { tag: Tag }) => <span className="tag" style={{ background: tag.color }}>{tag.name}</span>;
