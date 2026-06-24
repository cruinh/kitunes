import { playlists } from '@/lib/api';
import { useColors } from '@/lib/useColors';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

export default function EditPlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['playlists', Number(id)],
    queryFn: () => playlists.get(Number(id)),
  });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (data) {
      setName(data.name);
      setDescription(data.description ?? '');
    }
  }, [data]);

  const save = useMutation({
    mutationFn: () =>
      playlists.update(Number(id), {
        name: name.trim(),
        description: description.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playlists'] });
      queryClient.invalidateQueries({ queryKey: ['playlists', Number(id)] });
      router.back();
    },
  });

  if (isLoading) return <ActivityIndicator className="flex-1" />;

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

      {save.isError && (
        <Text className="text-danger text-sm">Failed to save changes.</Text>
      )}

      <Pressable
        className={`bg-accent py-3.5 rounded-[10px] items-center mt-2${(!name.trim() || save.isPending) ? ' opacity-40' : ''}`}
        onPress={() => save.mutate()}
        disabled={!name.trim() || save.isPending}
      >
        {save.isPending ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Text className="text-white text-lg font-semibold">Save</Text>
        )}
      </Pressable>
    </KeyboardAvoidingView>
  );
}
