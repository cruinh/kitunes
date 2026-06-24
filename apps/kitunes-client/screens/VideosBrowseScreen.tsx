import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { BulkEditSheet, type BulkEditFields } from '@/components/BulkEditSheet';
import { TagFilterPanel } from '@/components/TagFilterPanel';
import StandardButton from '@/components/StandardButton';
import { videos, library, type TagFilter } from '@/lib/api';
import type { MediaItem, VideoShowSummary, VideoType } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';
import { displayTitle } from '@/lib/displayTitle';
import { useUiStore } from '@/store/uiStore';
import { useSelection } from '@/hooks/useSelection';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Drawer } from 'react-native-drawer-layout';
import { router, useNavigation } from 'expo-router';
import { useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

type Tab = 'movies' | 'tv' | 'other';

const GRID_PADDING = 12;
const GRID_GAP = 8;
const POSTER_RATIO = 3 / 2;

function movieYear(item: MediaItem): string | null {
  if (item.year != null) return String(item.year);
  const date = item.video_metadata?.production_date ?? item.video_metadata?.air_date;
  return date ? date.slice(0, 4) : null;
}

function SelectCircle({ selected }: { selected: boolean }) {
  return (
    <View className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center${selected ? ' bg-accent border-accent' : ' border-border'}`}>
      {selected && <FontAwesome name="check" size={11} color="#fff" />}
    </View>
  );
}

// ─── Movie rows / cells ───────────────────────────────────────────────────────

function MovieRow({ item, selecting, isSelected, onSelect }: {
  item: MediaItem;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const colors = useColors();
  const year = movieYear(item);
  const posterWidth = 40;
  const posterHeight = Math.round(posterWidth * POSTER_RATIO);
  return (
    <Pressable
      className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
      onPress={selecting ? onSelect : () => router.push(`/videos/item/${item.id}` as any)}
    >
      {selecting
        ? <SelectCircle selected={!!isSelected} />
        : <CoverArt id={item.id} size={posterHeight} width={posterWidth} style={{ borderRadius: 3 }} />}
      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>{displayTitle(item)}</Text>
        {year && <Text className="text-sm mt-[1px] text-text-secondary">{year}</Text>}
      </View>
      {!selecting && <FontAwesome name="chevron-right" size={12} color={colors.textDim} />}
    </Pressable>
  );
}

function MovieGridCell({ item, cellWidth, selecting, isSelected, onSelect }: {
  item: MediaItem;
  cellWidth: number;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const cellHeight = Math.round(cellWidth * POSTER_RATIO);
  const year = movieYear(item);
  return (
    <Pressable
      className="gap-1"
      style={{ width: cellWidth }}
      onPress={selecting ? onSelect : () => router.push(`/videos/item/${item.id}` as any)}
    >
      <View style={{ width: cellWidth, height: cellHeight }}>
        <CoverArt id={item.id} size={cellHeight} width={cellWidth} style={{ borderRadius: 5 }} />
        {selecting && (
          <View className="absolute top-1.5 left-1.5">
            <SelectCircle selected={!!isSelected} />
          </View>
        )}
      </View>
      <Text className="text-sm font-medium text-text mt-0.5" numberOfLines={2} style={{ lineHeight: 18 }}>
        {displayTitle(item)}
      </Text>
      {year && <Text className="text-xs text-text-secondary">{year}</Text>}
    </Pressable>
  );
}

// ─── TV Show rows / cells ─────────────────────────────────────────────────────

function ShowRow({ item }: { item: VideoShowSummary }) {
  const colors = useColors();
  const posterWidth = 40;
  const posterHeight = Math.round(posterWidth * POSTER_RATIO);
  const seasonLabel = item.season_count === 1 ? '1 Season' : `${item.season_count} Seasons`;
  const epLabel = item.episode_count === 1 ? '1 Episode' : `${item.episode_count} Episodes`;
  return (
    <Pressable
      className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
      onPress={() => router.push(`/videos/show/${item.representative_id}?series=${encodeURIComponent(item.series)}` as any)}
    >
      <CoverArt id={item.representative_id} size={posterHeight} width={posterWidth} style={{ borderRadius: 3 }} />
      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>{item.series}</Text>
        <Text className="text-sm mt-[1px] text-text-secondary">{seasonLabel} · {epLabel}</Text>
      </View>
      <FontAwesome name="chevron-right" size={12} color={colors.textDim} />
    </Pressable>
  );
}

function ShowGridCell({ item, cellWidth }: { item: VideoShowSummary; cellWidth: number }) {
  const cellHeight = Math.round(cellWidth * POSTER_RATIO);
  return (
    <Pressable
      className="gap-1"
      style={{ width: cellWidth }}
      onPress={() => router.push(`/videos/show/${item.representative_id}?series=${encodeURIComponent(item.series)}` as any)}
    >
      <CoverArt id={item.representative_id} size={cellHeight} width={cellWidth} style={{ borderRadius: 5 }} />
      <Text className="text-sm font-medium text-text mt-0.5" numberOfLines={2} style={{ lineHeight: 18 }}>
        {item.series}
      </Text>
    </Pressable>
  );
}

// ─── Other row ────────────────────────────────────────────────────────────────

function OtherRow({ item, selecting, isSelected, onSelect }: {
  item: MediaItem;
  selecting?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
}) {
  const colors = useColors();
  function fmt(s: number | null) {
    if (!s) return '';
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  }
  return (
    <Pressable
      className="flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border"
      onPress={selecting ? onSelect : () => router.push(`/videos/item/${item.id}` as any)}
    >
      {selecting && <SelectCircle selected={!!isSelected} />}
      <View className="flex-1">
        <Text className="text-base text-text" numberOfLines={1}>{displayTitle(item)}</Text>
      </View>
      <Text className="text-sm text-text-dim shrink-0">{fmt(item.duration)}</Text>
      {!selecting && <FontAwesome name="chevron-right" size={12} color={colors.textDim} />}
    </Pressable>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function VideosBrowseScreen() {
  const { width } = useWindowDimensions();
  const navigation = useNavigation();
  const colors = useColors();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('movies');
  const videosView = useUiStore((s) => s.videosView);
  const videosGridCols = useUiStore((s) => s.videosGridCols);
  const sel = useSelection();
  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [tagFilter, setTagFilter] = useState<TagFilter>({ include: [], exclude: [] });
  const [tagFilterOpen, setTagFilterOpen] = useState(false);
  const hasTagFilter = tagFilter.include.length > 0 || tagFilter.exclude.length > 0;

  const cellWidth = Math.floor((width - GRID_PADDING * 2 - GRID_GAP * (videosGridCols - 1)) / videosGridCols);

  const moviesQuery = useQuery({ queryKey: ['video-movies'], queryFn: videos.movies, enabled: tab === 'movies' });
  const showsQuery  = useQuery({ queryKey: ['video-shows'],  queryFn: videos.shows,  enabled: tab === 'tv' });
  const otherQuery  = useQuery({ queryKey: ['video-other'],  queryFn: videos.other,  enabled: tab === 'other' });

  const applyTagFilter = (items: MediaItem[]) => {
    if (!hasTagFilter) return items;
    return items.filter((item) => {
      const tags = item.tags ?? [];
      if (tagFilter.include.length > 0 && !tagFilter.include.every((t) => tags.includes(t))) return false;
      if (tagFilter.exclude.length > 0 && tagFilter.exclude.some((t) => tags.includes(t))) return false;
      return true;
    });
  };

  const currentItems: MediaItem[] = applyTagFilter(
    tab === 'movies'
      ? (moviesQuery.data ?? [])
      : tab === 'other'
      ? (otherQuery.data ?? [])
      : []
  );

  const selectedItems = currentItems.filter((i) => sel.selected.has(i.id));

  const hasSelectMode = tab !== 'tv';
  const isViewToggleVisible = tab === 'movies' || tab === 'tv';

  // Clear selection when switching tabs
  const switchTab = (t: Tab) => { sel.cancel(); setTab(t); };

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => sel.selecting ? (
        <Pressable onPress={sel.cancel} hitSlop={8} className="px-3">
          <Text className="text-[16px] text-accent">Cancel</Text>
        </Pressable>
      ) : (
        <View className="flex-row items-center">
          {isViewToggleVisible && videosView === 'grid' && (
            <>
              <StandardButton
                icon={{ name: 'angle-double-up', size: 15, color: accent }}
                onPress={() => useUiStore.getState().setVideosGridCols(Math.min(12, videosGridCols + 1))}
                disabled={videosGridCols >= 12}
                className="px-2 py-1.5"
              />
              <StandardButton
                icon={{ name: 'angle-double-down', size: 15, color: accent }}
                onPress={() => useUiStore.getState().setVideosGridCols(Math.max(2, videosGridCols - 1))}
                disabled={videosGridCols <= 2}
                className="px-2 py-1.5"
              />
            </>
          )}
          {isViewToggleVisible && (
            <StandardButton
              icon={{ name: videosView === 'grid' ? 'list' : 'th-large', size: 18, color: accent }}
              onPress={() => useUiStore.getState().setVideosView(videosView === 'list' ? 'grid' : 'list')}
              className="px-3 py-1.5"
            />
          )}
          <StandardButton
            icon={{ name: 'filter', size: 16, color: hasTagFilter ? accent : colors.textDim }}
            onPress={() => setTagFilterOpen((v) => !v)}
            className="px-2 py-1.5"
          />
          {hasSelectMode && (
            <StandardButton text="Select" onPress={() => sel.setSelecting(true)} className="px-3" textClassName="text-[16px] text-accent" />
          )}
        </View>
      ),
    });
  }, [navigation, sel.selecting, videosView, videosGridCols, isViewToggleVisible, hasSelectMode, hasTagFilter, tagFilterOpen, colors.textDim]);

  const bulkEdit = useMutation({
    mutationFn: async (fields: BulkEditFields) => {
      const ids = Array.from(sel.selected);
      const calls: Promise<unknown>[] = [];
      const hasVideoFields =
        fields.video_type !== undefined || fields.rating !== undefined ||
        fields.series !== undefined || fields.season !== undefined;
      if (hasVideoFields)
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
      queryClient.invalidateQueries({ queryKey: ['video-movies'] });
      queryClient.invalidateQueries({ queryKey: ['video-other'] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['all-tags'] });
      setBulkEditVisible(false);
      sel.cancel();
    },
  });

  const noneSelected = sel.selected.size === 0;
  const countLabel = `${sel.selected.size} ${sel.selected.size === 1 ? 'item' : 'items'} selected`;

  const TABS: { key: Tab; label: string }[] = [
    { key: 'movies', label: 'Movies' },
    { key: 'tv',     label: 'TV Shows' },
    { key: 'other',  label: 'Other' },
  ];

  const renderMovies = () => {
    if (moviesQuery.isLoading) return <ActivityIndicator className="flex-1 mt-12" />;
    const data = moviesQuery.data ?? [];
    if (videosView === 'grid') {
      return (
        <FlatList
          key={`grid-${videosGridCols}`}
          data={data}
          keyExtractor={(item) => String(item.id)}
          numColumns={videosGridCols}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ padding: GRID_PADDING, gap: GRID_GAP }}
          renderItem={({ item }) => (
            <MovieGridCell
              item={item}
              cellWidth={cellWidth}
              selecting={sel.selecting}
              isSelected={sel.selected.has(item.id)}
              onSelect={() => sel.toggle(item.id, data)}
            />
          )}
          ListEmptyComponent={<Text className="text-center mt-12 text-base text-text-secondary">No movies found.</Text>}
        />
      );
    }
    return (
      <FlatList
        key="list"
        data={data}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <MovieRow
            item={item}
            selecting={sel.selecting}
            isSelected={sel.selected.has(item.id)}
            onSelect={() => sel.toggle(item.id, data)}
          />
        )}
        ListEmptyComponent={<Text className="text-center mt-12 text-base text-text-secondary">No movies found.</Text>}
      />
    );
  };

  const renderShows = () => {
    if (showsQuery.isLoading) return <ActivityIndicator className="flex-1 mt-12" />;
    const data = showsQuery.data ?? [];
    if (videosView === 'grid') {
      return (
        <FlatList
          key={`grid-${videosGridCols}`}
          data={data}
          keyExtractor={(item) => item.series}
          numColumns={videosGridCols}
          columnWrapperStyle={{ gap: GRID_GAP }}
          contentContainerStyle={{ padding: GRID_PADDING, gap: GRID_GAP }}
          renderItem={({ item }) => <ShowGridCell item={item} cellWidth={cellWidth} />}
          ListEmptyComponent={<Text className="text-center mt-12 text-base text-text-secondary">No TV shows found.</Text>}
        />
      );
    }
    return (
      <FlatList
        key="list"
        data={data}
        keyExtractor={(item) => item.series}
        renderItem={({ item }) => <ShowRow item={item} />}
        ListEmptyComponent={<Text className="text-center mt-12 text-base text-text-secondary">No TV shows found.</Text>}
      />
    );
  };

  const renderOther = () => {
    if (otherQuery.isLoading) return <ActivityIndicator className="flex-1 mt-12" />;
    const data = otherQuery.data ?? [];
    return (
      <FlatList
        data={data}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <OtherRow
            item={item}
            selecting={sel.selecting}
            isSelected={sel.selected.has(item.id)}
            onSelect={() => sel.toggle(item.id, data)}
          />
        )}
        ListEmptyComponent={<Text className="text-center mt-12 text-base text-text-secondary">No other videos found.</Text>}
      />
    );
  };

  return (
    <Drawer
      open={tagFilterOpen}
      onOpen={() => setTagFilterOpen(true)}
      onClose={() => setTagFilterOpen(false)}
      drawerPosition="left"
      drawerType="slide"
      drawerStyle={{ width: 280 }}
      renderDrawerContent={() => (
        <TagFilterPanel filter={tagFilter} onChange={setTagFilter} />
      )}
    >
    <View className="flex-1 bg-background">
      <View className="flex-row m-4 rounded-[10px] border-hairline overflow-hidden border-border">
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            className={`flex-1 items-center py-[9px]${tab === t.key ? ' bg-accent' : ''}`}
            onPress={() => switchTab(t.key)}
          >
            <Text className={`text-sm font-semibold${tab === t.key ? ' text-white' : ' text-text-secondary'}`}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'movies' && renderMovies()}
      {tab === 'tv'     && renderShows()}
      {tab === 'other'  && renderOther()}

      {sel.selecting && hasSelectMode && (
        <View className="p-4 pb-8 border-t border-hairline border-border gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-secondary">{countLabel}</Text>
            <View className="flex-row items-center gap-1.5">
              <Pressable onPress={() => sel.setSelected(new Set(currentItems.map((i) => i.id)))} hitSlop={8}>
                <Text className="text-accent text-sm">All</Text>
              </Pressable>
              <Text className="text-sm text-text-dim">·</Text>
              <Pressable onPress={() => sel.setSelected(new Set())} hitSlop={8}>
                <Text className="text-accent text-sm">None</Text>
              </Pressable>
            </View>
          </View>
          <Pressable
            className={`flex-row items-center justify-center gap-2 bg-accent py-3 rounded-[10px]${noneSelected ? ' opacity-40' : ''}`}
            onPress={() => { if (!noneSelected) setBulkEditVisible(true); }}
            disabled={noneSelected}
          >
            <FontAwesome name="pencil" size={15} color="#fff" />
            <Text className="text-white text-base font-semibold">Edit Metadata</Text>
          </Pressable>
        </View>
      )}

      <BulkEditSheet
        visible={bulkEditVisible}
        items={selectedItems}
        onClose={() => setBulkEditVisible(false)}
        onSave={(fields) => bulkEdit.mutate(fields)}
        isPending={bulkEdit.isPending}
        isError={bulkEdit.isError}
      />
    </View>
    </Drawer>
  );
}
