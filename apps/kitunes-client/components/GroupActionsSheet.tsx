import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { groupArtwork, groups, playlists } from '@/lib/api';
import type { LibraryGroup } from '@/lib/types';
import { useGroupArtworkStore } from '@/store/groupArtworkStore';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { accent } from '@/lib/tokens';

type Props = {
  group: LibraryGroup | null;
  siblings?: LibraryGroup[];
  onClose: () => void;
};

type Mode = 'menu' | 'rename' | 'confirmDelete' | 'moveInto' | 'addToPlaylist';

export function GroupActionsSheet({ group, siblings = [], onClose }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const bumpGroupArtwork = useGroupArtworkStore((s) => s.bumpVersion);
  const [mode, setMode] = useState<Mode>('menu');
  const [name, setName] = useState('');
  const [playlistName, setPlaylistName] = useState('');
  const [artPending, setArtPending] = useState(false);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['library-groups'] });
    if (group) {
      queryClient.invalidateQueries({ queryKey: ['library-groups', group.id] });
    }
  };

  const moveInto = useMutation({
    mutationFn: (parentId: number) => groups.update(group!.id!, { parent_id: parentId }),
    onSuccess: () => { invalidate(); close(); },
  });

  const rename = useMutation({
    mutationFn: () => groups.update(group!.id!, { name: name.trim() }),
    onSuccess: () => { invalidate(); close(); },
  });

  const deleteGroup = useMutation({
    mutationFn: () => groups.delete(group!.id!),
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: ['library'] });
      close();
    },
  });

  const addToPlaylist = useMutation({
    mutationFn: async () => {
      const detail = await groups.get(group!.id!);
      const mediaIds = detail.items.map((item) => item.id);
      if (mediaIds.length === 0) throw new Error('Group has no items.');
      const playlist = await playlists.create({ name: playlistName.trim() });
      await playlists.addItems(playlist.id, mediaIds);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      close();
    },
  });

  const close = () => {
    setMode('menu');
    setName('');
    setPlaylistName('');
    addToPlaylist.reset();
    onClose();
  };

  const pickCoverArt = () => {
    if (typeof document === 'undefined' || !group || !group.id) return;
    const groupId = group.id;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      setArtPending(true);
      try {
        await groupArtwork.update(groupId, file);
        bumpGroupArtwork(groupId);
        invalidate();
      } finally {
        setArtPending(false);
      }
    };
    input.click();
    close();
  };

  const removeArt = useMutation({
    mutationFn: () => groupArtwork.remove(group!.id!),
    onSuccess: () => {
      bumpGroupArtwork(group!.id!);
      invalidate();
      close();
    },
  });

  const openRename = () => {
    setName(group?.name ?? '');
    setMode('rename');
  };

  return (
    <BottomSheet visible={group !== null} onClose={close} gap={12}>
      {mode === 'menu' && (
        <>
          <Text className="text-xl font-semibold text-center text-text" numberOfLines={1}>{group?.name}</Text>
          <Pressable className="flex-row items-center py-3.5 border-b border-hairline border-border" onPress={openRename}>
            <Text className="flex-1 text-lg text-text">Rename</Text>
          </Pressable>
          <Pressable
            className={`flex-row items-center py-3.5 border-b border-hairline border-border${artPending ? ' opacity-40' : ''}`}
            onPress={pickCoverArt}
            disabled={artPending}
          >
            <Text className="flex-1 text-lg text-text">
              {group?.has_cover_art ? 'Change Cover Image' : 'Set Cover Image'}
            </Text>
          </Pressable>
          {!!group?.has_cover_art && (
            <Pressable
              className={`flex-row items-center py-3.5 border-b border-hairline border-border${removeArt.isPending ? ' opacity-40' : ''}`}
              onPress={() => removeArt.mutate()}
              disabled={removeArt.isPending}
            >
              <Text className="flex-1 text-lg text-text">Remove Cover Image</Text>
            </Pressable>
          )}
          {siblings.length > 0 && (
            <Pressable className="flex-row items-center py-3.5 border-b border-hairline border-border" onPress={() => setMode('moveInto')}>
              <Text className="flex-1 text-lg text-text">Move into Group…</Text>
            </Pressable>
          )}
          <Pressable
            className="flex-row items-center py-3.5 border-b border-hairline border-border"
            onPress={() => { setPlaylistName(group?.name ?? ''); setMode('addToPlaylist'); }}
          >
            <Text className="flex-1 text-lg text-text">Add all to Playlist…</Text>
          </Pressable>
          <Pressable className="flex-row items-center py-3.5 border-b border-hairline border-border" onPress={() => setMode('confirmDelete')}>
            <Text className="flex-1 text-lg text-danger">Delete Group</Text>
          </Pressable>
        </>
      )}

      {mode === 'moveInto' && (
        <>
          <Text className="text-xl font-semibold text-center text-text">Move into Group</Text>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {siblings.map((s) => (
              <Pressable
                key={s.id}
                className="flex-row items-center py-3.5 border-b border-hairline border-border gap-3"
                onPress={() => moveInto.mutate(s.id!)}
                disabled={moveInto.isPending}
              >
                <FontAwesome name="folder" size={15} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
                <Text className="flex-1 text-lg text-text">{s.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {moveInto.isError && <Text className="text-sm text-danger">Could not move group.</Text>}
          <Pressable className="items-center py-2.5" onPress={() => setMode('menu')}>
            <Text className="text-lg text-accent">Cancel</Text>
          </Pressable>
        </>
      )}

      {mode === 'rename' && (
        <>
          <Text className="text-xl font-semibold text-center text-text">Rename Group</Text>
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
            value={name}
            onChangeText={setName}
            placeholder="Group name"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {rename.isError && (
            <Text className="text-sm text-danger">Could not rename group.</Text>
          )}
          <Pressable
            className={`bg-accent py-3.5 rounded-[10px] items-center${(!name.trim() || rename.isPending) ? ' opacity-40' : ''}`}
            onPress={() => rename.mutate()}
            disabled={!name.trim() || rename.isPending}
          >
            {rename.isPending
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text className="text-white text-lg font-semibold">Save</Text>}
          </Pressable>
        </>
      )}

      {mode === 'addToPlaylist' && (
        <>
          <Text className="text-xl font-semibold text-center text-text">Add all to Playlist</Text>
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
            value={playlistName}
            onChangeText={setPlaylistName}
            placeholder="Playlist name"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {addToPlaylist.isError && (
            <Text className="text-sm text-danger">
              {addToPlaylist.error instanceof Error ? addToPlaylist.error.message : 'Could not create playlist.'}
            </Text>
          )}
          <Pressable
            className={`bg-accent py-3.5 rounded-[10px] items-center${(!playlistName.trim() || addToPlaylist.isPending) ? ' opacity-40' : ''}`}
            onPress={() => addToPlaylist.mutate()}
            disabled={!playlistName.trim() || addToPlaylist.isPending}
          >
            {addToPlaylist.isPending
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text className="text-white text-lg font-semibold">Create &amp; Add</Text>}
          </Pressable>
          <Pressable className="items-center py-2.5" onPress={() => setMode('menu')}>
            <Text className="text-lg text-accent">Cancel</Text>
          </Pressable>
        </>
      )}

      {mode === 'confirmDelete' && (
        <>
          <Text className="text-xl font-semibold text-center text-text">Delete &ldquo;{group?.name}&rdquo;?</Text>
          <Text className="text-sm text-center text-text-secondary">
            Items inside will become ungrouped. This cannot be undone.
          </Text>
          {deleteGroup.isError && (
            <Text className="text-sm text-danger">Could not delete group.</Text>
          )}
          <Pressable
            className={`bg-danger py-3.5 rounded-[10px] items-center${deleteGroup.isPending ? ' opacity-40' : ''}`}
            onPress={() => deleteGroup.mutate()}
            disabled={deleteGroup.isPending}
          >
            {deleteGroup.isPending
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text className="text-white text-lg font-semibold">Delete</Text>}
          </Pressable>
          <Pressable className="items-center py-2.5" onPress={() => setMode('menu')}>
            <Text className="text-lg text-accent">Cancel</Text>
          </Pressable>
        </>
      )}
    </BottomSheet>
  );
}
