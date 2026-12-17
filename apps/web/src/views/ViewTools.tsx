import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 뷰별 조작 버튼을 공용 툴바 왼쪽에 그린다. */
export function ViewTools({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById('view-tools')), []);
  return slot && createPortal(children, slot);
}

export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string; options: Record<T, string>; value: T; onChange: (value: T) => void;
}) {
  return (
    <span className="segmented" role="group" aria-label={label}>
      {(Object.keys(options) as T[]).map((key) => <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{options[key]}</button>)}
    </span>
  );
}
