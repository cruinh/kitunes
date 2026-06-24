import FontAwesome from '@expo/vector-icons/FontAwesome';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useLayoutEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { PlaylistColumnHeader, type PlaylistSortCol, type PlaylistSortDir } from '@/components/PlaylistColumnHeader';
import { PlaylistItem } from '@/components/PlaylistItem';
import { playlists } from '@/lib/api';
import type { MediaItem } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { startPlayback } from '@/lib/playbackUtils';
import { useSelection } from '@/hooks/useSelection';
import { accent, danger } from '@/lib/tokens';
import { showConfirm } from '@/lib/alert';

// ─── Sortable row wrapper ─────────────────────────────────────────────────────

type SortableProps = {
  item: MediaItem;
  positionNumber: number;
  isAudioOnly: boolean;
  isDragEnabled: boolean;
  onPlay: () => void;
  onNavigate: () => void;
  onRemove: () => void;
  removeDisabled: boolean;
  selecting: boolean;
  selected: boolean;
  onSelect: () => void;
};

function SortablePlaylistItem({ item, ...rest }: SortableProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const webStyle = {
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 10 : 0,
    ...(transform
      ? {
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
          transition: transition ?? undefined,
        }
      : {}),
  };

  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <View ref={setNodeRef as any} style={webStyle as any}>
      <PlaylistItem
        item={item}
        dragListeners={listeners}
        dragAttributes={attributes}
        {...rest}
      />
    </View>
  );
}

// ─── Sort helpers ─────────────────────────────────────────────────────────────

