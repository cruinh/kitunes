import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';

import { fs } from '../lib/api';
import { useColors } from '../lib/useColors';
import { accent } from '../lib/tokens';
import StandardButton from './StandardButton';
import type { FsEntry, IntegrityItem } from '../lib/types';

type Props = {
  visible: boolean;
  onClose: () => void;
  item: IntegrityItem | null;
  onConfirm: (newPath: string) => void;
  isPending: boolean;
  isError: boolean;
};

function parentOf(path: string): string {
  const parts = path.replace(/\/$/, '').split('/');
  parts.pop();
  return parts.join('/') || '/';
}

export function RelinkSheet({ visible, onClose, item, onConfirm, isPending, isError }: Props) {
  const colors = useColors();

  // Start browsing from the parent directory of the broken file.
  const initialDir = item ? parentOf(item.path) : '/';
  const [pathStack, setPathStack] = useState<string[]>([]);
  const [pending, setPending] = useState<FsEntry | null>(null);

  const currentPath = pathStack.length > 0 ? pathStack[pathStack.length - 1] : initialDir;

  // Reset when the sheet opens with a new item.
  useEffect(() => {
    if (visible && item) {
      setPathStack([]);
      setPending(null);
    }
  }, [visible, item?.id]);

  const { data, isLoading, isError: browseError } = useQuery({
    queryKey: ['fs-relink', currentPath],
    queryFn: () => fs.browse(currentPath),
    enabled: visible && !!currentPath,
    retry: false,
  });

  const navigateTo = (path: string) => {
    setPending(null);
    setPathStack((prev) => [...prev, path]);
  };

  const goUp = () => {
    setPending(null);
    if (pathStack.length > 0) {
      setPathStack((prev) => prev.slice(0, -1));
    } else {
      // We're at the initial dir — go to its parent
      const parent = data?.parent ?? '/';
      if (parent !== currentPath) setPathStack([parent]);
    }
  };

  const displayPath = data?.path ?? currentPath;
  const dirName = displayPath === '/' ? '/' : displayPath.split('/').filter(Boolean).pop() ?? displayPath;
  const canGoUp = data?.parent != null || pathStack.length > 0;

  const entries = (data?.entries ?? [])
    .filter((e) => e.type === 'dir' || e.is_media)
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  if (!item) return null;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background">

        {/* Header */}
        <View className="px-4 pt-12 pb-3 border-b border-hairline border-border">
          <View className="flex-row items-center">
            <StandardButton
              text="Cancel"
              onPress={onClose}
              className="mr-3"
              textClassName="text-[16px] text-accent"
            />
            <Text className="flex-1 text-[17px] font-semibold text-text" numberOfLines={1}>
              Relink File
            </Text>
          </View>
          <Text className="text-xs text-text-dim mt-1" numberOfLines={1}>
            Missing: {item.path.split('/').pop()}
          </Text>
        </View>

        {/* Path bar */}
        <View className="flex-row items-center gap-2 px-4 py-2 border-b border-hairline border-border bg-background-secondary">
          {canGoUp && (
            <StandardButton
              icon={{ name: 'chevron-left', size: 14, color: accent }}
              onPress={goUp}
              className="mr-1"
            />
          )}
          <FontAwesome name="folder-open" size={13} color={colors.iconSecondary} />
          <Text className="flex-1 text-[13px] text-text-secondary" numberOfLines={1}>{dirName}</Text>
        </View>

        {/* File list */}
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={accent} />
          </View>
        ) : browseError ? (
          <View className="flex-1 items-center justify-center gap-3 p-8">
            <Text className="text-sm text-text-secondary text-center">
              Directory not found. The folder may have also been moved.
            </Text>
            <Pressable
              className="px-5 py-2.5 rounded-lg bg-background-elevated"
              onPress={() => setPathStack(['/'])}
            >
              <Text className="text-sm text-text">Browse from /</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView className="flex-1">
            {entries.length === 0 && (
              <Text className="text-center mt-8 text-sm text-text-secondary">Empty directory</Text>
            )}
            {entries.map((entry) => {
              const isSelected = pending?.path === entry.path;
              return (
                <Pressable
                  key={entry.path}
                  className={`flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border${isSelected ? ' bg-accent/10' : ''}`}
                  onPress={() => {
                    if (entry.type === 'dir') {
                      navigateTo(entry.path);
                    } else {
                      setPending(isSelected ? null : entry);
                    }
                  }}
                >
                  <FontAwesome
                    name={entry.type === 'dir' ? 'folder' : 'file-video-o'}
                    size={15}
                    color={entry.type === 'dir' ? colors.iconSecondary : (isSelected ? accent : colors.iconSecondary)}
                    style={{ width: 18, textAlign: 'center' }}
                  />
                  <Text
                    className={`flex-1 text-[15px]${isSelected ? ' text-accent font-medium' : ' text-text'}`}
                    numberOfLines={1}
                  >
                    {entry.name}
                  </Text>
                  {entry.type === 'dir' ? (
                    <FontAwesome name="chevron-right" size={11} color={colors.iconDisabled} />
                  ) : isSelected ? (
                    <FontAwesome name="check" size={13} color={accent} />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Confirmation bar */}
        <View className="border-t border-hairline border-border p-4 pb-8 gap-2.5">
          {isError && (
            <Text className="text-[13px] text-danger">Relink failed. Check the server and try again.</Text>
          )}
          {pending ? (
            <>
              <View className="flex-row items-center gap-2 px-3 py-2 rounded-lg bg-background-secondary">
                <FontAwesome name="link" size={12} color={accent} />
                <Text className="flex-1 text-sm text-text" numberOfLines={1}>{pending.name}</Text>
              </View>
              <Pressable
                className={`bg-accent py-3.5 rounded-[10px] items-center${isPending ? ' opacity-50' : ''}`}
                onPress={() => onConfirm(pending.path)}
                disabled={isPending}
              >
                {isPending
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text className="text-white text-base font-semibold">Relink to This File</Text>}
              </Pressable>
            </>
          ) : (
            <Text className="text-sm text-center text-text-dim py-1">
              Tap a file above to select it
            </Text>
          )}
        </View>

      </View>
    </Modal>
  );
}
