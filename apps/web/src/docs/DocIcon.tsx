import { isLineIcon, LineIcon } from './pageIcons';
import { isImageIcon } from './templates';

/** 페이지 아이콘: 이모지 글자이거나 올린 이미지·주소 */
export function DocIcon({ icon, fallback, size }: { icon: string; fallback?: React.ReactNode; size?: number }) {
  if (!icon) return <>{fallback ?? null}</>;
  if (isLineIcon(icon)) return <LineIcon value={icon} size={size ? size : '1em'} />;
  if (isImageIcon(icon)) return <img className="icon-img" src={icon} alt="" draggable={false} referrerPolicy="no-referrer" style={size ? { width: size, height: size } : undefined} />;
  return <>{icon}</>;
}
