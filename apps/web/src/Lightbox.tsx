import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from './ui';

const EVENT = 'taskup:lightbox';
type Shown = { src: string; alt: string };

/** 이미지를 현재 화면 위 전체 화면으로 크게 보여 달라고 알린다. 어느 곳(편집기 포함)에서든 부를 수 있다. */
export const openLightbox = (src: string, alt = '') => window.dispatchEvent(new CustomEvent<Shown>(EVENT, { detail: { src, alt } }));

/** 앱에 한 번만 둔다. 반투명 배경 가운데에 이미지를 보이고, Esc나 배경 클릭으로 닫는다. */
export function LightboxHost() {
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    const open = (e: Event) => setShown((e as CustomEvent<Shown>).detail);
    window.addEventListener(EVENT, open);
    return () => window.removeEventListener(EVENT, open);
  }, []);
  return shown && <Viewer {...shown} close={() => setShown(null)} />;
}

function Viewer({ src, alt, close }: Shown & { close: () => void }) {
  useEscape(close);
  return createPortal(
    <div className="lightbox" role="dialog" aria-label={alt || 'Image'} onClick={close}>
      <button type="button" className="lightbox-close" aria-label="Close image" onClick={close}><X size={22} /></button>
      <img src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
    </div>,
    document.body,
  );
}
