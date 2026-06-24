import FontAwesome from '@expo/vector-icons/FontAwesome';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { selectionType } from '@/components/BulkEditSheet';
import type { LibraryGroup, MediaItem } from '@/lib/types';
import StandardButton from './StandardButton';

type Props = {
  selected: Set<number>;
  selectedGroups: Set<number>;
  selectableItems: MediaItem[];
  groups: LibraryGroup[];
  setSelected: (s: Set<number>) => void;
  selType: ReturnType<typeof selectionType>;
  confirmRemove: boolean;
  setConfirmRemove: (v: boolean) => void;
  bulkRemovePending: boolean;
  bulkRemoveError: boolean;
  onBulkRemove: () => void;
  onMoveGroup: () => void;
  onAddToPlaylist: () => void;
  onBulkEdit: () => void;
};

export function SelectionFooter({
  selected,
  selectedGroups,
  selectableItems,
  groups,
  setSelected,
  selType,
  confirmRemove,
  setConfirmRemove,
  bulkRemovePending,
  bulkRemoveError,
  onBulkRemove,
  onMoveGroup,
  onAddToPlaylist,
  onBulkEdit,
}: Props) {
  const noneSelected = selected.size === 0 && selectedGroups.size === 0;
  const nonEmptyGroupCount = groups.filter(
    (g) => selectedGroups.has(g.id!) && g.content_type !== 'empty',
  ).length;

  return (
    <View className="p-4 pb-8 border-t border-hairline border-border gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm text-text-secondary">
          {selected.size + selectedGroups.size} selected
        </Text>
        <View className="flex-row items-center gap-1.5">
          <StandardButton
            text="All"
            onPress={() => setSelected(new Set(selectableItems.map((i) => i.id)))}
            textClassName="text-accent text-sm"
          />
          <Text className="text-sm text-text-dim">·</Text>
          <StandardButton
            text="None"
            onPress={() => setSelected(new Set())}
            textClassName="text-accent text-sm"
          />
        </View>
      </View>

      {confirmRemove ? (
        <View className="gap-2.5">
          <Text className="text-sm text-center text-text">
            {selectedGroups.size > 0 && selected.size > 0
              ? `Remove ${selectedGroups.size} ${selectedGroups.size === 1 ? 'group' : 'groups'} and ${selected.size} ${selected.size === 1 ? 'item' : 'items'}?`
              : selectedGroups.size > 0
              ? `Remove ${selectedGroups.size} ${selectedGroups.size === 1 ? 'group' : 'groups'}?`
              : `Remove ${selected.size} ${selected.size === 1 ? 'item' : 'items'} from library?`}
          </Text>
          {nonEmptyGroupCount > 0 && (
            <Text className="text-xs text-center text-text-secondary">
              {nonEmptyGroupCount === 1 ? '1 group has' : `${nonEmptyGroupCount} groups have`} items inside — they will be moved to the library root.
            </Text>
          )}
          <View className="flex-row gap-2.5">
            <Pressable
              className="flex-1 py-3 rounded-[10px] items-center bg-background-elevated"
              onPress={() => setConfirmRemove(false)}
              disabled={bulkRemovePending}
            >
              <Text className="text-base text-text">Cancel</Text>
            </Pressable>
            <Pressable
              className="flex-1 py-3 rounded-[10px] bg-danger items-center"
              onPress={onBulkRemove}
              disabled={bulkRemovePending}
            >
              {bulkRemovePending
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text className="text-white text-base font-semibold">Remove</Text>}
            </Pressable>
          </View>
          {bulkRemoveError && <Text className="text-danger text-sm text-center">Something went wrong.</Text>}
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-2.5">
          <Pressable
            className={`flex-1 flex-row items-center justify-center gap-2 bg-accent py-3 rounded-[10px]${noneSelected ? ' opacity-40' : ''}`}
            onPress={onMoveGroup}
            disabled={noneSelected}
          >
            <FontAwesome name="folder" size={15} color="#fff" />
            <Text className="text-white text-base font-semibold">Move to Group</Text>
          </Pressable>
          {selectedGroups.size === 0 && (
            <Pressable
              className={`flex-1 flex-row items-center justify-center gap-2 bg-accent py-3 rounded-[10px]${noneSelected ? ' opacity-40' : ''}`}
              onPress={onAddToPlaylist}
              disabled={noneSelected}
            >
              <FontAwesome name="list" size={15} color="#fff" />
              <Text className="text-white text-base font-semibold">Add to Playlist</Text>
            </Pressable>
          )}
          {selectedGroups.size === 0 && (selType === 'audio' || selType === 'video') && (
            <Pressable
              className={`flex-1 flex-row items-center justify-center gap-2 bg-accent py-3 rounded-[10px]${noneSelected ? ' opacity-40' : ''}`}
              onPress={onBulkEdit}
              disabled={noneSelected}
            >
              <FontAwesome name="pencil" size={15} color="#fff" />
              <Text className="text-white text-base font-semibold">Edit Metadata</Text>
            </Pressable>
          )}
          <Pressable
            className={`flex-1 flex-row items-center justify-center gap-2 bg-danger py-3 rounded-[10px]${noneSelected ? ' opacity-40' : ''}`}
            onPress={() => setConfirmRemove(true)}
            disabled={noneSelected}
          >
            <FontAwesome name="trash" size={15} color="#fff" />
            <Text className="text-white text-base font-semibold">Remove</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
