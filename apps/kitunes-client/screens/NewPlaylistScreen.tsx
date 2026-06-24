import { playlists } from '@/lib/api';
import { useColors } from '@/lib/useColors';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

export default function NewPlaylistScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const create = useMutation({
    mutationFn: () =>
      playlists.create({
        name: name.trim(),
        description: description.trim() || undefined,
      }),
    onSuccess: (playlist) => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      router.replace(`/playlists/${playlist.id}`);
    },
  });

  return (
    <KeyboardAvoidingView
      className="flex-1 p-6 gap-4 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View className="gap-1.5">
        <Text className="text-sm font-semibold uppercase tracking-[0.5px] text-text-secondary">Name</Text>
        <TextInput
          className="border border-border rounded-lg px-3 py-2.5 text-base text-text bg-background-secondary"
          value={name}
          onChangeText={setName}
          placeholder="Playlist name"
          placeholderTextColor={colors.textDim}
        />
      </View>

      <View className="gap-1.5">
        <Text className="text-sm font-semibold uppercase tracking-[0.5px] text-text-secondary">Description</Text>
        <TextInput
          className="border border-border rounded-lg px-3 py-2.5 text-base text-text bg-background-secondary"
          value={description}
          onChangeText={setDescription}
          placeholder="Optional"
          placeholderTextColor={colors.textDim}
          multiline
          numberOfLines={3}
          style={{ height: 80, textAlignVertical: 'top' }}
        />
      </View>

      {create.isError && (
        <Text className="text-danger text-sm">Failed to create playlist.</Text>
      )}

      <Pressable
        className={`bg-accent py-3.5 rounded-[10px] items-center mt-2${(!name.trim() || create.isPending) ? ' opacity-40' : ''}`}
        onPress={() => create.mutate()}
        disabled={!name.trim() || create.isPending}
      >
        {create.isPending ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Text className="text-white text-lg font-semibold">Create Playlist</Text>
        )}
      </Pressable>
    </KeyboardAvoidingView>
  );
}
