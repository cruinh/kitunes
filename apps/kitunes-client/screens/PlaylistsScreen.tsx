import { PlaylistListItem } from '@/components/PlaylistListItem';
import { useServerGuard } from '@/hooks/useServerGuard';
import { playlists } from '@/lib/api';
import { useColors } from '@/lib/useColors';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { startPlayback } from '@/lib/playbackUtils';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { PlaylistSummary } from '@/lib/types';

type TypeFilter = 'all' | 'audio' | 'video';

export default function PlaylistsScreen() {
  const colors = useColors();
  const { configured } = useServerGuard();
  const queryClient = useQueryClient();
  const setQueue = usePlaybackStore((s) => s.setQueue);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['playlists'],
    queryFn: () => playlists.list(),
    enabled: configured,
  });

  const remove = useMutation({
    mutationFn: (id: number) => playlists.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['playlists'] }),
  });

  const playPlaylist = async (id: number) => {
    const detail = await playlists.get(id);
    if (detail.items.length > 0) {
      startPlayback(() => {
        setQueue(detail.items);
        useUiStore.getState().openNowPlaying();
      });
    }
  };

  const filtered = useMemo(() => {
    if (!data) return [];
    let result = data;
    if (typeFilter === 'audio') {
      result = result.filter((p) => p.content_type === 'audio');
    } else if (typeFilter === 'video') {
      result = result.filter((p) => p.content_type === 'video');
    }
    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((p) => p.name.toLowerCase().includes(q));
    }
    return result;
  }, [data, typeFilter, search]);

  if (!configured) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">No server configured.</Text>
        <Text className="text-base text-accent" onPress={() => router.push('/settings')}>
          Go to Settings
        </Text>
      </View>
    );
  }

  if (isLoading) return <ActivityIndicator className="flex-1" />;

  if (isError) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">Could not connect to server.</Text>
        <Text className="text-base text-accent" onPress={() => router.push('/settings')}>
          Check Settings
        </Text>
      </View>
    );
  }

  const hasAudio = data?.some((p) => p.content_type === 'audio');
  const hasVideo = data?.some((p) => p.content_type === 'video');
  const showFilters = hasAudio && hasVideo;

  return (
    <View className="flex-1">
      <View className="px-3 pt-2.5 pb-1.5 gap-2 border-b border-hairline border-border">
        <View className="flex-row items-center rounded-lg px-2.5 py-[7px] gap-2 bg-background-secondary">
          <FontAwesome name="search" size={14} color={colors.iconSecondary} style={{ width: 14, textAlign: 'center' }} />
          <TextInput
            className="flex-1 text-[14px] p-0 text-text"
            value={search}
            onChangeText={setSearch}
            placeholder="Search playlists…"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        </View>
        {showFilters && (
          <View className="flex-row gap-1.5">
            {(['all', 'audio', 'video'] as TypeFilter[]).map((f) => (
              <Pressable
                key={f}
                onPress={() => setTypeFilter(f)}
                className={`px-3.5 py-[5px] rounded-xl${typeFilter === f ? ' bg-accent' : ' bg-pill-background'}`}
              >
                <Text className={`text-sm${typeFilter === f ? ' text-white font-semibold' : ' text-text-secondary'}`}>
                  {f === 'all' ? 'All' : f === 'audio' ? 'Audio' : 'Video'}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <PlaylistListItem
            playlist={item}
            onPress={() => router.push(`/playlists/${item.id}`)}
            onPlay={() => playPlaylist(item.id)}
          />
        )}
        ListEmptyComponent={
          <View className="flex-1 items-center justify-center gap-3 mt-12">
            <Text className="text-base text-text-secondary">
              {data?.length === 0 ? 'No playlists yet.' : 'No playlists match.'}
            </Text>
          </View>
        }
      />
      <Pressable
        className="absolute bottom-6 right-6 w-13 h-13 rounded-full bg-accent items-center justify-center"
        onPress={() => router.push('/playlists/new')}
      >
        <FontAwesome name="plus" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}
