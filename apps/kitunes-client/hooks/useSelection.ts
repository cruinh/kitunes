import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useShiftKey } from './useShiftKey';

export function useSelection() {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const lastSelectedId = useRef<number | null>(null);
  const shiftHeld = useShiftKey();

  const cancel = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
    lastSelectedId.current = null;
  }, []);

  const toggle = useCallback(<T extends { id: number }>(id: number, rangeList?: T[]) => {
    if (rangeList && Platform.OS === 'web' && shiftHeld.current && lastSelectedId.current !== null) {
      const anchorIdx = rangeList.findIndex((i) => i.id === lastSelectedId.current);
      const targetIdx = rangeList.findIndex((i) => i.id === id);
      if (anchorIdx !== -1 && targetIdx !== -1) {
        const [from, to] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
        const rangeIds = rangeList.slice(from, to + 1).map((i) => i.id);
        setSelected((prev) => {
          const next = new Set(prev);
          rangeIds.forEach((rid) => next.add(rid));
          return next;
        });
        return;
      }
    }
    lastSelectedId.current = id;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return { selecting, setSelecting, selected, setSelected, toggle, cancel };
}
