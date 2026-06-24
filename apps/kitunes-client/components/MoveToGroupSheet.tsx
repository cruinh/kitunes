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

import { groups } from '@/lib/api';
import type { LibraryGroup } from '@/lib/types';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { accent } from '@/lib/tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSelect: (groupId: number | null) => void;
  isPending?: boolean;
  subgroups: LibraryGroup[];
  parentOption?: { id: number | null; label: string };
  newGroupParentId?: number;
};

export function MoveToGroupSheet({ visible, onClose, onSelect, isPending, subgroups, parentOption, newGroupParentId }: Props) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  const createGroup = useMutation({
    mutationFn: () => groups.create({ name: newName.trim(), ...(newGroupParentId !== undefined && { parent_id: newGroupParentId }) }),
    onSuccess: (group) => {
      queryClient.invalidateQueries({ queryKey: ['library-groups'] });
      setCreating(false);
      setNewName('');
      onSelect(group.id);
    },
  });

  const handleClose = () => {
    setCreating(false);
    setNewName('');
    onClose();
  };

  return (
    <BottomSheet visible={visible} onClose={handleClose} title={creating ? 'New Group' : 'Move to Group'} maxHeight="60%">
      {creating ? (
        <View className="gap-3 pt-1">
          <TextInput
            className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
            value={newName}
            onChangeText={setNewName}
            placeholder="Group name"
            placeholderTextColor={colors.textDim}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {createGroup.isError && (
            <Text className="text-sm text-danger">Could not create group.</Text>
          )}
          <View className="flex-row gap-2.5">
            <Pressable
              className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
              onPress={() => { setCreating(false); setNewName(''); }}
            >
              <Text className="text-base text-text">Back</Text>
            </Pressable>
            <Pressable
              className={`flex-[2] py-3 rounded-[10px] bg-accent items-center${(!newName.trim() || createGroup.isPending) ? ' opacity-40' : ''}`}
              onPress={() => createGroup.mutate()}
              disabled={!newName.trim() || createGroup.isPending}
            >
              {createGroup.isPending
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text className="text-white text-base font-semibold">Create &amp; Move</Text>}
            </Pressable>
          </View>
        </View>
      ) : (
        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
          {parentOption && (
            <Pressable
              className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
              onPress={() => onSelect(parentOption.id)}
              disabled={isPending}
            >
              <FontAwesome name="arrow-up" size={14} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
              <Text className="flex-1 text-base text-text">{parentOption.label}</Text>
            </Pressable>
          )}

          <Pressable
            className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
            onPress={() => onSelect(null)}
            disabled={isPending}
          >
            <FontAwesome name="ban" size={16} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
            <Text className="flex-1 text-base text-text">No Group</Text>
          </Pressable>

          {subgroups.map((g) => (
            <Pressable
              key={g.id!}
              className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
              onPress={() => onSelect(g.id!)}
              disabled={isPending}
            >
              <FontAwesome name="folder" size={16} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />
              <Text className="flex-1 text-base text-text">{g.name}</Text>
            </Pressable>
          ))}

          {subgroups.length === 0 && !parentOption && (
            <Text className="text-center py-4 text-sm text-text-secondary">No groups available.</Text>
          )}

          <Pressable
            className="flex-row items-center py-[13px] border-b border-hairline border-border gap-3"
            onPress={() => setCreating(true)}
            disabled={isPending}
          >
            <FontAwesome name="plus" size={16} color={accent} style={{ width: 18, textAlign: 'center' }} />
            <Text className="flex-1 text-base text-accent">New Group…</Text>
          </Pressable>
        </ScrollView>
      )}

      {isPending && (
        <View className="absolute inset-0 bg-black/40 items-center justify-center rounded-t-2xl">
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </BottomSheet>
  );
}
