import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { TvBulkTmdbSheet } from '@/components/TvBulkTmdbSheet';
import { videos, library } from '@/lib/api';
import type { VideoSeasonSummary } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { useUiStore } from '@/store/uiStore';
import { startPlayback } from '@/lib/playbackUtils';
import { usePlaybackStore } from '@/store/playbackStore';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

const GRID_PADDING = 12;
const GRID_GAP = 8;
const POSTER_RATIO = 3 / 2;

function SeasonPoster({ item, showId, width, height, borderRadius }: {
  item: VideoSeasonSummary; showId: number; width: number; height: number; borderRadius: number;
}) {
  if (item.season != null && item.has_season_art) {
    return (
      <Image
        source={{ uri: videos.seasonArtworkUrl(showId, item.season) }}
        style={{ width, height, borderRadius }}
      />
    );
  }
  return <CoverArt id={item.representative_id} size={height} width={width} style={{ borderRadius }} />;
}

function SeasonRow({ item, showId }: { item: VideoSeasonSummary; showId: number }) {
  const colors = useColors();
  const posterWidth = 40;
  const posterHeight = Math.round(posterWidth * POSTER_RATIO);
  const label = item.season_name || (item.season != null ? `Season ${item.season}` : 'Unknown Season');
  const epLabel = item.episode_count === 1 ? '1 Episode' : `${item.episode_count} Episodes`;
  return (
    <Pressable
      className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
      onPress={() => router.push(`/videos/show/${showId}/season/${item.season ?? 'null'}` as any)}
    >
      <SeasonPoster item={item} showId={showId} width={posterWidth} height={posterHeight} borderRadius={3} />
      <View className="flex-1">
        <Text className="text-base font-medium text-text">{label}</Text>
        <Text className="text-sm mt-[1px] text-text-secondary">{epLabel}</Text>
      </View>
      <FontAwesome name="chevron-right" size={12} color={colors.textDim} />
    </Pressable>
  );
}

function SeasonGridCell({ item, showId, cellWidth }: { item: VideoSeasonSummary; showId: number; cellWidth: number }) {
  const cellHeight = Math.round(cellWidth * POSTER_RATIO);
  const label = item.season_name || (item.season != null ? `Season ${item.season}` : 'Unknown Season');
  return (
    <Pressable
      className="gap-1"
      style={{ width: cellWidth }}
      onPress={() => router.push(`/videos/show/${showId}/season/${item.season ?? 'null'}` as any)}
    >
      <SeasonPoster item={item} showId={showId} width={cellWidth} height={cellHeight} borderRadius={5} />
      <Text className="text-sm font-medium text-text mt-0.5" numberOfLines={1} style={{ lineHeight: 18 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function TvShowDetailScreen() {
  const { id, series: seriesParam } = useLocalSearchParams<{ id: string; series?: string }>();
  const showId = Number(id);
  const seriesName = seriesParam ? decodeURIComponent(seriesParam) : '';
  const { width } = useWindowDimensions();
  const navigation = useNavigation();
  const colors = useColors();
  const videosView = useUiStore((s) => s.videosView);
  const videosGridCols = useUiStore((s) => s.videosGridCols);
  const setQueue = usePlaybackStore((s) => s.setQueue);
  const [bulkTmdbOpen, setBulkTmdbOpen] = useState(false);

  const cellWidth = Math.floor((width - GRID_PADDING * 2 - GRID_GAP * (videosGridCols - 1)) / videosGridCols);

  useLayoutEffect(() => {
    navigation.setOptions({ title: seriesName || 'TV Show' });
  }, [seriesName, navigation]);

  const seasonsQuery = useQuery({
    queryKey: ['video-seasons', showId],
    queryFn: () => videos.seasons(showId),
    enabled: !!showId,
  });

  const seasons = seasonsQuery.data ?? [];
  const totalEpisodes = seasons.reduce((sum, s) => sum + s.episode_count, 0);
  const seasonLabel = seasons.length === 1 ? '1 Season' : `${seasons.length} Seasons`;
  const epLabel = totalEpisodes === 1 ? '1 Episode' : `${totalEpisodes} Episodes`;

  const playAll = useMutation({
    mutationFn: () => videos.allEpisodes(showId),
    onSuccess: (items) => {
      if (items.length === 0) return;
      startPlayback(() => {
        setQueue(items);
        useUiStore.getState().openNowPlaying();
        library.markPlayed(items[0].id).catch(() => {});
      }, items[0].id);
    },
  });

  const repId = seasons[0]?.representative_id;

  return (
    <View className="flex-1 bg-background">
      {seasonsQuery.isLoading ? (
        <ActivityIndicator className="flex-1 mt-12" />
      ) : (
        <FlatList
          key={videosView === 'grid' ? `grid-${videosGridCols}` : 'list'}
          data={seasons}
          keyExtractor={(item) => String(item.season ?? 'null')}
          numColumns={videosView === 'grid' ? videosGridCols : 1}
          columnWrapperStyle={videosView === 'grid' ? { gap: GRID_GAP } : undefined}
          contentContainerStyle={videosView === 'grid' ? { padding: GRID_PADDING, gap: GRID_GAP } : undefined}
          renderItem={({ item }) =>
            videosView === 'grid'
              ? <SeasonGridCell item={item} showId={showId} cellWidth={cellWidth} />
              : <SeasonRow item={item} showId={showId} />
          }
          ListHeaderComponent={
            <View className="items-center p-6 gap-1.5">
              {repId != null && (
                <CoverArt
                  id={repId}
                  size={Math.round(120 * POSTER_RATIO)}
                  width={120}
                  style={{ borderRadius: 6, marginBottom: 8 }}
                />
              )}
              <Text className="text-[20px] font-bold text-center text-text" numberOfLines={2}>
                {seriesName}
              </Text>
              <Text className="text-sm text-center text-text-dim">
                {seasonLabel} · {epLabel}
              </Text>
              {seasons.length > 0 && (
                <View className="flex-row gap-2 mt-2">
                  <Pressable
                    className={`flex-row items-center gap-2 px-6 py-2.5 rounded-[20px] bg-accent${playAll.isPending ? ' opacity-50' : ''}`}
                    onPress={() => playAll.mutate()}
                    disabled={playAll.isPending}
                  >
                    {playAll.isPending
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <FontAwesome name="play" size={13} color="#fff" />}
                    <Text className="text-white text-[14px] font-semibold">Play All</Text>
                  </Pressable>
                  <Pressable
                    className="flex-row items-center gap-2 px-5 py-2.5 rounded-[20px] bg-background-elevated"
                    onPress={() => setBulkTmdbOpen(true)}
                  >
                    <FontAwesome name="database" size={12} color={colors.iconSecondary} />
                    <Text className="text-[14px] font-semibold text-text">TMDB</Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <Text className="text-center mt-12 text-base text-text-secondary">No seasons found.</Text>
          }
        />
      )}

      <TvBulkTmdbSheet
        visible={bulkTmdbOpen}
        onClose={() => setBulkTmdbOpen(false)}
        showId={showId}
        seriesName={seriesName}
      />
    </View>
  );
}
