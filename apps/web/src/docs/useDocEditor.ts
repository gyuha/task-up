import { useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, queryClient, useSend, useUsers, type Space, type Task, type TaskLink } from '../api';
import { editorExtensions, type UploadFile } from '../editor/extensions';
import { linkedDatabaseExtras } from './LinkedDatabase';

/** Docs 편집기가 쓰는 확장. 파일은 이 페이지에 올리고, @는 사람과 태스크를 찾으며 태스크는 눌러서 그 리스트로 간다. */
export function useDocExtensions(pageId: number, placeholder?: string) {
  const send = useSend();
  const users = useUsers().data ?? [];
  const navigate = useNavigate();
  const live = useRef({ users, navigate });
  live.current = { users, navigate };
  const upload = useMemo<UploadFile>(() => async (file) => {
    const form = new FormData();
    form.append('file', file);
    return send.mutateAsync(['POST', `docs/pages/${pageId}/files`, form]).catch(() => undefined);
  }, [send.mutateAsync, pageId]);
  return useMemo(() => editorExtensions(upload, {
    users: () => live.current.users,
    tasks: (q) => api<TaskLink[]>('GET', `tasks?q=${encodeURIComponent(q)}`),
    open: async (id) => {
      const task = await api<Task>('GET', `tasks/${id}`).catch(() => null);
      const spaces = queryClient.getQueryData<Space[]>(['spaces']) ?? [];
      const list = spaces.flatMap((s) => s.lists).find((l) => l.id === task?.listId);
      if (task && list) live.current.navigate(`/l/${list.code}/list?task=${task.code}`);
    },
  }, placeholder ?? "Type '/' for commands", linkedDatabaseExtras), [upload, placeholder]);
}
