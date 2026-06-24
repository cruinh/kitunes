import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { groups, library, playlists } from '@/lib/api';
import type { MediaItem } from '@/lib/types';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { accent, danger } from '@/lib/tokens';

type Props = {
  item: MediaItem | null;
  onClose: () => void;
};

export function MediaActionsSheet({ item, onClose }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const visible = item !== null;
  const [confirmDelete, setConfirmDelete] = useState(false);

  const groupsQuery = useQuery({
    queryKey: ['library-groups', 'list-root'],
    queryFn: () => groups.listRoot(),
    enabled: visible,
  });

  const playlistsQuery = useQuery({
    queryKey: ['playlists'],
    queryFn: () => playlists.list(),
    enabled: visible,
  });

  const moveToGroup = useMutation({
    mutationFn: (groupId: number | null) => library.moveToGroup(item!.id, groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['library-groups'] });
      onClose();
    },
  });

  const addToPlaylist = useMutation({
    mutationFn: (playlistId: number) => playlists.addItems(playlistId, [item!.id]),
    onSuccess: (_, playlistId) => {
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      onClose();
    },
  });

  const removeItem = useMutation({
    mutationFn: () => library.remove(item!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['library-groups'] });
      setConfirmDelete(false);
      onClose();
    },
  });

  const isPending = moveToGroup.isPending || addToPlaylist.isPending || removeItem.isPending;

  return (
    <BottomSheet visible={visible} onClose={onClose} title={item?.title ?? item?.path.split('/').pop()} maxHeight="70%">
      <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
        <Text className="text-xs font-semibold uppercase tracking-[0.5px] py-2 text-text-secondary">Group</Text>
        {groupsQuery.isLoading && <ActivityIndicator className="py-4" />}
        {groupsQuery.data && (
          <>
            <Pressable
              className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
              onPress={() => moveToGroup.mutate(null)}
              disabled={isPending}
            >
              <FontAwesome
                name="ban"
                size={16}
                color={item?.group_id == null ? accent : colors.iconSecondary}
                style={{ width: 18, textAlign: 'center' }}
              />
              <Text className={`flex-1 text-base${item?.group_id == null ? ' text-accent' : ' text-text'}`}>
                No Group
              </Text>
              {item?.group_id == null && (
                <FontAwesome name="check" size={14} color={accent} />
              )}
            </Pressable>
            {groupsQuery.data.map((g) => {
              const isCurrent = item?.group_id === g.id;
              return (
                <Pressable
                  key={g.id!}
                  className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
                  onPress={() => moveToGroup.mutate(g.id!)}
                  disabled={isPending}
                >
                  <FontAwesome
                    name="folder"
                    size={16}
                    color={isCurrent ? accent : colors.iconSecondary}
                    style={{ width: 18, textAlign: 'center' }}
                  />
                  <Text className={`flex-1 text-base${isCurrent ? ' text-accent' : ' text-text'}`}>
                    {g.name}
                  </Text>
                  {isCurrent && <FontAwesome name="check" size={14} color={accent} />}
                </Pressable>
              );
            })}
          </>
        )}
        {moveToGroup.isError && (
          <Text className="text-sm text-danger py-2">Could not move item.</Text>
        )}

        <Text className="text-xs font-semibold uppercase tracking-[0.5px] mt-2 border-t border-hairline border-border pt-4 pb-2 text-text-secondary">
          Add to Playlist
        </Text>
        {playlistsQuery.isLoading && <ActivityIndicator className="py-4" />}
        {playlistsQuery.data?.map((playlist) => (
          <Pressable
            key={playlist.id}
            className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
            onPress={() => addToPlaylist.mutate(playlist.id)}
            disabled={isPending}
          >
            <FontAwesome name="list" size={16} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
            <View className="flex-1">
              <Text className="text-base text-text">{playlist.name}</Text>
              <Text className="text-xs mt-px text-text-secondary">
                {playlist.item_count} {playlist.item_count === 1 ? 'item' : 'items'}
              </Text>
            </View>
          </Pressable>
        ))}
        {playlistsQuery.data?.length === 0 && (
          <Text className="text-center py-4 text-sm text-text-secondary">No playlists yet.</Text>
        )}
        {addToPlaylist.isError && (
          <Text className="text-sm text-danger py-2">Could not add to playlist.</Text>
        )}

        <View className="mt-2 border-t border-hairline border-border pt-2 pb-2">
          {confirmDelete ? (
            <View className="py-3 gap-3">
              <Text className="text-base text-center text-text">Remove from library?</Text>
              <View className="flex-row gap-2.5">
                <Pressable
                  className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
                  onPress={() => setConfirmDelete(false)}
                  disabled={removeItem.isPending}
                >
                  <Text className="text-base text-text">Cancel</Text>
                </Pressable>
                <Pressable
                  className="flex-1 py-3 rounded-[10px] bg-danger items-center"
                  onPress={() => removeItem.mutate()}
                  disabled={removeItem.isPending}
                >
                  {removeItem.isPending
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <Text className="text-white text-base font-semibold">Remove</Text>}
                </Pressable>
              </View>
              {removeItem.isError && (
                <Text className="text-sm text-danger">Could not remove item.</Text>
              )}
            </View>
          ) : (
            <Pressable className="flex-row items-center py-[13px] gap-3" onPress={() => setConfirmDelete(true)}>
              <FontAwesome name="trash" size={15} color={danger} style={{ width: 18, textAlign: 'center' }} />
              <Text className="flex-1 text-base text-danger">Remove from Library</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
