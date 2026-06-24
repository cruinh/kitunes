import { useState } from 'react';

export function useLibraryDrag(onDrop: (sourceId: number, targetId: number) => void) {
  const [draggedGroupId, setDraggedGroupId] = useState<number | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<number | null>(null);

  const getDragProps = (groupId: number) => ({
    isDragOver: dragOverGroupId === groupId && draggedGroupId !== groupId,
    onDragStart: () => setDraggedGroupId(groupId),
    onDragEnter: () => {
      if (draggedGroupId !== null && draggedGroupId !== groupId)
        setDragOverGroupId(groupId);
    },
    onDragLeave: () => setDragOverGroupId((prev) => (prev === groupId ? null : prev)),
    onDrop: () => {
      if (draggedGroupId !== null && draggedGroupId !== groupId)
        onDrop(draggedGroupId, groupId);
      setDraggedGroupId(null);
      setDragOverGroupId(null);
    },
    onDragEnd: () => {
      setDraggedGroupId(null);
      setDragOverGroupId(null);
    },
  });

  return { getDragProps };
}
