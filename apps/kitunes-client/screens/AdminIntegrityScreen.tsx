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

import { admin } from '@/lib/api';
import type { IntegrityItem } from '@/lib/types';
import { accent } from '@/lib/tokens';
import { showAlert, showConfirm } from '@/lib/alert';
import { RelinkSheet } from '@/components/RelinkSheet';

function InvalidItemRow({ item, onRelink }: { item: IntegrityItem; onRelink: () => void }) {
  const filename = item.path.split('/').pop() ?? item.path;
  return (
    <View className="flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border">
      <FontAwesome name="exclamation-circle" size={14} color="#ff9f0a" style={{ marginTop: 1 }} />
      <View className="flex-1 min-w-0 gap-[2px]">
        <Text className="text-base font-medium text-text" numberOfLines={1}>
          {item.title ?? filename}
        </Text>
        <Text className="text-xs text-text-dim" numberOfLines={1} style={{ fontFamily: 'SpaceMono' }}>
          {item.path}
        </Text>
      </View>
      <Pressable
        className="px-3 py-1.5 rounded-md bg-background-elevated"
        onPress={onRelink}
        hitSlop={4}
      >
        <Text className="text-sm text-accent font-medium">Relink</Text>
      </Pressable>
    </View>
  );
}

export default function AdminIntegrityScreen() {
  const queryClient = useQueryClient();
  const [relinkItem, setRelinkItem] = useState<IntegrityItem | null>(null);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'integrity'],
    queryFn: () => admin.checkIntegrity(),
  });

  const removeInvalid = useMutation({
    mutationFn: () => admin.deleteInvalidRecords(),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'integrity'] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      showAlert('Done', `Removed ${result.removed} invalid record${result.removed !== 1 ? 's' : ''}.`);
    },
  });

  const relink = useMutation({
    mutationFn: ({ id, newPath }: { id: number; newPath: string }) =>
      admin.relinkItem(id, newPath),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'integrity'] });
      queryClient.invalidateQueries({ queryKey: ['library'] });
      setRelinkItem(null);
    },
  });

  const confirmRemove = () => {
    if (!data || data.count === 0) return;
    showConfirm(
      'Remove Invalid Records',
      `This will permanently remove ${data.count} library record${data.count !== 1 ? 's' : ''} pointing to files that no longer exist. This cannot be undone.`,
      () => removeInvalid.mutate(),
      'Remove',
      () => {}
    );
  };

  const isMutating = removeInvalid.isPending;

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <ActivityIndicator color={accent} size="large" />
        <Text className="text-sm text-text-secondary">Scanning library…</Text>
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-danger">Scan failed.</Text>
        <Pressable className="px-5 py-2.5 rounded-lg bg-background-elevated" onPress={() => refetch()}>
          <Text className="text-base text-text">Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1">
      <View className={`flex-row items-center gap-3 mx-4 mt-5 mb-2 rounded-xl p-4 bg-background-secondary${data.count === 0 ? ' border border-[#1e3a2a]' : ''}`}>
        {data.count === 0 ? (
          <>
            <FontAwesome name="check-circle" size={28} color="#30d158" />
            <Text className="text-lg font-medium text-[#30d158]">All records are valid</Text>
          </>
        ) : (
          <>
            <FontAwesome name="exclamation-triangle" size={28} color="#ff9f0a" />
            <Text className="text-lg font-medium text-[#ff9f0a] flex-1">
              {data.count} record{data.count !== 1 ? 's' : ''} point to missing files
            </Text>
          </>
        )}
      </View>

      {data.count > 0 && (
        <>
          <Text className="text-xs text-text-secondary px-4 pb-1">
            Tap Relink to associate a record with a moved or renamed file, preserving all its metadata.
          </Text>
          <ScrollView className="flex-1" contentContainerStyle={{ paddingVertical: 4 }}>
            {data.items.map((item: IntegrityItem) => (
              <InvalidItemRow
                key={item.id}
                item={item}
                onRelink={() => { relink.reset(); setRelinkItem(item); }}
              />
            ))}
          </ScrollView>
        </>
      )}

      <View className="p-4 pb-8 border-t border-hairline border-border gap-2.5">
        <Pressable
          className={`rounded-[10px] py-[13px] items-center bg-background-elevated${isFetching ? ' opacity-50' : ''}`}
          onPress={() => refetch()}
          disabled={isFetching}
        >
          {isFetching ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text className="text-base font-semibold text-text">Rescan</Text>
          )}
        </Pressable>

        {data.count > 0 && (
          <Pressable
            className={`bg-[#ff3b30] rounded-[10px] py-[13px] items-center${isMutating ? ' opacity-50' : ''}`}
            onPress={confirmRemove}
            disabled={isMutating}
          >
            {isMutating ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text className="text-white text-base font-semibold">
                Remove {data.count} Invalid Record{data.count !== 1 ? 's' : ''}
              </Text>
            )}
          </Pressable>
        )}
      </View>

      <RelinkSheet
        visible={relinkItem != null}
        onClose={() => setRelinkItem(null)}
        item={relinkItem}
        onConfirm={(newPath) => {
          if (relinkItem) relink.mutate({ id: relinkItem.id, newPath });
        }}
        isPending={relink.isPending}
        isError={relink.isError}
      />
    </View>
  );
}
