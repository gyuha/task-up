import { useMemo, useRef } from 'react';
import { api, useSend, type TaskLink } from '../api';
import { useList } from '../context';
import { editorExtensions, type UploadFile } from './extensions';

/** 설명·댓글 편집기가 함께 쓰는 확장. 파일은 이 태스크의 첨부로 올리고, @는 사람과 태스크를 찾는다. */
export function useEditorExtensions(taskId: number, placeholder?: string) {
  const send = useSend();
  const { users, openTask } = useList();
  const live = useRef({ users, openTask });
  live.current = { users, openTask };
  const upload = useMemo<UploadFile>(() => async (file) => {
    const form = new FormData();
    form.append('file', file);
    return send.mutateAsync(['POST', `tasks/${taskId}/attachments`, form]).catch(() => undefined);
  }, [send.mutateAsync, taskId]);
  return useMemo(() => editorExtensions(upload, {
    users: () => live.current.users,
    tasks: (q) => api<TaskLink[]>('GET', `tasks?q=${encodeURIComponent(q)}`),
    open: (id) => setTimeout(() => live.current.openTask(id)),
  }, placeholder), [upload, placeholder]);
}