function sortItems(
  items: MediaItem[],
  col: PlaylistSortCol,
  dir: PlaylistSortDir,
): MediaItem[] {
  if (col === 'position') return items;

  return [...items].sort((a, b) => {
    let av: string | number | null = null;
    let bv: string | number | null = null;
    switch (col) {
      case 'title':        av = a.title;                                        bv = b.title; break;
      case 'type':         av = a.type;                                         bv = b.type; break;
      case 'disc_number':  av = a.audio_metadata?.disc_number ?? null;          bv = b.audio_metadata?.disc_number ?? null; break;
      case 'track_number': av = a.audio_metadata?.track_number ?? null;         bv = b.audio_metadata?.track_number ?? null; break;
      case 'album':        av = a.album;                                        bv = b.album; break;
      case 'artist':       av = a.audio_metadata?.album_artist ?? a.artist;     bv = b.audio_metadata?.album_artist ?? b.artist; break;
    }
    const cmp =
      typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : (av ?? '').toString().localeCompare((bv ?? '').toString());
    return dir === 'asc' ? cmp : -cmp;
  });
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlistId = Number(id);
  const colors = useColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const setQueue = usePlaybackStore((s) => s.setQueue);

  const { selecting, setSelecting, selected, setSelected, toggle, cancel: cancelItemSelect } = useSelection();
  const [confirmRemove, setConfirmRemove] = useState(false);

  const cancelSelect = () => {
    cancelItemSelect();
    setConfirmRemove(false);
  };

  const toggleSelect = (itemId: number) => toggle(itemId);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: selecting
        ? () => (
            <Pressable onPress={cancelSelect} className="px-2" hitSlop={8}>
              <Text className="text-lg text-accent">Cancel</Text>
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, selecting]);

  const [sortCol, setSortCol] = useState<PlaylistSortCol>('position');
  const [sortDir, setSortDir] = useState<PlaylistSortDir>('asc');

  const isDragEnabled = sortCol === 'position' && sortDir === 'asc';

  const [pendingOrder, setPendingOrder] = useState<number[] | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['playlists', playlistId],
    queryFn: () => playlists.get(playlistId),
  });

  useEffect(() => {
    if (data) navigation.setOptions({ title: data.name });
  }, [data, navigation]);

  const isAudioOnly = useMemo(
    () => (data?.items.length ?? 0) > 0 && (data?.items ?? []).every((i) => i.type === 'audio'),
    [data?.items],
  );

  const baseItems = useMemo<MediaItem[]>(() => {
    if (!data?.items) return [];
    if (!pendingOrder) return data.items;
    const byId = new Map(data.items.map((i) => [i.id, i]));
    return pendingOrder.map((id) => byId.get(id)).filter(Boolean) as MediaItem[];
  }, [data?.items, pendingOrder]);

  const displayItems = useMemo(
    () => sortItems(baseItems, sortCol, sortDir),
    [baseItems, sortCol, sortDir],
  );

  const positionMap = useMemo(
    () => new Map(baseItems.map((item, i) => [item.id, i + 1])),
    [baseItems],
  );

  const handleSort = useCallback((col: PlaylistSortCol) => {
    setSortCol((prev) => {
      if (prev === col) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return col;
      }
      setSortDir('asc');
      return col;
    });
    setPendingOrder(null);
  }, []);

  const removeItem = useMutation({
    mutationFn: (mediaId: number) => playlists.removeItem(playlistId, mediaId),
    onSuccess: () => {
      setPendingOrder(null);
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
    },
  });

  const bulkRemove = useMutation({
    mutationFn: () =>
      Promise.all(Array.from(selected).map((mediaId) => playlists.removeItem(playlistId, mediaId))),
    onSuccess: () => {
      setPendingOrder(null);
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      cancelSelect();
    },
  });

  const deletePlaylist = useMutation({
    mutationFn: () => playlists.delete(playlistId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      router.back();
    },
  });

  const handleDelete = () => {
    showConfirm(
      'Delete Playlist',
      `Delete "${data?.name}"? This won't affect any of the items in it.`,
      () => deletePlaylist.mutate(),
      'Delete',
      () => {},
    );
  };

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: number[]) => playlists.reorder(playlistId, orderedIds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      setPendingOrder(null);
    },
    onError: () => {
      setPendingOrder(null);
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
    },
  });

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!isDragEnabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const currentIds = baseItems.map((i) => i.id);
    const oldIndex = currentIds.indexOf(Number(active.id));
    const newIndex = currentIds.indexOf(Number(over.id));
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(currentIds, oldIndex, newIndex);
    setPendingOrder(reordered);
    reorderMutation.mutate(reordered);
  };

  if (isLoading) return <ActivityIndicator className="flex-1" />;

  if (isError || !data) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">Could not load playlist.</Text>
      </View>
    );
  }

  return (
    <>
      <View className="flex-1">
        {!selecting && (
          <PlaylistColumnHeader
            isAudioOnly={isAudioOnly}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={handleSort}
          />
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={displayItems.map((i) => i.id)}
            strategy={verticalListSortingStrategy}
          >
            <ScrollView>
              {displayItems.map((item, index) => (
                <SortablePlaylistItem
                  key={item.id}
                  item={item}
                  positionNumber={positionMap.get(item.id) ?? index + 1}
                  isAudioOnly={isAudioOnly}
                  isDragEnabled={isDragEnabled && !selecting}
                  onPlay={() =>
                    startPlayback(() => {
                      setQueue(displayItems, index);
                      useUiStore.getState().openNowPlaying();
                    })
                  }
                  onNavigate={() => router.push(`/library/item/${item.id}`)}
                  onRemove={() => removeItem.mutate(item.id)}
                  removeDisabled={removeItem.isPending}
                  selecting={selecting}
                  selected={selected.has(item.id)}
                  onSelect={() => toggleSelect(item.id)}
                />
              ))}
              {displayItems.length === 0 && (
                <View className="pt-[60px] items-center gap-3">
                  <Text className="text-base text-text-secondary">No items in this playlist.</Text>
                </View>
              )}
            </ScrollView>
          </SortableContext>
        </DndContext>
      </View>

      {selecting ? (
        <View className="p-4 pb-8 border-t border-hairline border-border gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-secondary">{selected.size} selected</Text>
            <View className="flex-row items-center gap-1.5">
              <Pressable onPress={() => setSelected(new Set(displayItems.map((i) => i.id)))} hitSlop={8}>
                <Text className="text-sm text-accent">All</Text>
              </Pressable>
              <Text className="text-sm text-text-dim">·</Text>
              <Pressable onPress={() => setSelected(new Set())} hitSlop={8}>
                <Text className="text-sm text-accent">None</Text>
              </Pressable>
            </View>
          </View>

          {confirmRemove ? (
            <View className="gap-2.5">
              <Text className="text-sm text-center text-text">
                Remove {selected.size} {selected.size === 1 ? 'item' : 'items'} from playlist?
              </Text>
              <View className="flex-row gap-2.5">
                <Pressable
                  className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
                  onPress={() => setConfirmRemove(false)}
                  disabled={bulkRemove.isPending}
                >
                  <Text className="text-base text-text">Cancel</Text>
                </Pressable>
                <Pressable
                  className="flex-1 py-3 rounded-[10px] bg-danger items-center"
                  onPress={() => bulkRemove.mutate()}
                  disabled={bulkRemove.isPending}
                >
                  {bulkRemove.isPending
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <Text className="text-white text-base font-semibold">Remove</Text>}
                </Pressable>
              </View>
              {bulkRemove.isError && (
                <Text className="text-sm text-center text-danger">Something went wrong.</Text>
              )}
            </View>
          ) : (
            <Pressable
              className={`flex-row items-center justify-center gap-2 bg-danger py-3 rounded-[10px]${selected.size === 0 ? ' opacity-40' : ''}`}
              onPress={() => setConfirmRemove(true)}
              disabled={selected.size === 0}
            >
              <FontAwesome name="trash" size={15} color="#fff" />
              <Text className="text-white text-base font-semibold">Remove Selected</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View className="flex-row border-t py-3 px-4 gap-4 border-border">
          <Pressable
            className="flex-row items-center gap-2 py-2 px-4 rounded-lg bg-background-elevated"
            onPress={() => {
              if (displayItems.length > 0) {
                startPlayback(() => {
                  setQueue(displayItems);
                  useUiStore.getState().openNowPlaying();
                });
              }
            }}
            disabled={displayItems.length === 0}
          >
            <FontAwesome name="play" size={16} color={colors.icon} />
            <Text className="text-sm font-medium text-text">Play All</Text>
          </Pressable>

          <Pressable
            className="flex-row items-center gap-2 py-2 px-4 rounded-lg bg-background-elevated"
            onPress={() => router.push(`/playlists/${id}/edit`)}
          >
            <FontAwesome name="pencil" size={16} color={colors.icon} />
            <Text className="text-sm font-medium text-text">Edit</Text>
          </Pressable>

          <Pressable
            className="flex-row items-center gap-2 py-2 px-4 rounded-lg bg-background-elevated"
            onPress={() => setSelecting(true)}
            disabled={displayItems.length === 0}
          >
            <FontAwesome name="check-square-o" size={16} color={colors.icon} />
            <Text className="text-sm font-medium text-text">Select</Text>
          </Pressable>

          <Pressable
            className="flex-row items-center gap-2 py-2 px-4 rounded-lg bg-background-elevated"
            onPress={handleDelete}
            disabled={deletePlaylist.isPending}
          >
            <FontAwesome name="trash" size={16} color={danger} />
            <Text className="text-sm font-medium text-danger">Delete</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}
