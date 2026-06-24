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

import { people as peopleApi, library } from '@/lib/api';
import type { Person } from '@/lib/types';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { accent } from '@/lib/tokens';

type Props = {
  visible: boolean;
  mediaId: number;
  role: string;
  onClose: () => void;
};

export function PersonPickerSheet({ visible, mediaId, role, onClose }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [filter, setFilter] = useState('');

  const peopleQuery = useQuery({
    queryKey: ['people'],
    queryFn: () => peopleApi.list(),
    enabled: visible,
  });

  const attach = useMutation({
    mutationFn: (personId: number) => library.addPerson(mediaId, personId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['media-people', mediaId] });
      handleClose();
    },
  });

  const createAndAttach = useMutation({
    mutationFn: async () => {
      const person = await peopleApi.create({ display_name: newName.trim(), prefix: null, first_name: null, middle_name: null, last_name: null, suffix: null, pronouns: null });
      return library.addPerson(mediaId, person.id, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['people'] });
      queryClient.invalidateQueries({ queryKey: ['media-people', mediaId] });
      handleClose();
    },
  });

  const handleClose = () => {
    setCreating(false);
    setNewName('');
    setFilter('');
    onClose();
  };

  const allPeople = peopleQuery.data ?? [];
  const filteredPeople = filter.trim()
    ? allPeople.filter((p) => p.display_name.toLowerCase().includes(filter.toLowerCase()))
    : allPeople;

  return (
    <BottomSheet visible={visible} onClose={handleClose} title={creating ? `New ${role}` : `Add ${role}`} maxHeight="60%">
      {creating ? (
        <View className="gap-3 pt-1">
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
            value={newName}
            onChangeText={setNewName}
            placeholder="Display name"
            placeholderTextColor={colors.textDim}
            autoCapitalize="words"
            autoCorrect={false}
          />
          {createAndAttach.isError && (
            <Text className="text-sm text-danger">Could not add person.</Text>
          )}
          <View className="flex-row gap-2.5">
            <Pressable
              className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
              onPress={() => { setCreating(false); setNewName(''); }}
            >
              <Text className="text-base text-text">Back</Text>
            </Pressable>
            <Pressable
              className={`flex-[2] py-3 rounded-[10px] bg-accent items-center${(!newName.trim() || createAndAttach.isPending) ? ' opacity-40' : ''}`}
              onPress={() => createAndAttach.mutate()}
              disabled={!newName.trim() || createAndAttach.isPending}
            >
              {createAndAttach.isPending
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text className="text-white text-base font-semibold">Create &amp; Add</Text>}
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background mb-2"
            value={filter}
            onChangeText={setFilter}
            placeholder="Search…"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {peopleQuery.isLoading && <ActivityIndicator className="py-4" />}

            {!filter.trim() && (
              <Pressable
                className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
                onPress={() => setCreating(true)}
              >
                <FontAwesome name="plus" size={15} color={accent} style={{ width: 18, textAlign: 'center' }} />
                <Text className="flex-1 text-base text-accent">New Person…</Text>
              </Pressable>
            )}

            {filteredPeople.map((p: Person) => (
              <Pressable
                key={p.id}
                className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
                onPress={() => attach.mutate(p.id)}
                disabled={attach.isPending}
              >
                <FontAwesome name="user" size={15} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
                <Text className="flex-1 text-base text-text">{p.display_name}</Text>
              </Pressable>
            ))}

            {!peopleQuery.isLoading && filteredPeople.length === 0 && (
              <Text className="text-center py-4 text-sm text-text-secondary">
                {filter.trim() ? 'No matches.' : 'No people yet.'}
              </Text>
            )}

            {attach.isError && <Text className="text-sm text-danger">Could not add person.</Text>}
          </ScrollView>
        </>
      )}
    </BottomSheet>
  );
}
