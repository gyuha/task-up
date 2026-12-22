import type { DragEvent } from 'react';

/**
 * 태스크를 사이드바의 리스트로 끌어 옮긴다. 끄는 동안에는 데이터를 읽을 수 없고 종류(type)만 보이므로,
 * 같은 Space인지 가리려고 Space id를 종류에 담는다.
 */
const dragType = (spaceId: number) => `application/x-taskup-task-${spaceId}`;

/** 태스크 행·카드의 dragstart. 하위 태스크는 상위를 옮겨야 하므로 리스트로는 옮길 수 없다. */
export function startTaskDrag(e: DragEvent, task: { id: number; listId: number; parentId: number | null }, spaceId: number) {
  e.dataTransfer.setData('text/plain', String(task.id));
  if (task.parentId === null) e.dataTransfer.setData(dragType(spaceId), JSON.stringify({ id: task.id, listId: task.listId }));
}

/** 사이드바 리스트의 놓기 처리. 같은 Space의 태스크만 받고, 이미 그 리스트에 있으면 아무것도 하지 않는다. */
export const listDropTarget = (spaceId: number, listId: number, move: (taskId: number) => void) => ({
  onDragOver: (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(dragType(spaceId))) return;
    e.preventDefault();
    e.currentTarget.classList.add('drop');
  },
  onDragLeave: (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove('drop');
  },
  onDrop: (e: DragEvent) => {
    e.currentTarget.classList.remove('drop');
    const data = e.dataTransfer.getData(dragType(spaceId));
    if (!data) return;
    e.preventDefault();
    const task = JSON.parse(data) as { id: number; listId: number };
    if (task.listId !== listId) move(task.id);
  },
});
