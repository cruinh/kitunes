import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { groups, library } from '@/lib/api';
import { useSelection } from '@/hooks/useSelection';
import { useShiftKey } from '@/hooks/useShiftKey';
import { useLibraryDrag } from '@/hooks/useLibraryDrag';
import type { useLibraryFilters } from '@/hooks/useLibraryFilters';
import type { LibraryGroup, MediaItem, VideoType } from '@/lib/types';
import type { AutoFillItem, BulkEditFields } from '@/components/BulkEditSheet';

type Filters = ReturnType<typeof useLibraryFilters>;

export function useLibraryBrowser(groupId: number | undefined, filters: Filters) {
  const isRoot = groupId === undefined;
  const queryClient = useQueryClient();
  const isFlatten = filters.typeFilter === 'flatten';

  // ── Queries ─────────────────────────────────────────────────────────────────

  const mainQuery = useQuery({
    queryKey: isRoot ? ['library-groups', 'root'] : ['library-groups', groupId],
    queryFn: () => (isRoot ? groups.getRoot() : groups.get(groupId!)),
  });

  const searchQuery = useQuery({
    queryKey: ['library', 'search', filters.debouncedQuery, groupId ?? null],
    queryFn: () => library.search(filters.debouncedQuery, groupId),
    enabled: filters.isSearching,
  });

  const flattenQuery = useQuery({
    queryKey: ['library', 'flatten', groupId ?? null],
    queryFn: () => library.search('', groupId),
    enabled: isFlatten,
  });

  const allGroupsQuery = useQuery({
    queryKey: ['library-groups', 'all'],
    queryFn: () => groups.listAll(),
    enabled: isRoot && isFlatten,
  });

  const subtreeQuery = useQuery({
    queryKey: ['library-groups', groupId, 'subtree'],
    queryFn: () => groups.getSubtree(groupId!),
    enabled: !isRoot && isFlatten,
  });

  // ── Derived values ───────────────────────────────────────────────────────────

  const data = mainQuery.data;
  const items: MediaItem[] = data?.items ?? [];
  const children: LibraryGroup[] = data?.children ?? [];
  const groupName = data?.name;
  const parentId = data?.parent_id ?? null;

  // Build group-id → path label map for flatten mode.
  const groupPathMap = useMemo<Map<number, string> | null>(() => {
    if (!isFlatten) return null;
    const out = new Map<number, string>();

    if (isRoot) {
      const all = allGroupsQuery.data ?? [];
      const lookup = new Map(all.map((g) => [g.id!, g]));
      const cache = new Map<number, string>();
      const getPath = (id: number): string => {
        if (cache.has(id)) return cache.get(id)!;
        const g = lookup.get(id);
        if (!g) return '';
        const result = g.parent_id != null ? `${getPath(g.parent_id)} > ${g.name}` : g.name;
        cache.set(id, result);
        return result;
      };
      for (const g of all) out.set(g.id!, getPath(g.id!));
    } else {
      const sub = subtreeQuery.data ?? [];
      const lookup = new Map<number, { name: string; parent_id: number | null }>();
      for (const g of sub) lookup.set(g.id, g);
      const cache = new Map<number, string>();
      const getPath = (id: number): string => {
        if (id === groupId) return '';
        if (cache.has(id)) return cache.get(id)!;
        const g = lookup.get(id);
        if (!g) return '';
        const parentPath = g.parent_id != null && g.parent_id !== groupId ? getPath(g.parent_id) : '';
        const result = parentPath ? `${parentPath} > ${g.name}` : g.name;
        cache.set(id, result);
        return result;
      };
      for (const g of sub) out.set(g.id, getPath(g.id));
      out.set(groupId!, '');
    }

    return out;
  }, [isRoot, groupId, isFlatten, allGroupsQuery.data, subtreeQuery.data]);

  // ── Selection ─────────────────────────────────────────────────────────────

  const { selecting, setSelecting, selected, setSelected, toggle, cancel: cancelBase } = useSelection();
  const [selectedGroups, setSelectedGroups] = useState<Set<number>>(new Set());
  const [confirmRemove, setConfirmRemove] = useState(false);
  const shiftHeld = useShiftKey();
  const lastGroupId = useRef<number | null>(null);

  const toggleGroup = useCallback((id: number, rangeList?: LibraryGroup[]) => {
    if (rangeList && Platform.OS === 'web' && shiftHeld.current && lastGroupId.current !== null) {
      const anchorIdx = rangeList.findIndex((g) => g.id === lastGroupId.current);
      const targetIdx = rangeList.findIndex((g) => g.id === id);
      if (anchorIdx !== -1 && targetIdx !== -1) {
        const [from, to] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
        const rangeIds = rangeList.slice(from, to + 1).map((g) => g.id!);
        setSelectedGroups((prev) => {
          const next = new Set(prev);
          rangeIds.forEach((rid) => next.add(rid));
          return next;
        });
        return;
      }
    }
    lastGroupId.current = id;
    setSelectedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [shiftHeld]);

  const cancelSelect = useCallback(() => {
    cancelBase();
    setSelectedGroups(new Set());
    lastGroupId.current = null;
    setConfirmRemove(false);
  }, [cancelBase]);

  // ── Modal state ───────────────────────────────────────────────────────────

  const [fabVisible, setFabVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [createGroupVisible, setCreateGroupVisible] = useState(false);
  const [actionsItem, setActionsItem] = useState<MediaItem | null>(null);
  const [actionsGroup, setActionsGroup] = useState<LibraryGroup | null>(null);
  const [moveGroupVisible, setMoveGroupVisible] = useState(false);
  const [addToPlaylistVisible, setAddToPlaylistVisible] = useState(false);
  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [filePath, setFilePath] = useState('');
  const [newGroupName, setNewGroupName] = useState('');

  // ── Shared invalidation ───────────────────────────────────────────────────

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['library-groups'] });
    queryClient.invalidateQueries({ queryKey: ['library'] });
  };

  // ── Mutations ─────────────────────────────────────────────────────────────

  const addItem = useMutation({
    mutationFn: async () => {
      const item = await library.add(filePath.trim());
      if (groupId !== undefined) await library.moveToGroup(item.id, groupId);
      return item;
    },
    onSuccess: () => {
      invalidate();
      setFilePath('');
      setAddVisible(false);
    },
  });

  const createGroup = useMutation({
    mutationFn: () => groups.create({ name: newGroupName.trim(), parent_id: groupId }),
    onSuccess: () => {
      invalidate();
      setNewGroupName('');
      setCreateGroupVisible(false);
    },
  });

  const toggleFavorite = useMutation({
    mutationFn: (itemId: number) => library.toggleFavorite(itemId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['library-groups'] }),
  });

  const bulkMove = useMutation({
    mutationFn: (targetGroupId: number | null) =>
      Promise.all([
        ...Array.from(selected).map((id) => library.moveToGroup(id, targetGroupId)),
        ...Array.from(selectedGroups).map((id) => groups.update(id, { parent_id: targetGroupId })),
      ]),
    onSuccess: () => {
      if (selectedGroups.size > 0 && isFlatten) filters.setTypeFilter('all');
      invalidate();
      setMoveGroupVisible(false);
      cancelSelect();
    },
  });

  const bulkRemove = useMutation({
    mutationFn: () => Promise.all([
      ...Array.from(selected).map((id) => library.remove(id)),
      ...Array.from(selectedGroups).map((id) => groups.delete(id)),
    ]),
    onSuccess: () => {
      invalidate();
      cancelSelect();
    },
  });

  const bulkEdit = useMutation({
    mutationFn: async (fields: BulkEditFields) => {
      const ids = Array.from(selected);
      const calls: Promise<unknown>[] = [];
      if (fields.artist !== undefined || fields.album !== undefined)
        ids.forEach((id) =>
          calls.push(library.updateMetadata(id, {
            ...(fields.artist !== undefined && { artist: fields.artist }),
            ...(fields.album !== undefined && { album: fields.album }),
          })),
        );
      if (fields.genre !== undefined || fields.album_artist !== undefined || fields.disc_number !== undefined)
        ids.forEach((id) =>
          calls.push(library.updateAudioMetadata(id, {
            ...(fields.genre !== undefined && { genre: fields.genre }),
            ...(fields.album_artist !== undefined && { album_artist: fields.album_artist }),
            ...(fields.disc_number !== undefined && { disc_number: fields.disc_number ? Number(fields.disc_number) : null }),
          })),
        );
      if (
        fields.video_type !== undefined || fields.rating !== undefined ||
        fields.series !== undefined || fields.season !== undefined
      )
        ids.forEach((id) =>
          calls.push(library.updateVideoMetadata(id, {
            ...(fields.video_type !== undefined && { video_type: fields.video_type as VideoType | null }),
            ...(fields.rating !== undefined && { rating: fields.rating }),
            ...(fields.series !== undefined && { series: fields.series }),
            ...(fields.season !== undefined && { season: fields.season ? Number(fields.season) : null }),
          })),
        );
      await Promise.all(calls);
      if (fields.tags !== undefined)
        for (const id of ids) await library.updateTags(id, fields.tags);
    },
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['all-tags'] });
      setBulkEditVisible(false);
      cancelSelect();
    },
  });

  const autoFill = useMutation({
    mutationFn: (items: AutoFillItem[]) =>
      Promise.all(items.map(({ id, season, episode }) =>
        library.updateVideoMetadata(id, { season, episode }),
      )),
    onSuccess: () => {
      invalidate();
      setBulkEditVisible(false);
      cancelSelect();
    },
  });

  const moveGroup = useMutation({
    mutationFn: ({ id, parentId }: { id: number; parentId: number }) =>
      groups.update(id, { parent_id: parentId }),
    onSuccess: () => invalidate(),
  });

  const drag = useLibraryDrag((sourceId, targetId) =>
    moveGroup.mutate({ id: sourceId, parentId: targetId }),
  );

  // ── Return ────────────────────────────────────────────────────────────────

  const searchGroups: LibraryGroup[] = searchQuery.data?.groups ?? [];

  return {
    // Query state
    mainQuery,
    searchQuery,
    flattenQuery,
    // Derived
    items,
    children,
    searchGroups,
    groupName,
    parentId,
    groupPathMap,
    // Selection
    selecting, setSelecting,
    selected, setSelected,
    toggle,
    selectedGroups, setSelectedGroups,
    toggleGroup,
    cancelSelect,
    confirmRemove, setConfirmRemove,
    // Drag
    drag,
    // Modal state
    fabVisible, setFabVisible,
    addVisible, setAddVisible,
    createGroupVisible, setCreateGroupVisible,
    actionsItem, setActionsItem,
    actionsGroup, setActionsGroup,
    moveGroupVisible, setMoveGroupVisible,
    addToPlaylistVisible, setAddToPlaylistVisible,
    bulkEditVisible, setBulkEditVisible,
    filePath, setFilePath,
    newGroupName, setNewGroupName,
    // Mutations
    addItem,
    createGroup,
    toggleFavorite,
    bulkMove,
    bulkRemove,
    bulkEdit,
    autoFill,
    moveGroup,
  };
}
