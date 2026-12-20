import { useList } from './context';
import { useLive, type Editing } from './live';
import { Avatar } from './ui';

function useOthers(match: (p: ReturnType<typeof useLive>['users'][number]) => boolean) {
  const { users, me } = useList();
  const present = useLive().users.filter((p) => p.userId !== me.id && match(p));
  return users.filter((u) => present.some((p) => p.userId === u.id));
}

export function Viewers({ taskId }: { taskId?: number }) {
  const { list, lists } = useList();
  const others = useOthers((p) => (taskId ? p.taskId === taskId : list ? p.listId === list.id : lists.some((l) => l.id === p.listId)));
  if (!others.length) return null;
  return (
    <span className="avatars viewers" role="group" aria-label={`Also viewing: ${others.map((u) => u.name).join(', ')}`}>
      {others.map((u) => <Avatar key={u.id} user={u} size={22} />)}
    </span>
  );
}

export function EditingNote({ taskId, field }: { taskId: number; field: Editing }) {
  const others = useOthers((p) => p.taskId === taskId && p.editing === field);
  if (!others.length) return null;
  const names = others.map((u) => u.name).join(', ');
  return <div className="editing-note" role="status">{names} {others.length > 1 ? 'are' : 'is'} {field === 'comment' ? 'writing a comment' : `editing the ${field}`}…</div>;
}
