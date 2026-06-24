import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { music, library, type TagFilter } from '@/lib/api';
import type { AlbumSummary, ArtistSummary, MediaItem, VideoType } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';
import { useUiStore } from '@/store/uiStore';
import { BulkEditSheet, type BulkEditFields } from '@/components/BulkEditSheet';
import { TagFilterPanel } from '@/components/TagFilterPanel';
import { SettingsButton } from '@/components/SettingsButton';
import StandardButton from '@/components/StandardButton';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Drawer } from 'react-native-drawer-layout';
import { router, useNavigation } from 'expo-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

type Tab = 'artists' | 'albums';

const GRID_PADDING = 12;
const GRID_GAP = 8;

function albumKey(item: AlbumSummary) {
  return `${item.artist ?? ''}::${item.album}::${item.parent_dir ?? ''}`;
}

function albumUrl(item: AlbumSummary): any {
  const params = new URLSearchParams({ artist: item.artist ?? '' });
  if (item.parent_dir) params.set('folder', item.parent_dir);
  return `/music/album/${encodeURIComponent(item.album)}?${params}`;
}

function SelectCircle({ selected }: { selected: boolean }) {
  return (
    <View className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center${selected ? ' bg-accent border-accent' : ' border-border'}`}>
      {selected && <FontAwesome name="check" size={11} color="#fff" />}
    </View>
  );
}

function ArtistRow({ item, selecting, isSelected, onSelect }: {
  item: ArtistSummary;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const colors = useColors();
  const albumLabel = item.album_count === 1 ? '1 album' : `${item.album_count} albums`;
  const trackLabel = item.track_count === 1 ? '1 track' : `${item.track_count} tracks`;
  return (
    <Pressable
      className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
      onPress={selecting ? onSelect : () => router.push(`/music/artist/${encodeURIComponent(item.name)}` as any)}
    >
      {selecting
        ? <SelectCircle selected={!!isSelected} />
        : <CoverArt id={item.representative_id} size={44} style={{ borderRadius: 4 }} />}
      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>{item.name}</Text>
        <Text className="text-sm mt-[1px] text-text-secondary" numberOfLines={1}>
          {albumLabel} · {trackLabel}
        </Text>
      </View>
      {!selecting && <FontAwesome name="chevron-right" size={12} color={colors.textDim} />}
    </Pressable>
  );
}

function AlbumRow({ item, selecting, isSelected, onSelect }: {
  item: AlbumSummary;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const colors = useColors();
  const trackLabel = item.track_count === 1 ? '1 track' : `${item.track_count} tracks`;
  return (
    <Pressable
      className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
      onPress={selecting ? onSelect : () => router.push(albumUrl(item))}
    >
      {selecting
        ? <SelectCircle selected={!!isSelected} />
        : <CoverArt id={item.representative_id} size={44} style={{ borderRadius: 4 }} />}
      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>{item.album}</Text>
        <Text className="text-sm mt-[1px] text-text-secondary" numberOfLines={1}>
          {item.artist ?? 'Unknown Artist'} · {trackLabel}
        </Text>
      </View>
      {!selecting && <FontAwesome name="chevron-right" size={12} color={colors.textDim} />}
    </Pressable>
  );
}

function AlbumGridCell({ item, cellSize, selecting, isSelected, onSelect }: {
  item: AlbumSummary;
  cellSize: number;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  return (
    <Pressable
      className="gap-1"
      style={{ width: cellSize }}
      onPress={selecting ? onSelect : () => router.push(albumUrl(item))}
    >
      <View style={{ width: cellSize, height: cellSize }}>
        <CoverArt id={item.representative_id} size={cellSize} style={{ borderRadius: 6 }} />
        {selecting && (
          <View className="absolute top-1.5 left-1.5">
            <SelectCircle selected={!!isSelected} />
          </View>
        )}
      </View>
      <Text className="text-sm font-medium text-text mt-0.5" style={{ lineHeight: 18 }} numberOfLines={2}>
        {item.album}
      </Text>
      <Text className="text-xs text-text-secondary" numberOfLines={1}>
        {item.artist ?? 'Unknown Artist'}
      </Text>
    </Pressable>
  );
}

function ArtistGridCell({ item, cellSize, selecting, isSelected, onSelect }: {
  item: ArtistSummary;
  cellSize: number;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const albumLabel = item.album_count === 1 ? '1 album' : `${item.album_count} albums`;
  return (
    <Pressable
      className="gap-1"
      style={{ width: cellSize }}
      onPress={selecting ? onSelect : () => router.push(`/music/artist/${encodeURIComponent(item.name)}` as any)}
    >
      <View style={{ width: cellSize, height: cellSize }}>
        <CoverArt id={item.representative_id} size={cellSize} style={{ borderRadius: 6 }} />
        {selecting && (
          <View className="absolute top-1.5 left-1.5">
            <SelectCircle selected={!!isSelected} />
          </View>
        )}
      </View>
      <Text className="text-sm font-medium text-text mt-0.5" style={{ lineHeight: 18 }} numberOfLines={2}>
        {item.name}
      </Text>
      <Text className="text-xs text-text-secondary" numberOfLines={1}>{albumLabel}</Text>
    </Pressable>
  );
}

export default function MusicBrowseScreen() {
  const { width } = useWindowDimensions();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('artists');
  const albumsView = useUiStore((s) => s.albumsView);
  const albumGridCols = useUiStore((s) => s.albumGridCols);

  const cellSize = Math.floor((width - GRID_PADDING * 2 - GRID_GAP * (albumGridCols - 1)) / albumGridCols);

  const [selecting, setSelecting] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [resolvedTracks, setResolvedTracks] = useState<MediaItem[]>([]);
  const [resolving, setResolving] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filter, setFilter] = useState<TagFilter>({ include: [], exclude: [] });

  const hasFilter = filter.include.length > 0 || filter.exclude.length > 0;

  const artistsQuery = useQuery({
    queryKey: ['music-artists', filter],
    queryFn: () => music.artists(filter),
    enabled: tab === 'artists',
  });

  const albumsQuery = useQuery({
    queryKey: ['music-albums', filter],
    queryFn: () => music.albums(undefined, filter),
    enabled: tab === 'albums',
  });

  const artists = artistsQuery.data ?? [];
  const albums = albumsQuery.data ?? [];

  // Clear selection when switching tabs — keys are tab-specific
  useEffect(() => { setSelectedKeys(new Set()); }, [tab]);

  const toggleKey = (key: string) => setSelectedKeys((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const cancelSelect = () => {
    setSelecting(false);
    setSelectedKeys(new Set());
  };

  const selectAll = () => {
    setSelectedKeys(
      tab === 'albums'
        ? new Set(albums.map(albumKey))
        : new Set(artists.map((a) => a.name)),
    );
  };

  const openBulkEdit = async () => {
    if (selectedKeys.size === 0) return;
    setResolving(true);
    try {
      const seen = new Set<number>();
      const allTracks: MediaItem[] = [];
      const addTracks = (tracks: MediaItem[]) => {
        for (const t of tracks) {
          if (!seen.has(t.id)) { seen.add(t.id); allTracks.push(t); }
        }
      };

      if (tab === 'albums') {
        const selected = albums.filter((a) => selectedKeys.has(albumKey(a)));
        const results = await Promise.all(
          selected.map((a) => music.albumItems(a.album, a.artist ?? '', a.parent_dir)),
        );
        results.forEach(addTracks);
      } else {
        const selected = artists.filter((a) => selectedKeys.has(a.name));
        const results = await Promise.all(
          selected.map((a) => music.artistItems(a.name)),
        );
        results.forEach(addTracks);
      }

      setResolvedTracks(allTracks);
      setBulkEditVisible(true);
    } finally {
      setResolving(false);
    }
  };

  const bulkEdit = useMutation({
    mutationFn: async (fields: BulkEditFields) => {
      const ids = resolvedTracks.map((t) => t.id);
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
            ...(fields.disc_number !== undefined && {
              disc_number: fields.disc_number ? Number(fields.disc_number) : null,
            }),
          })),
        );

      await Promise.all(calls);
      if (fields.tags !== undefined)
        for (const id of ids) await library.updateTags(id, fields.tags);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['library-groups'] });
      queryClient.invalidateQueries({ queryKey: ['music-albums'] });
      queryClient.invalidateQueries({ queryKey: ['music-artists'] });
      queryClient.invalidateQueries({ queryKey: ['all-tags'] });
      setBulkEditVisible(false);
      cancelSelect();
    },
  });

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => selecting ? (
        <StandardButton text="Cancel" onPress={cancelSelect} className="px-3" textClassName="text-[16px] text-accent" />
      ) : (
        <View className="flex-row items-center">
          {albumsView === 'grid' && (
            <>
              <StandardButton
                icon={{ name: 'angle-double-up', size: 15, color: accent }}
                onPress={() => useUiStore.getState().setAlbumGridCols(Math.min(12, albumGridCols + 1))}
                disabled={albumGridCols >= 12}
                className={`px-2${albumGridCols >= 12 ? ' opacity-40' : ''}`}
              />
              <StandardButton
                icon={{ name: 'angle-double-down', size: 15, color: accent }}
                onPress={() => useUiStore.getState().setAlbumGridCols(Math.max(2, albumGridCols - 1))}
                disabled={albumGridCols <= 2}
                className={`px-2${albumGridCols <= 2 ? ' opacity-40' : ''}`}
              />
            </>
          )}
          <StandardButton
            icon={{ name: albumsView === 'grid' ? 'list' : 'th-large', size: 17, color: accent }}
            onPress={() => useUiStore.getState().setAlbumsView(albumsView === 'grid' ? 'list' : 'grid')}
            className="px-3"
          />
          <StandardButton
            icon={{ name: 'filter', size: 16, color: accent }}
            onPress={() => setFilterOpen((v) => !v)}
            className={`px-2${hasFilter ? '' : ' opacity-50'}`}
          />
          <StandardButton text="Select" onPress={() => setSelecting(true)} className="px-3" textClassName="text-[16px] text-accent" />
          <SettingsButton />
        </View>
      ),
    });
  }, [selecting, navigation, albumsView, albumGridCols, filterOpen, hasFilter]);

  const noneSelected = selectedKeys.size === 0;
  const countLabel = tab === 'albums'
    ? `${selectedKeys.size} ${selectedKeys.size === 1 ? 'album' : 'albums'} selected`
    : `${selectedKeys.size} ${selectedKeys.size === 1 ? 'artist' : 'artists'} selected`;

  return (
    <Drawer
      open={filterOpen}
      onOpen={() => setFilterOpen(true)}
      onClose={() => setFilterOpen(false)}
      drawerPosition="left"
      drawerType="slide"
      drawerStyle={{ width: 280 }}
      renderDrawerContent={() => (
        <TagFilterPanel filter={filter} onChange={setFilter} />
      )}
    >
    <View className="flex-1 bg-background">
      <View className="flex-row m-4 rounded-[10px] border-hairline overflow-hidden border-border">
        {(['artists', 'albums'] as Tab[]).map((t) => (
          <Pressable
            key={t}
            className={`flex-1 items-center py-[9px]${tab === t ? ' bg-accent' : ''}`}
            onPress={() => setTab(t)}
          >
            <Text className={`text-sm font-semibold${tab === t ? ' text-white' : ' text-text-secondary'}`}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'artists' ? (
        artistsQuery.isLoading ? <ActivityIndicator className="flex-1" /> : albumsView === 'grid' ? (
          <FlatList
            key={`grid-${albumGridCols}`}
            data={artists}
            keyExtractor={(item) => item.name}
            numColumns={albumGridCols}
            columnWrapperStyle={{ gap: GRID_GAP }}
            contentContainerStyle={{ padding: GRID_PADDING, gap: GRID_GAP }}
            renderItem={({ item }) => (
              <ArtistGridCell
                item={item}
                cellSize={cellSize}
                selecting={selecting}
                isSelected={selectedKeys.has(item.name)}
                onSelect={() => toggleKey(item.name)}
              />
            )}
            ListEmptyComponent={
              <Text className="text-center mt-12 text-base text-text-secondary">No artists found.</Text>
            }
          />
        ) : (
          <FlatList
            key="list"
            data={artists}
            keyExtractor={(item) => item.name}
            renderItem={({ item }) => (
              <ArtistRow
                item={item}
                selecting={selecting}
                isSelected={selectedKeys.has(item.name)}
                onSelect={() => toggleKey(item.name)}
              />
            )}
            ListEmptyComponent={
              <Text className="text-center mt-12 text-base text-text-secondary">No artists found.</Text>
            }
          />
        )
      ) : albumsQuery.isLoading ? <ActivityIndicator className="flex-1" /> : albumsView === 'grid' ? (
        <FlatList
          key={`grid-${albumGridCols}`}
          data={albums}
          keyExtractor={(item) => albumKey(item)}
          numColumns={albumGridCols}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ padding: GRID_PADDING, gap: GRID_GAP }}
          renderItem={({ item }) => (
            <AlbumGridCell
              item={item}
              cellSize={cellSize}
              selecting={selecting}
              isSelected={selectedKeys.has(albumKey(item))}
              onSelect={() => toggleKey(albumKey(item))}
            />
          )}
          ListEmptyComponent={
            <Text className="text-center mt-12 text-base text-text-secondary">No albums found.</Text>
          }
        />
      ) : (
        <FlatList
          key="list"
          data={albums}
          keyExtractor={(item) => albumKey(item)}
          renderItem={({ item }) => (
            <AlbumRow
              item={item}
              selecting={selecting}
              isSelected={selectedKeys.has(albumKey(item))}
              onSelect={() => toggleKey(albumKey(item))}
            />
          )}
          ListEmptyComponent={
            <Text className="text-center mt-12 text-base text-text-secondary">No albums found.</Text>
          }
        />
      )}

      {selecting && (
        <View className="p-4 pb-8 border-t border-hairline border-border gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-secondary">{countLabel}</Text>
            <View className="flex-row items-center gap-1.5">
              <StandardButton text="All" onPress={selectAll} textClassName="text-accent text-sm" />
              <Text className="text-sm text-text-dim">·</Text>
              <StandardButton text="None" onPress={() => setSelectedKeys(new Set())} textClassName="text-accent text-sm" />
            </View>
          </View>
          <Pressable
            className={`flex-row items-center justify-center gap-2 bg-accent py-3 rounded-[10px]${noneSelected || resolving ? ' opacity-40' : ''}`}
            onPress={openBulkEdit}
            disabled={noneSelected || resolving}
          >
            {resolving
              ? <ActivityIndicator color="#fff" size="small" />
              : (
                <>
                  <FontAwesome name="pencil" size={15} color="#fff" />
                  <Text className="text-white text-base font-semibold">Edit Metadata</Text>
                </>
              )}
          </Pressable>
        </View>
      )}

      <BulkEditSheet
        visible={bulkEditVisible}
        items={resolvedTracks}
        onClose={() => setBulkEditVisible(false)}
        onSave={(fields) => bulkEdit.mutate(fields)}
        isPending={bulkEdit.isPending}
        isError={bulkEdit.isError}
      />
    </View>
    </Drawer>
  );
}
