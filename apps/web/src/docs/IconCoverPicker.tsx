import {
  Activity,
  AlarmClock,
  Award,
  Bell,
  Book,
  BookOpen,
  Bookmark,
  Briefcase,
  Bug,
  Calendar,
  Camera,
  CheckCircle2,
  Clipboard,
  Clock,
  Cloud,
  Code2,
  Coffee,
  Compass,
  Cpu,
  Database,
  Dices,
  FileText,
  Film,
  Flag,
  Flame,
  Folder,
  Gift,
  Globe,
  Heart,
  Home,
  Image as ImageIcon,
  Inbox,
  Key,
  Layers,
  Lightbulb,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Music,
  Package,
  Palette,
  PenTool,
  Pin,
  Rocket,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Tag,
  Target,
  Terminal,
  Trophy,
  Upload,
  User,
  Users,
  Utensils,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { BLOCK_COLORS, COVER_PRESETS } from './types';

export const LUCIDE_ICON_MAP: Record<string, { icon: LucideIcon; kw: string }> = {
  'file-text': { icon: FileText, kw: 'file doc page 문서 페이지' },
  book: { icon: Book, kw: 'book note 책 노트' },
  'book-open': { icon: BookOpen, kw: 'book read 책 읽기' },
  bookmark: { icon: Bookmark, kw: 'bookmark 북마크' },
  folder: { icon: Folder, kw: 'folder 폴더' },
  inbox: { icon: Inbox, kw: 'inbox 받은함' },
  clipboard: { icon: Clipboard, kw: 'clipboard 메모' },
  'check-circle': { icon: CheckCircle2, kw: 'check done task 완료 할일' },
  star: { icon: Star, kw: 'star fav 별 즐겨찾기' },
  heart: { icon: Heart, kw: 'heart love 하트 좋아요' },
  flame: { icon: Flame, kw: 'flame fire hot 불꽃' },
  sparkles: { icon: Sparkles, kw: 'sparkles ai magic 반짝' },
  zap: { icon: Zap, kw: 'zap fast 번개' },
  lightbulb: { icon: Lightbulb, kw: 'idea bulb 아이디어 전구' },
  rocket: { icon: Rocket, kw: 'rocket launch 로켓 출시' },
  target: { icon: Target, kw: 'target goal 목표' },
  trophy: { icon: Trophy, kw: 'trophy award 트로피' },
  award: { icon: Award, kw: 'award badge 상' },
  flag: { icon: Flag, kw: 'flag 깃발' },
  pin: { icon: Pin, kw: 'pin 고정 핀' },
  tag: { icon: Tag, kw: 'tag label 태그' },
  calendar: { icon: Calendar, kw: 'calendar date 일정 달력' },
  clock: { icon: Clock, kw: 'clock time 시계 시간' },
  alarm: { icon: AlarmClock, kw: 'alarm 알람' },
  bell: { icon: Bell, kw: 'bell notify 알림' },
  mail: { icon: Mail, kw: 'mail email 메일' },
  message: { icon: MessageSquare, kw: 'chat comment 댓글 대화' },
  users: { icon: Users, kw: 'team people 팀 사람' },
  user: { icon: User, kw: 'user profile 사용자' },
  home: { icon: Home, kw: 'home house 홈 집' },
  briefcase: { icon: Briefcase, kw: 'work job 업무 회사' },
  database: { icon: Database, kw: 'database db 데이터베이스' },
  code: { icon: Code2, kw: 'code dev 코드 개발' },
  terminal: { icon: Terminal, kw: 'terminal cli 터미널' },
  cpu: { icon: Cpu, kw: 'cpu hardware 칩' },
  bug: { icon: Bug, kw: 'bug issue 버그' },
  wrench: { icon: Wrench, kw: 'tool fix 도구' },
  settings: { icon: Settings, kw: 'settings gear 설정' },
  layers: { icon: Layers, kw: 'layers stack 레이어' },
  package: { icon: Package, kw: 'package box 패키지' },
  cloud: { icon: Cloud, kw: 'cloud 클라우드' },
  globe: { icon: Globe, kw: 'globe web 지구 웹' },
  compass: { icon: Compass, kw: 'compass explore 나침반' },
  'map-pin': { icon: MapPin, kw: 'map location 지도 위치' },
  link: { icon: Link2, kw: 'link url 링크' },
  lock: { icon: Lock, kw: 'lock security 잠금 보안' },
  key: { icon: Key, kw: 'key password 키 열쇠' },
  shield: { icon: Shield, kw: 'shield protect 방패' },
  palette: { icon: Palette, kw: 'design color 디자인 색상' },
  'pen-tool': { icon: PenTool, kw: 'draw pen 펜 디자인' },
  camera: { icon: Camera, kw: 'camera photo 카메라 사진' },
  film: { icon: Film, kw: 'video movie 영상 영화' },
  music: { icon: Music, kw: 'music audio 음악' },
  coffee: { icon: Coffee, kw: 'coffee cafe 커피' },
  utensils: { icon: Utensils, kw: 'food eat 음식' },
  'shopping-bag': { icon: ShoppingBag, kw: 'shop store 쇼핑' },
  gift: { icon: Gift, kw: 'gift 선물' },
  sun: { icon: Sun, kw: 'sun weather 태양' },
  activity: { icon: Activity, kw: 'activity chart 활동 차트' },
  search: { icon: Search, kw: 'search 검색' },
};

const EMOJI_CATS: { id: string; label: string; icon: string; items: { e: string; kw: string }[] }[] = [
  {
    id: 'people',
    label: '사람·표정',
    icon: '😀',
    items: [
      { e: '😀', kw: 'smile happy 웃음' }, { e: '😃', kw: 'smile 웃음' }, { e: '😄', kw: 'smile 기쁨' },
      { e: '😁', kw: 'grin 웃음' }, { e: '😆', kw: 'laugh 웃음' }, { e: '😅', kw: 'sweat 땀' },
      { e: '🤣', kw: 'rofl 폭소' }, { e: '😂', kw: 'joy 눈물' }, { e: '🙂', kw: 'smile 미소' },
      { e: '🙃', kw: 'upside 뒤집' }, { e: '😉', kw: 'wink 윙크' }, { e: '😊', kw: 'blush 미소' },
      { e: '😇', kw: 'angel 천사' }, { e: '🥰', kw: 'love 사랑' }, { e: '😍', kw: 'heart eyes 하트' },
      { e: '🤩', kw: 'star eyes 별' }, { e: '😘', kw: 'kiss 키스' }, { e: '😋', kw: 'yum 맛있' },
      { e: '😜', kw: 'wink tongue 메롱' }, { e: '🤔', kw: 'think 생각' }, { e: '🫡', kw: 'salute 경례' },
      { e: '😎', kw: 'cool 선글라스' }, { e: '🥳', kw: 'party 파티' }, { e: '😴', kw: 'sleep 잠' },
      { e: '🤯', kw: 'mind blown 충격' }, { e: '👍', kw: 'thumbs up 좋아요' }, { e: '👏', kw: 'clap 박수' },
      { e: '🙌', kw: 'hands 만세' }, { e: '🤝', kw: 'handshake 악수' }, { e: '🙏', kw: 'pray 감사' },
    ],
  },
  {
    id: 'nature',
    label: '자연·동물',
    icon: '🌿',
    items: [
      { e: '🌿', kw: 'herb leaf 풀 잎' }, { e: '🌱', kw: 'seedling 새싹' }, { e: '🌲', kw: 'tree 나무' },
      { e: '🌸', kw: 'cherry blossom 벚꽃' }, { e: '🌻', kw: 'sunflower 해바라기' }, { e: '🍀', kw: 'clover 행운' },
      { e: '🌈', kw: 'rainbow 무지개' }, { e: '☀️', kw: 'sun 해 태양' }, { e: '🌙', kw: 'moon 달' },
      { e: '⭐', kw: 'star 별' }, { e: '✨', kw: 'sparkles 반짝' }, { e: '🔥', kw: 'fire 불' },
      { e: '💧', kw: 'water 물' }, { e: '🌊', kw: 'wave 파도' }, { e: '🐶', kw: 'dog 강아지' },
      { e: '🐱', kw: 'cat 고양이' }, { e: '🦊', kw: 'fox 여우' }, { e: '🐻', kw: 'bear 곰' },
      { e: '🐼', kw: 'panda 판다' }, { e: '🦄', kw: 'unicorn 유니콘' },
    ],
  },
  {
    id: 'food',
    label: '음식·음료',
    icon: '🍔',
    items: [
      { e: '☕', kw: 'coffee 커피' }, { e: '🍵', kw: 'tea 차' }, { e: '🍔', kw: 'burger 버거' },
      { e: '🍕', kw: 'pizza 피자' }, { e: '🍜', kw: 'ramen 라면' }, { e: '🍣', kw: 'sushi 초밥' },
      { e: '🍰', kw: 'cake 케이크' }, { e: '🍎', kw: 'apple 사과' }, { e: '🥑', kw: 'avocado 아보카도' },
      { e: '🍺', kw: 'beer 맥주' },
    ],
  },
  {
    id: 'activity',
    label: '활동·스포츠',
    icon: '⚽',
    items: [
      { e: '⚽', kw: 'soccer 축구' }, { e: '🏀', kw: 'basketball 농구' }, { e: '🎯', kw: 'target 목표' },
      { e: '🏆', kw: 'trophy 우승' }, { e: '🎮', kw: 'game 게임' }, { e: '🎨', kw: 'art 디자인 그림' },
      { e: '🎬', kw: 'movie 영화' }, { e: '🎵', kw: 'music 음악' }, { e: '🎉', kw: 'party 축하' },
      { e: '🧩', kw: 'puzzle 퍼즐' },
    ],
  },
  {
    id: 'travel',
    label: '여행·장소',
    icon: '✈️',
    items: [
      { e: '✈️', kw: 'plane 비행기 여행' }, { e: '🚀', kw: 'rocket 로켓 출시' }, { e: '🏠', kw: 'home 집' },
      { e: '🏢', kw: 'office 회사' }, { e: '🌍', kw: 'earth 지구 세계' }, { e: '🗺️', kw: 'map 지도' },
      { e: '🧭', kw: 'compass 나침반' }, { e: '⛰️', kw: 'mountain 산' }, { e: '🏖️', kw: 'beach 바다' },
      { e: '⛺', kw: 'camp 캠핑' },
    ],
  },
  {
    id: 'objects',
    label: '사물',
    icon: '💡',
    items: [
      { e: '📒', kw: 'notebook 노트 책' }, { e: '📚', kw: 'books 책' }, { e: '📄', kw: 'page 문서' },
      { e: '📝', kw: 'memo 메모' }, { e: '📌', kw: 'pin 핀' }, { e: '📎', kw: 'clip 클립' },
      { e: '📅', kw: 'calendar 달력 일정' }, { e: '📊', kw: 'chart 차트' }, { e: '📈', kw: 'growth 성장' },
      { e: '🗂️', kw: 'folder 폴더' }, { e: '💡', kw: 'idea 아이디어' }, { e: '💻', kw: 'laptop 컴퓨터' },
      { e: '⚙️', kw: 'gear 설정' }, { e: '🛠️', kw: 'tools 도구' }, { e: '🔒', kw: 'lock 잠금' },
      { e: '🔑', kw: 'key 열쇠' }, { e: '📦', kw: 'box 상자' }, { e: '🧪', kw: 'lab 실험' },
      { e: '🔍', kw: 'search 검색' }, { e: '💬', kw: 'comment 댓글' },
    ],
  },
  {
    id: 'symbols',
    label: '기호',
    icon: '🔣',
    items: [
      { e: '❤️', kw: 'heart 하트' }, { e: '🧡', kw: 'orange heart 하트' }, { e: '💛', kw: 'yellow heart 하트' },
      { e: '💚', kw: 'green heart 하트' }, { e: '💙', kw: 'blue heart 하트' }, { e: '💜', kw: 'purple heart 하트' },
      { e: '✅', kw: 'check 완료' }, { e: '❌', kw: 'cross 취소' }, { e: '⚠️', kw: 'warn 경고' },
      { e: 'ℹ️', kw: 'info 정보' },
    ],
  },
  {
    id: 'flags',
    label: '깃발',
    icon: '🏳️',
    items: [
      { e: '🚩', kw: 'flag 깃발' }, { e: '🏁', kw: 'finish 결승' }, { e: '🇰🇷', kw: 'korea 한국' },
      { e: '🇺🇸', kw: 'usa 미국' }, { e: '🇯🇵', kw: 'japan 일본' }, { e: '🇬🇧', kw: 'uk 영국' },
    ],
  },
];

const SOLID_COVERS = [
  { id: 'solid:#e9e9e7', label: 'Gray', css: '#e9e9e7' },
  { id: 'solid:#e3d5ca', label: 'Brown', css: '#e3d5ca' },
  { id: 'solid:#fbecdd', label: 'Orange', css: '#fbecdd' },
  { id: 'solid:#fbf3db', label: 'Yellow', css: '#fbf3db' },
  { id: 'solid:#d8f3dc', label: 'Green', css: '#d8f3dc' },
  { id: 'solid:#d0ebff', label: 'Blue', css: '#d0ebff' },
  { id: 'solid:#e5dbff', label: 'Purple', css: '#e5dbff' },
  { id: 'solid:#ffdeeb', label: 'Pink', css: '#ffdeeb' },
  { id: 'solid:#ffc9c9', label: 'Red', css: '#ffc9c9' },
  { id: 'solid:#2f3437', label: 'Dark', css: '#2f3437' },
];

export function resolveCoverStyle(cover?: string): React.CSSProperties | undefined {
  if (!cover) return undefined;
  if (cover.startsWith('solid:')) return { background: cover.slice(6) };
  const preset = COVER_PRESETS.find((c) => c.id === cover);
  if (preset) return { background: preset.css };
  return { backgroundImage: `url(${cover})` };
}

export function PageIcon({ icon, size = 16 }: { icon?: string; size?: number }) {
  if (!icon) return null;
  if (icon.startsWith('icon:')) {
    const [, name, color] = icon.split(':');
    const entry = LUCIDE_ICON_MAP[name];
    if (entry) {
      const Icon = entry.icon;
      return <Icon size={size} style={{ color: color ? `var(--t-${color})` : 'var(--fg)', display: 'block' }} />;
    }
  }
  if (icon.startsWith('data:') || icon.startsWith('http://') || icon.startsWith('https://')) {
    return (
      <img
        src={icon}
        alt=""
        style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 32 ? 8 : 3, display: 'block' }}
      />
    );
  }
  return <span style={{ fontSize: size, lineHeight: 1.1 }}>{icon}</span>;
}

function getRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem('offidia-recent-emojis');
    return raw ? JSON.parse(raw) : ['😄', '📒', '🚀'];
  } catch {
    return ['😄', '📒', '🚀'];
  }
}

function pushRecentEmoji(e: string) {
  try {
    const next = [e, ...getRecentEmojis().filter((x) => x !== e)].slice(0, 10);
    localStorage.setItem('offidia-recent-emojis', JSON.stringify(next));
  } catch { /* ignore */ }
}

export function IconPicker({
  current,
  onSelect,
  onClose,
}: {
  current?: string;
  onSelect: (icon: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'emoji' | 'icon' | 'upload'>('emoji');
  const [query, setQuery] = useState('');
  const [iconColor, setIconColor] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [recent] = useState<string[]>(() => getRecentEmojis());
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const allEmojis = useMemo(() => EMOJI_CATS.flatMap((c) => c.items), []);
  const q = query.trim().toLowerCase();

  const filteredIcons = useMemo(() => {
    const entries = Object.entries(LUCIDE_ICON_MAP);
    if (!q) return entries;
    return entries.filter(([name, meta]) => name.includes(q) || meta.kw.toLowerCase().includes(q));
  }, [q]);

  const pickEmoji = (e: string) => {
    pushRecentEmoji(e);
    onSelect(e);
    onClose();
  };

  const pickRandom = () => {
    if (tab === 'emoji') {
      const item = allEmojis[Math.floor(Math.random() * allEmojis.length)];
      if (item) pickEmoji(item.e);
    } else if (tab === 'icon') {
      const keys = Object.keys(LUCIDE_ICON_MAP);
      const name = keys[Math.floor(Math.random() * keys.length)];
      onSelect(iconColor ? `icon:${name}:${iconColor}` : `icon:${name}`);
      onClose();
    }
  };

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSelect(reader.result);
        onClose();
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={onClose} />
      <div className="of-epick" onClick={(e) => e.stopPropagation()}>
        <div className="ep-tabs">
          <button className={`ep-tab${tab === 'emoji' ? ' on' : ''}`} onClick={() => setTab('emoji')}>이모지</button>
          <button className={`ep-tab${tab === 'icon' ? ' on' : ''}`} onClick={() => setTab('icon')}>아이콘</button>
          <button className={`ep-tab${tab === 'upload' ? ' on' : ''}`} onClick={() => setTab('upload')}>이미지 올리기</button>
          <span className="sp" />
          {current && (
            <button className="ep-x" onClick={() => { onSelect(''); onClose(); }}>제거</button>
          )}
        </div>

        {tab === 'emoji' && (
          <>
            <div className="ep-search">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="검색 (예: 책, 하트, rocket)"
              />
              <button className="ep-rand" title="무작위" onClick={pickRandom}><Dices size={16} /></button>
            </div>

            {!q && (
              <div className="ep-cats">
                {EMOJI_CATS.map((cat) => (
                  <button
                    key={cat.id}
                    title={cat.label}
                    onClick={() => {
                      scrollRef.current?.querySelector(`[data-cat="${cat.id}"]`)?.scrollIntoView({ block: 'start' });
                    }}
                  >
                    {cat.icon}
                  </button>
                ))}
              </div>
            )}

            <div className="ep-scroll" ref={scrollRef}>
              {q ? (
                <div className="emoji-grid">
                  {allEmojis
                    .filter((it) => it.e.includes(q) || it.kw.toLowerCase().includes(q))
                    .map((it, i) => (
                      <button key={i} onClick={() => pickEmoji(it.e)}>{it.e}</button>
                    ))}
                </div>
              ) : (
                <>
                  {recent.length > 0 && (
                    <>
                      <div className="ep-sec">최근 사용</div>
                      <div className="emoji-grid">
                        {recent.map((e, i) => (
                          <button key={`r-${i}`} onClick={() => pickEmoji(e)}>{e}</button>
                        ))}
                      </div>
                    </>
                  )}
                  {EMOJI_CATS.map((cat) => (
                    <div key={cat.id} data-cat={cat.id}>
                      <div className="ep-sec">{cat.label}</div>
                      <div className="emoji-grid">
                        {cat.items.map((it, i) => (
                          <button key={i} onClick={() => pickEmoji(it.e)}>{it.e}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </>
        )}

        {tab === 'icon' && (
          <>
            <div className="ep-search">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="아이콘 검색 (예: book, rocket)"
              />
              <button className="ep-rand" title="무작위" onClick={pickRandom}><Dices size={16} /></button>
            </div>
            <div className="pi-colors">
              {BLOCK_COLORS.map((c) => (
                <button
                  key={c.id || 'def'}
                  className={`pi-sw${iconColor === c.id ? ' on' : ''}`}
                  data-c={c.id || undefined}
                  title={c.label}
                  onClick={() => setIconColor(c.id)}
                />
              ))}
            </div>
            <div className="ep-scroll">
              <div className="emoji-grid pi-grid">
                {filteredIcons.map(([name, meta]) => {
                  const Icon = meta.icon;
                  return (
                    <button
                      key={name}
                      title={name}
                      onClick={() => {
                        onSelect(iconColor ? `icon:${name}:${iconColor}` : `icon:${name}`);
                        onClose();
                      }}
                    >
                      <Icon size={18} style={{ color: iconColor ? `var(--t-${iconColor})` : 'var(--fg)' }} />
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {tab === 'upload' && (
          <div className="ep-up">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
            <button className="primary" onClick={() => fileRef.current?.click()} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Upload size={14} /> 이미지 파일 선택
            </button>
            <div className="row">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="또는 이미지 주소 붙여넣기…"
              />
              <button
                onClick={() => {
                  if (urlInput.trim()) {
                    onSelect(urlInput.trim());
                    onClose();
                  }
                }}
              >
                적용
              </button>
            </div>
            <small>정사각형 이미지(PNG, JPG, SVG, GIF)를 권장합니다.</small>
          </div>
        )}
      </div>
    </>
  );
}

export function CoverPicker({
  current,
  onSelect,
  onClose,
}: {
  current?: string;
  onSelect: (cover: string | undefined) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'gallery' | 'upload' | 'link'>('gallery');
  const [urlInput, setUrlInput] = useState(current && !current.startsWith('preset:') && !current.startsWith('solid:') ? current : '');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSelect(reader.result);
        onClose();
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={onClose} />
      <div className="of-epick" onClick={(e) => e.stopPropagation()}>
        <div className="ep-tabs">
          <button className={`ep-tab${tab === 'gallery' ? ' on' : ''}`} onClick={() => setTab('gallery')}>갤러리</button>
          <button className={`ep-tab${tab === 'upload' ? ' on' : ''}`} onClick={() => setTab('upload')}>이미지 올리기</button>
          <button className={`ep-tab${tab === 'link' ? ' on' : ''}`} onClick={() => setTab('link')}>링크</button>
          <span className="sp" />
          {current && (
            <button className="ep-x" onClick={() => { onSelect(undefined); onClose(); }}>제거</button>
          )}
        </div>

        {tab === 'gallery' && (
          <div className="ep-scroll" style={{ height: 280 }}>
            <div className="ep-sec">그라디언트</div>
            <div className="cv-grid">
              {COVER_PRESETS.map((c) => (
                <button
                  key={c.id}
                  title={c.label}
                  style={{ background: c.css }}
                  onClick={() => { onSelect(c.id); onClose(); }}
                />
              ))}
            </div>
            <div className="ep-sec" style={{ marginTop: 8 }}>단색</div>
            <div className="cv-grid">
              {SOLID_COVERS.map((c) => (
                <button
                  key={c.id}
                  title={c.label}
                  style={{ background: c.css }}
                  onClick={() => { onSelect(c.id); onClose(); }}
                />
              ))}
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="ep-up">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUpload(f);
              }}
            />
            <button className="primary" onClick={() => fileRef.current?.click()} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <ImageIcon size={14} /> 커버 이미지 올리기
            </button>
            <small>1500px 이상의 가로 이미지를 권장합니다.</small>
          </div>
        )}

        {tab === 'link' && (
          <div className="ep-up">
            <div className="row">
              <input
                type="text"
                autoFocus
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="이미지 주소(https://…) 붙여넣기"
              />
              <button
                className="primary"
                onClick={() => {
                  if (urlInput.trim()) {
                    onSelect(urlInput.trim());
                    onClose();
                  }
                }}
              >
                적용
              </button>
            </div>
            <small>웹에 있는 이미지 주소를 입력하면 커버로 적용됩니다.</small>
          </div>
        )}
      </div>
    </>
  );
}
