import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { music } from '@/lib/api';
import type { AlbumSummary } from '@/lib/types';
import { startPlayback } from '@/lib/playbackUtils';
import { useColors } from '@/lib/useColors';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  View,
} from 'react-native';

export default function ArtistDetailScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const artistName = decodeURIComponent(name ?? '');
  const colors = useColors();
  const navigation = useNavigation();
  const setQueue = usePlaybackStore((s) => s.setQueue);

  useLayoutEffect(() => {
    navigation.setOptions({ title: artistName });
  }, [artistName, navigation]);

  const albumsQuery = useQuery({
    queryKey: ['music-albums', artistName],
    queryFn: () => music.albums(artistName),
    enabled: !!artistName,
  });

  const playAllMutation = useMutation({
    mutationFn: () => music.artistItems(artistName),
    onSuccess: (items) => {
      if (items.length === 0) return;
      startPlayback(() => {
        setQueue(items);
        useUiStore.getState().openNowPlaying();
      }, items[0].id);
    },
  });

  const albums = albumsQuery.data ?? [];

  const renderAlbum = ({ item }: { item: AlbumSummary }) => {
    const trackLabel = item.track_count === 1 ? '1 track' : `${item.track_count} tracks`;
    return (
      <Pressable
        className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
        onPress={() => {
          const params = new URLSearchParams({ artist: item.artist ?? '' });
          if (item.parent_dir) params.set('folder', item.parent_dir);
          router.push(`/music/album/${encodeURIComponent(item.album)}?${params}` as any);
        }}
      >
        <CoverArt id={item.representative_id} size={52} style={{ borderRadius: 4 }} />
        <View className="flex-1">
          <Text className="text-base font-medium text-text" numberOfLines={1}>{item.album}</Text>
          <Text className="text-sm mt-px text-text-secondary" numberOfLines={1}>{trackLabel}</Text>
        </View>
        <FontAwesome name="chevron-right" size={12} color={colors.textDim} />
      </Pressable>
    );
  };

  if (albumsQuery.isLoading) {
    return <ActivityIndicator className="flex-1" />;
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={albums}
        keyExtractor={(item) => item.album}
        renderItem={renderAlbum}
        ListHeaderComponent={
          albums.length > 0 ? (
            <Pressable
              className={`flex-row items-center justify-center gap-2 m-4 py-3 rounded-[10px] bg-accent${playAllMutation.isPending ? ' opacity-50' : ''}`}
              onPress={() => playAllMutation.mutate()}
              disabled={playAllMutation.isPending}
            >
              {playAllMutation.isPending
                ? <ActivityIndicator size="small" color="#fff" />
                : <>
                    <FontAwesome name="play" size={13} color="#fff" />
                    <Text className="text-white text-base font-semibold">Play All</Text>
                  </>
              }
            </Pressable>
          ) : null
        }
        ListEmptyComponent={
          <Text className="text-center mt-12 text-base text-text-secondary">No albums found.</Text>
        }
      />
    </View>
  );
}
