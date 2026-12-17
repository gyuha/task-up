import { ListChecks } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSpaces } from './api';
import { useList } from './context';
import { Menu, MenuItem } from './fields';
import { Popover } from './ui';

export function ListPicker({ button, className, pick }: { button: ReactNode; className: string; pick: (listId: number) => void }) {
  const { list } = useList();
  const spaces = useSpaces().data ?? [];
  return (
    <Popover label="Move to list" className={className} width={260} button={button}>
      {(close) => spaces.filter((s) => s.lists.length).map((space) => (
        <Menu key={space.id} title={space.name}>
          {space.lists.map((l) => (
            <MenuItem key={l.id} selected={l.id === list.id} onClick={() => { close(); if (l.id !== list.id) pick(l.id); }}><ListChecks size={14} /> {l.name}</MenuItem>
          ))}
        </Menu>
      ))}
    </Popover>
  );
}
