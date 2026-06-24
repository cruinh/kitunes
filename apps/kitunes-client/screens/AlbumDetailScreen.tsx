import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { music, library } from '@/lib/api';
import type { MediaItem } from '@/lib/types';
import { displayTitle } from '@/lib/displayTitle';
import { startPlayback } from '@/lib/playbackUtils';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { useColors } from '@/lib/useColors';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useLayoutEffect, useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SectionList,
  Text,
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

type Section = { disc: number | null; data: MediaItem[] };

export default function AlbumDetailScreen(): React.JSX.Element {
  const { name, artist, folder } = useLocalSearchParams<{ name: string; artist?: string; folder?: string }>();
  const albumName = decodeURIComponent(name ?? '');
  const artistName = decodeURIComponent(artist ?? '');
  const folderParam = folder ? decodeURIComponent(folder) : undefined;
  const navigation = useNavigation();
  const router = useRouter();
  const colors = useColors();
  const setQueue = usePlaybackStore((s) => s.setQueue);

  useLayoutEffect(() => {
    navigation.setOptions({ title: albumName });
  }, [albumName, navigation]);

  const itemsQuery = useQuery({
    queryKey: ['music-album-items', albumName, artistName, folderParam ?? null],
    queryFn: () => music.albumItems(albumName, artistName, folderParam),
    enabled: !!albumName,
  });

  const items = itemsQuery.data ?? [];

  const sections = useMemo<Section[]>(() => {
    const discNums = new Set(items.map((i) => i.audio_metadata?.disc_number ?? null));
    if (discNums.size <= 1) {
      return [{ disc: null, data: items }];
    }
    const map = new Map<number | null, MediaItem[]>();
    for (const item of items) {
      const disc = item.audio_metadata?.disc_number ?? null;
      if (!map.has(disc)) map.set(disc, []);
      map.get(disc)!.push(item);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => (a ?? 0) - (b ?? 0))
      .map(([disc, data]) => ({ disc, data }));
  }, [items]);

  const multiDisc = sections.length > 1;

  const playFrom = (index: number) => {
    startPlayback(() => {
      setQueue(items.slice(index).concat(items.slice(0, index)));
      useUiStore.getState().openNowPlaying();
      library.markPlayed(items[index].id).catch(() => {});
    }, items[index].id);
  };

  const renderTrack = ({ item, index }: { item: MediaItem; index: number }) => {
    const globalIndex = items.indexOf(item);
    const trackNum = item.audio_metadata?.track_number;
    return (
      <Pressable
        className="flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border"
        onPress={() => playFrom(globalIndex >= 0 ? globalIndex : index)}
      >
        <Text className="w-6 text-sm text-right shrink-0 text-text-dim">
          {trackNum != null ? trackNum : '·'}
        </Text>
        <Text className="flex-1 text-base text-text" numberOfLines={1}>
          {displayTitle(item)}
        </Text>
        <Text className="text-sm shrink-0 text-text-dim">
          {formatDuration(item.duration)}
        </Text>
        <Pressable hitSlop={10} onPress={() => router.push(`/library/item/${item.id}`)}>
          <FontAwesome name="external-link" size={13} color={colors.iconSecondary} />
        </Pressable>
      </Pressable>
    );
  };

  const renderSectionHeader = ({ section }: { section: Section }) => {
    if (!multiDisc) return null;
    return (
      <View className="px-4 py-2 border-b border-hairline border-border bg-background">
        <Text className="text-xs font-semibold uppercase text-text-secondary" style={{ letterSpacing: 0.5 }}>
          Disc {section.disc ?? 1}
        </Text>
      </View>
    );
  };

  if (itemsQuery.isLoading) {
    return <ActivityIndicator className="flex-1" />;
  }

  const coverRepId = items[0]?.id;
  const trackLabel = items.length === 1 ? '1 track' : `${items.length} tracks`;

  return (
    <View className="flex-1 bg-background">
      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTrack}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={multiDisc}
        ListHeaderComponent={
          <View className="items-center p-6 gap-1.5">
            {coverRepId != null && (
              <CoverArt id={coverRepId} size={120} style={{ borderRadius: 6, marginBottom: 8 }} />
            )}
            <Text className="text-[20px] font-bold text-center text-text" numberOfLines={2}>
              {albumName}
            </Text>
            {artistName ? (
              <Text className="text-base text-center text-text-secondary" numberOfLines={1}>
                {artistName}
              </Text>
            ) : null}
            <Text className="text-sm text-center text-text-dim">
              {trackLabel}{items.length > 0 ? ` · ${totalDuration(items)}` : ''}
            </Text>
            {items.length > 0 && (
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
          <Text className="text-center mt-12 text-base text-text-secondary">No tracks found.</Text>
        }
      />
    </View>
  );
}
