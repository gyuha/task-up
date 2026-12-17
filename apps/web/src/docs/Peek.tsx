import { ExternalLink, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEscape } from '../ui';
import { PageView } from './PageView';

/** 행을 옆 패널로 열어 미리 본다. 표·보드 등에서 행을 누르면 나온다. */
export function Peek({ code, close }: { code: string; close: () => void }) {
  useEscape(close);
  return (
    <aside className="peek" aria-label="Row preview">
      <div className="peek-head">
        <Link className="btn" to={`/docs/${code}`}><ExternalLink size={14} /> Open as page</Link>
        <span className="grow" />
        <button className="btn icon" aria-label="Close preview" onClick={close}><X size={15} /></button>
      </div>
      <div className="peek-body"><PageView key={code} code={code} peek /></div>
    </aside>
  );
}
