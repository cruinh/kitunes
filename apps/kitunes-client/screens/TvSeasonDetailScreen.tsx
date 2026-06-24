import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { BottomSheet } from '@/components/BottomSheet';
import { BulkEditSheet, type BulkEditFields, type AutoFillItem } from '@/components/BulkEditSheet';
import { TmdbSeasonImagePickerSheet } from '@/components/TmdbSeasonImagePickerSheet';
import { videos, library } from '@/lib/api';
import type { MediaItem, VideoType } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { displayTitle } from '@/lib/displayTitle';
import { accent } from '@/lib/tokens';
import { useUiStore } from '@/store/uiStore';
import StandardButton from '@/components/StandardButton';
import { useSelection } from '@/hooks/useSelection';
import { startPlayback } from '@/lib/playbackUtils';
import { usePlaybackStore } from '@/store/playbackStore';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

function formatDuration(seconds: number | null): string {
  if (seconds == null) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function totalDuration(items: MediaItem[]): string {
  const total = items.reduce((sum, i) => sum + (i.duration ?? 0), 0);
  const m = Math.floor(total / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function SelectCircle({ selected }: { selected: boolean }) {
  return (
    <View className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center${selected ? ' bg-accent border-accent' : ' border-border'}`}>
      {selected && <FontAwesome name="check" size={11} color="#fff" />}
    </View>
  );
}

export default function TvSeasonDetailScreen() {
  const { id, number, series: seriesParam } = useLocalSearchParams<{ id: string; number: string; series?: string }>();
  const showId = Number(id);
  const seasonNum = number === 'null' ? null : Number(number);
  const seriesName = seriesParam ? decodeURIComponent(seriesParam) : '';
  const navigation = useNavigation();
  const nav = useRouter();
  const colors = useColors();
  const queryClient = useQueryClient();
  const setQueue = usePlaybackStore((s) => s.setQueue);
  const sel = useSelection();
  const [bulkEditVisible, setBulkEditVisible] = useState(false);
  const [editSheetVisible, setEditSheetVisible] = useState(false);
  const [tmdbPickerVisible, setTmdbPickerVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [artworkVersion, setArtworkVersion] = useState(0);
  const [artworkState, setArtworkState] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');

  const seasonsQuery = useQuery({
    queryKey: ['video-seasons', showId],
    queryFn: () => videos.seasons(showId),
    enabled: !!showId && seasonNum != null,
  });

  const episodesQuery = useQuery({
    queryKey: ['video-episodes', showId, number],
    queryFn: () => videos.episodes(showId, seasonNum),
    enabled: !!showId,
  });

  const seasonMeta = seasonsQuery.data?.find(s => s.season === seasonNum) ?? null;
  const items = episodesQuery.data ?? [];
  const seasonLabel = seasonMeta?.season_name || (seasonNum != null ? `Season ${seasonNum}` : 'Unknown Season');
  const tmdbSeriesId = items.find((i) => i.video_metadata?.tmdb_id != null)?.video_metadata?.tmdb_id ?? null;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: seasonLabel,
      headerRight: () => sel.selecting ? (
        <StandardButton text="Cancel" onPress={sel.cancel} className="px-3" textClassName="text-[16px] text-accent" />
      ) : (
        <View className="flex-row items-center gap-4 pr-1">
          {seasonNum != null && (
            <StandardButton
              icon={{ name: 'pencil', size: 16, color: accent }}
              onPress={() => {
                setEditName(seasonMeta?.season_name ?? '');
                setArtworkState('idle');
                setEditSheetVisible(true);
              }}
            />
          )}
          <StandardButton text="Select" onPress={() => sel.setSelecting(true)} className="px-3" textClassName="text-[16px] text-accent" />
        </View>
      ),
    });
  }, [seasonLabel, seasonMeta, navigation, sel.selecting, seasonNum]);

  const epLabel = items.length === 1 ? '1 Episode' : `${items.length} Episodes`;
  const selectedItems = items.filter((i) => sel.selected.has(i.id));

  const playFrom = (index: number) => {
    startPlayback(() => {
      setQueue(items.slice(index).concat(items.slice(0, index)));
      useUiStore.getState().openNowPlaying();
      library.markPlayed(items[index].id).catch(() => {});
    }, items[index].id);
  };

  const saveSeasonInfo = useMutation({
    mutationFn: () => videos.patchSeasonMeta(showId, seasonNum!, { name: editName.trim() || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['video-seasons', showId] });
      setEditSheetVisible(false);
    },
  });

  const handleUploadArtwork = () => {
    if (Platform.OS !== 'web' || seasonNum == null) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/gif';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setArtworkState('uploading');
      try {
        await videos.putSeasonArtwork(showId, seasonNum, file);
        setArtworkVersion(v => v + 1);
        queryClient.invalidateQueries({ queryKey: ['video-seasons', showId] });
        setArtworkState('done');
      } catch {
        setArtworkState('error');
      }
    };
    input.click();
  };

  const deleteArtwork = useMutation({
    mutationFn: () => videos.deleteSeasonArtwork(showId, seasonNum!),
    onSuccess: () => {
      setArtworkVersion(v => v + 1);
      queryClient.invalidateQueries({ queryKey: ['video-seasons', showId] });
    },
  });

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
      queryClient.invalidateQueries({ queryKey: ['video-episodes', showId, number] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['all-tags'] });
      setBulkEditVisible(false);
      sel.cancel();
    },
  });

  const autoFill = useMutation({
    mutationFn: (autoItems: AutoFillItem[]) =>
      Promise.all(autoItems.map(({ id, season, episode }) =>
        library.updateVideoMetadata(id, { season, episode }),
      )),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['video-episodes', showId, number] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      setBulkEditVisible(false);
      sel.cancel();
    },
  });

  const renderEpisode = ({ item, index }: { item: MediaItem; index: number }) => {
    const epNum = item.video_metadata?.episode;
    return (
      <Pressable
        className="flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border"
        onPress={sel.selecting ? () => sel.toggle(item.id, items) : () => playFrom(index)}
      >
        {sel.selecting
          ? <SelectCircle selected={sel.selected.has(item.id)} />
          : (
            <Text className="w-6 text-sm text-right shrink-0 text-text-dim">
              {epNum != null ? epNum : '·'}
            </Text>
          )}
        <Text className="flex-1 text-base text-text" numberOfLines={1}>
          {displayTitle(item)}
        </Text>
        <Text className="text-sm shrink-0 text-text-dim">
          {formatDuration(item.duration)}
        </Text>
        {!sel.selecting && (
          <Pressable hitSlop={10} onPress={() => nav.push(`/library/item/${item.id}`)}>
            <FontAwesome name="external-link" size={13} color={colors.iconSecondary} />
          </Pressable>
        )}
      </Pressable>
    );
  };

  if (episodesQuery.isLoading) {
    return <ActivityIndicator className="flex-1 mt-12" />;
  }

  const noneSelected = sel.selected.size === 0;
  const countLabel = `${sel.selected.size} ${sel.selected.size === 1 ? 'episode' : 'episodes'} selected`;

  const hasArt = artworkVersion > 0 || seasonMeta?.has_season_art;
  const seasonArtUri = seasonNum != null && hasArt
    ? videos.seasonArtworkUrl(showId, seasonNum, artworkVersion || undefined)
    : null;

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderEpisode}
        ListHeaderComponent={
          <View className="items-center p-6 gap-1.5">
            {seasonArtUri != null ? (
              <Image
                source={{ uri: seasonArtUri }}
                style={{ width: 120, height: Math.round(120 * 3 / 2), borderRadius: 6, marginBottom: 8 }}
              />
            ) : items[0]?.id != null ? (
              <CoverArt
                id={items[0].id}
                size={Math.round(120 * 3 / 2)}
                width={120}
                style={{ borderRadius: 6, marginBottom: 8 }}
              />
            ) : null}
            {seriesName ? (
              <Text className="text-base text-center text-text-secondary" numberOfLines={1}>
                {seriesName}
              </Text>
            ) : null}
            <Text className="text-[20px] font-bold text-center text-text">
              {seasonLabel}
            </Text>
            <Text className="text-sm text-center text-text-dim">
              {epLabel}{items.length > 0 ? ` · ${totalDuration(items)}` : ''}
            </Text>
            {items.length > 0 && !sel.selecting && (
              <Pressable
                className="flex-row items-center gap-2 mt-2 px-6 py-2.5 rounded-[20px] bg-accent"
                onPress={() => playFrom(0)}
              >
                <FontAwesome name="play" size={13} color="#fff" />
                <Text className="text-white text-[14px] font-semibold">Play All</Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text className="text-center mt-12 text-base text-text-secondary">No episodes found.</Text>
        }
      />

      {sel.selecting && (
        <View className="p-4 pb-8 border-t border-hairline border-border gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-secondary">{countLabel}</Text>
            <View className="flex-row items-center gap-1.5">
              <StandardButton text="All" onPress={() => sel.setSelected(new Set(items.map((i) => i.id)))} textClassName="text-accent text-sm" />
              <Text className="text-sm text-text-dim">·</Text>
              <StandardButton text="None" onPress={() => sel.setSelected(new Set())} textClassName="text-accent text-sm" />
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
        onAutoFill={(parsed) => autoFill.mutate(parsed)}
        isAutoFillPending={autoFill.isPending}
      />

      {seasonNum != null && tmdbSeriesId != null && (
        <TmdbSeasonImagePickerSheet
          visible={tmdbPickerVisible}
          showId={showId}
          seasonNum={seasonNum}
          tmdbSeriesId={tmdbSeriesId}
          onClose={() => setTmdbPickerVisible(false)}
          onApplied={() => {
            setArtworkVersion(v => v + 1);
            queryClient.invalidateQueries({ queryKey: ['video-seasons', showId] });
          }}
        />
      )}

      <BottomSheet visible={editSheetVisible} onClose={() => setEditSheetVisible(false)} gap={12}>
        <Text className="text-xl font-semibold text-center text-text">Season Info</Text>

        <View className="gap-1">
          <Text className="text-xs font-semibold uppercase tracking-[0.5px] text-text-secondary px-1">Name</Text>
          <TextInput
            className="bg-background-elevated text-text rounded-xl px-3 py-2.5 text-base"
            value={editName}
            onChangeText={setEditName}
            placeholder={`Season ${seasonNum}`}
            placeholderTextColor={colors.textDim}
          />
        </View>

        {Platform.OS === 'web' && (
          <View className="border border-border rounded-xl px-4 py-3 gap-2">
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Cover Art</Text>
            <View className="flex-row gap-2">
              <Pressable
                className={`flex-1 bg-background-elevated py-2.5 rounded-lg items-center${artworkState === 'uploading' ? ' opacity-40' : ''}`}
                onPress={handleUploadArtwork}
                disabled={artworkState === 'uploading'}
              >
                {artworkState === 'uploading'
                  ? <ActivityIndicator size="small" color={colors.text} />
                  : <Text className="text-text text-sm font-medium">Set Image</Text>}
              </Pressable>
              <Pressable
                className={`flex-1 bg-background-elevated py-2.5 rounded-lg items-center${(seasonNum == null || tmdbSeriesId == null) ? ' opacity-40' : ''}`}
                onPress={() => { if (seasonNum != null && tmdbSeriesId != null) setTmdbPickerVisible(true); }}
                disabled={seasonNum == null || tmdbSeriesId == null}
              >
                <Text className="text-text text-sm font-medium">TMDB</Text>
              </Pressable>
              {seasonMeta?.has_season_art && (
                <Pressable
                  className={`flex-1 bg-background-elevated py-2.5 rounded-lg items-center${deleteArtwork.isPending ? ' opacity-40' : ''}`}
                  onPress={() => deleteArtwork.mutate()}
                  disabled={deleteArtwork.isPending}
                >
                  <Text className="text-danger text-sm font-medium">Remove</Text>
                </Pressable>
              )}
            </View>
            {artworkState === 'done' && (
              <Text className="text-xs text-center text-[#30d158]">Cover art updated.</Text>
            )}
            {artworkState === 'error' && (
              <Text className="text-xs text-center text-danger">Upload failed. Please try again.</Text>
            )}
          </View>
        )}

        <Pressable
          className={`bg-accent py-3.5 rounded-[10px] items-center${saveSeasonInfo.isPending ? ' opacity-40' : ''}`}
          onPress={() => saveSeasonInfo.mutate()}
          disabled={saveSeasonInfo.isPending}
        >
          {saveSeasonInfo.isPending
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text className="text-white text-base font-semibold">Save</Text>}
        </Pressable>
      </BottomSheet>
    </View>
  );
}
