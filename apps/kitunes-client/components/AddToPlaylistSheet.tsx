import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { playlists } from '../lib/api';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { accent } from '@/lib/tokens';

type Props = {
  mediaIds: number[];
  visible: boolean;
  onClose: () => void;
};

export function AddToPlaylistSheet({ mediaIds, visible, onClose }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['playlists'],
    queryFn: () => playlists.list(),
    enabled: visible,
  });

  const addItems = useMutation({
    mutationFn: (playlistId: number) => playlists.addItems(playlistId, mediaIds),
    onSuccess: (_, playlistId) => {
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      onClose();
    },
  });

  const createAndAdd = useMutation({
    mutationFn: async () => {
      const playlist = await playlists.create({ name: newName.trim() });
      await playlists.addItems(playlist.id, mediaIds);
      return playlist.id;
    },
    onSuccess: (playlistId) => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      setCreating(false);
      setNewName('');
      onClose();
    },
  });

  const handleClose = () => {
    setCreating(false);
    setNewName('');
    onClose();
  };

  return (
    <BottomSheet visible={visible} onClose={handleClose} title={creating ? 'New Playlist' : 'Add to Playlist'} maxHeight="60%">
      {creating ? (
        <View className="gap-3 pt-1">
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
            value={newName}
            onChangeText={setNewName}
            placeholder="Playlist name"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {createAndAdd.isError && (
            <Text className="text-sm text-danger">Could not create playlist.</Text>
          )}
          <View className="flex-row gap-2.5">
            <Pressable
              className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
              onPress={() => { setCreating(false); setNewName(''); }}
            >
              <Text className="text-base text-text">Back</Text>
            </Pressable>
            <Pressable
              className={`flex-[2] py-3 rounded-[10px] bg-accent items-center${(!newName.trim() || createAndAdd.isPending) ? ' opacity-40' : ''}`}
              onPress={() => createAndAdd.mutate()}
              disabled={!newName.trim() || createAndAdd.isPending}
            >
              {createAndAdd.isPending
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text className="text-white text-base font-semibold">Create &amp; Add</Text>}
            </Pressable>
          </View>
        </View>
      ) : (
        isLoading ? (
          <ActivityIndicator className="py-8" />
        ) : (
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Pressable
              className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
              onPress={() => setCreating(true)}
              disabled={addItems.isPending}
            >
              <FontAwesome name="plus" size={16} color={accent} style={{ width: 18, textAlign: 'center' }} />
              <Text className="flex-1 text-base text-accent">New Playlist…</Text>
            </Pressable>

            {data?.map((playlist) => (
              <Pressable
                key={playlist.id}
                className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
                onPress={() => addItems.mutate(playlist.id)}
                disabled={addItems.isPending}
              >
                <FontAwesome name="list" size={16} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
                <Text className="flex-1 text-base text-text">{playlist.name}</Text>
                <Text className="text-xs text-text-dim">
                  {playlist.item_count} {playlist.item_count === 1 ? 'item' : 'items'}
                </Text>
              </Pressable>
            ))}

            {data?.length === 0 && (
              <Text className="text-center py-4 text-sm text-text-secondary">No playlists yet.</Text>
            )}
          </ScrollView>
        )
      )}

      {addItems.isPending && (
        <View className="absolute inset-0 bg-black/40 items-center justify-center rounded-t-2xl">
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </BottomSheet>
  );
}
