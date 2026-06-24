import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useNavigation } from 'expo-router';

import { fs, library } from '@/lib/api';
import type { FsEntry } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';
import StandardButton from '@/components/StandardButton';

const ROOT = '/';

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; fileIndex: number; total: number; fileName: string; progress: number }
  | { status: 'done'; names: string[] }
  | { status: 'error'; message: string };

export default function FileBrowserScreen() {
  const colors = useColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const { groupId: groupIdParam, mode } = useLocalSearchParams<{ groupId?: string; mode?: string }>();
  const groupId = groupIdParam != null ? Number(groupIdParam) : null;
  const isUploadMode = mode === 'upload';

  const [pathStack, setPathStack] = useState<string[]>([]);
  const flatListRef = useRef<FlatList>(null);
  const scrollPositions = useRef<Record<string, number>>({});
  const currentScrollOffset = useRef(0);
  const pendingScrollRestore = useRef<number | null>(null);
  const isRestoringScroll = useRef(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [uploadState, setUploadState] = useState<UploadState>({ status: 'idle' });

  type MkdirState = { status: 'idle' } | { status: 'prompting' } | { status: 'creating' } | { status: 'done'; name: string } | { status: 'error'; message: string };
  const [mkdirState, setMkdirState] = useState<MkdirState>({ status: 'idle' });
  const [mkdirName, setMkdirName] = useState('');

  const currentPath = pathStack.length > 0 ? pathStack[pathStack.length - 1] : ROOT;
  const dirName = currentPath === ROOT ? '/' : currentPath.split('/').filter(Boolean).pop() ?? '/';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['fs', currentPath],
    queryFn: () => fs.browse(currentPath),
  });

  const batchAdd = useMutation({
    mutationFn: async () => {
      const result = await library.addBatch(Array.from(selected));
      if (groupId != null && result.added.length > 0) {
        await Promise.all(result.added.map((item) => library.moveToGroup(item.id, groupId)));
      }
      return result;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['library'] });
      if (groupId != null) queryClient.invalidateQueries({ queryKey: ['library-groups', groupId] });
      const msg = `${result.added.length} added, ${result.skipped.length} skipped`;
      setResultMessage(msg);
      setSelected(new Set());
      setSelecting(false);
    },
  });

  const [singleState, setSingleState] = useState<Record<string, 'loading' | 'done' | 'error'>>({});

  const handleSingleAdd = async (entry: FsEntry) => {
    if (singleState[entry.path]) return;
    setSingleState((s) => ({ ...s, [entry.path]: 'loading' }));
    try {
      const item = await library.add(entry.path);
      if (groupId != null) await library.moveToGroup(item.id, groupId);
      queryClient.invalidateQueries({ queryKey: ['library'] });
      if (groupId != null) queryClient.invalidateQueries({ queryKey: ['library-groups', groupId] });
      setSingleState((s) => ({ ...s, [entry.path]: 'done' }));
    } catch {
      setSingleState((s) => ({ ...s, [entry.path]: 'error' }));
    }
  };

  const handleUploadHere = () => {
    if (uploadState.status === 'uploading') return;
    if (typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) return;
      const names: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadState({ status: 'uploading', fileIndex: i, total: files.length, fileName: file.name, progress: 0 });
        try {
          const item = await library.upload(file, currentPath, groupId, (pct) => {
            setUploadState({ status: 'uploading', fileIndex: i, total: files.length, fileName: file.name, progress: pct });
          });
          queryClient.invalidateQueries({ queryKey: ['library'] });
          if (groupId != null) queryClient.invalidateQueries({ queryKey: ['library-groups', groupId] });
          names.push(item.title ?? file.name);
        } catch (err) {
          setUploadState({ status: 'error', message: err instanceof Error ? err.message : 'Upload failed' });
          return;
        }
      }
      setUploadState({ status: 'done', names });
    };
    input.click();
  };

  const resetDirActions = () => {
    setUploadState({ status: 'idle' });
    setMkdirState({ status: 'idle' });
    setMkdirName('');
  };

  const pushPath = (p: string) => {
    scrollPositions.current[currentPath] = currentScrollOffset.current;
    pendingScrollRestore.current = null;
    setPathStack((stack) => [...stack, p]);
    setResultMessage(null);
    resetDirActions();
  };

  const popPath = () => {
    const parentPath = pathStack.length > 1 ? pathStack[pathStack.length - 2] : ROOT;
    pendingScrollRestore.current = scrollPositions.current[parentPath] ?? 0;
    setPathStack((stack) => stack.slice(0, -1));
    setResultMessage(null);
    resetDirActions();
  };

  const handleCreateDir = async () => {
    const name = mkdirName.trim();
    if (!name) return;
    setMkdirState({ status: 'creating' });
    try {
      await fs.mkdir(currentPath, name);
      queryClient.invalidateQueries({ queryKey: ['fs', currentPath] });
      setMkdirState({ status: 'done', name });
      setMkdirName('');
    } catch (err) {
      setMkdirState({ status: 'error', message: err instanceof Error ? err.message : 'Failed to create directory' });
    }
  };

  useEffect(() => {
    const target = pendingScrollRestore.current;
    if (target !== null && data) {
      // First attempt — may land on a not-yet-rendered position for long lists.
      // onContentSizeChange retries until the content is actually tall enough.
      isRestoringScroll.current = true;
      flatListRef.current?.scrollToOffset({ offset: target, animated: false });
      requestAnimationFrame(() => { isRestoringScroll.current = false; });
    }
  }, [currentPath, data]);

  const handleContentSizeChange = (_w: number, contentHeight: number) => {
    const target = pendingScrollRestore.current;
    if (target === null) return;
    isRestoringScroll.current = true;
    flatListRef.current?.scrollToOffset({ offset: target, animated: false });
    requestAnimationFrame(() => { isRestoringScroll.current = false; });
    if (contentHeight > target) {
      pendingScrollRestore.current = null;
    }
  };

  const toggleSelect = (path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const cancelSelect = () => {
    setSelecting(false);
    setSelected(new Set());
    setResultMessage(null);
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      title: dirName,
      headerLeft: () => (
        <StandardButton
          icon={{ name: 'chevron-left', size: 16, color: accent }}
          text={pathStack.length > 0 ? 'Back' : 'Close'}
          onPress={pathStack.length > 0 ? popPath : () => navigation.goBack()}
          className="flex-row items-center gap-1 px-2"
          textClassName="text-lg text-accent"
        />
      ),
      headerRight: () =>
        isUploadMode ? (
          <StandardButton text="Close" onPress={() => navigation.goBack()} className="flex-row items-center px-2" textClassName="text-lg text-accent" />
        ) : selecting ? (
          <StandardButton text="Cancel" onPress={cancelSelect} className="flex-row items-center px-2" textClassName="text-lg text-accent" />
        ) : (
          <View className="flex-row items-center">
            <StandardButton text="Select" onPress={() => setSelecting(true)} className="flex-row items-center px-2" textClassName="text-lg text-accent" />
            <StandardButton text="Close" onPress={() => navigation.goBack()} className="flex-row items-center px-2" textClassName="text-lg text-accent" />
          </View>
        ),
    });
  }, [navigation, dirName, pathStack.length, selecting, isUploadMode]);

  if (isLoading) {
    return <ActivityIndicator className="flex-1" />;
  }

  if (isError || !data) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">Could not read directory.</Text>
        <Pressable onPress={() => refetch()}>
          <Text className="text-base text-accent">Retry</Text>
        </Pressable>
      </View>
    );
  }

  // In upload mode, show only directories + synthetic action entries.
  const entries: (FsEntry | { _uploadHere: true } | { _createDir: true })[] = isUploadMode
    ? [{ _uploadHere: true as const }, { _createDir: true as const }, ...data.entries.filter((e) => e.type === 'dir')]
    : data.entries;

  const renderUploadHere = () => {
    const uploading = uploadState.status === 'uploading';
    const done = uploadState.status === 'done';
    const error = uploadState.status === 'error';

    let label: string;
    let progress = 0;
    if (uploading) {
      const u = uploadState as Extract<UploadState, { status: 'uploading' }>;
      progress = u.progress;
      label = u.total > 1
        ? `Uploading ${u.fileIndex + 1} of ${u.total}: ${u.fileName} (${Math.round(u.progress * 100)}%)`
        : `Uploading… ${Math.round(u.progress * 100)}%`;
    } else if (done) {
      const d = uploadState as Extract<UploadState, { status: 'done' }>;
      label = d.names.length === 1 ? `Added: ${d.names[0]}` : `Added: ${d.names.length} files`;
    } else if (error) {
      label = (uploadState as Extract<UploadState, { status: 'error' }>).message;
    } else {
      label = 'Upload here';
    }

    return (
      <Pressable
        className="flex-row items-center px-4 py-3 gap-3 border border-hairline border-border rounded-lg mx-3 mt-3 mb-1"
        onPress={handleUploadHere}
        disabled={uploading}
      >
        <FontAwesome
          name={done ? 'check-circle' : error ? 'exclamation-circle' : 'upload'}
          size={18}
          color={done ? '#30d158' : error ? '#ff453a' : accent}
          style={{ width: 20, textAlign: 'center' }}
        />
        <View className="flex-1 gap-1.5">
          <Text className="text-base text-accent">{label}</Text>
          {uploading && (
            <View className="h-[3px] rounded-sm overflow-hidden bg-border">
              <View
                className="h-full bg-accent rounded-sm"
                style={{ width: `${Math.round(progress * 100)}%` as `${number}%` }}
              />
            </View>
          )}
        </View>
        {uploading && <ActivityIndicator size="small" color={accent} />}
      </Pressable>
    );
  };

  const renderCreateDir = () => {
    const prompting = mkdirState.status === 'prompting';
    const creating = mkdirState.status === 'creating';
    const done = mkdirState.status === 'done';
    const error = mkdirState.status === 'error';
    return (
      <View className="border border-hairline border-border rounded-lg mx-3 mb-1 overflow-hidden">
        <Pressable
          className="flex-row items-center px-4 py-3 gap-3"
          onPress={() => { if (!prompting && !creating) setMkdirState({ status: 'prompting' }); setMkdirName(''); }}
          disabled={creating}
        >
          <FontAwesome
            name={done ? 'check-circle' : error ? 'exclamation-circle' : 'folder'}
            size={18}
            color={done ? '#30d158' : error ? '#ff453a' : accent}
            style={{ width: 20, textAlign: 'center' }}
          />
          <Text className="flex-1 text-base text-accent">
            {done ? `Created: ${(mkdirState as { status: 'done'; name: string }).name}`
              : error ? (mkdirState as { status: 'error'; message: string }).message
              : 'Create Subdirectory'}
          </Text>
          {creating && <ActivityIndicator size="small" color={accent} />}
        </Pressable>
        {prompting && (
          <View className="flex-row items-center gap-2 px-3 pb-3">
            <TextInput
              className="flex-1 border border-border rounded-lg px-3 py-2 text-[15px] text-text bg-background"
              value={mkdirName}
              onChangeText={setMkdirName}
              placeholder="Directory name"
              placeholderTextColor={colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={handleCreateDir}
              returnKeyType="done"
            />
            <Pressable
              className={`px-3 py-2 rounded-lg bg-accent items-center${!mkdirName.trim() ? ' opacity-40' : ''}`}
              onPress={handleCreateDir}
              disabled={!mkdirName.trim()}
            >
              <Text className="text-white text-sm font-medium">Create</Text>
            </Pressable>
            <Pressable
              className="px-3 py-2 rounded-lg bg-background-elevated items-center"
              onPress={() => { setMkdirState({ status: 'idle' }); setMkdirName(''); }}
            >
              <Text className="text-text text-sm">Cancel</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  const renderEntry = ({ item }: { item: FsEntry | { _uploadHere: true } | { _createDir: true } }) => {
    if ('_uploadHere' in item) return renderUploadHere();
    if ('_createDir' in item) return renderCreateDir();

    const isDir = item.type === 'dir';
    const isSelectable = isDir || item.is_media;
    const isChecked = selected.has(item.path);
    const addState = singleState[item.path];

    const onPress = () => {
      if (selecting) {
        if (isSelectable) toggleSelect(item.path);
      } else if (isDir) {
        pushPath(item.path);
      } else if (item.is_media && !item.in_library && !addState) {
        handleSingleAdd(item);
      }
    };

    return (
      <Pressable
        className={`flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border${!isSelectable ? ' opacity-40' : ''}`}
        onPress={onPress}
        disabled={!isSelectable && !isDir}
      >
        {selecting && (
          <View
            className={`w-[22px] h-[22px] rounded-[11px] border-2 items-center justify-center${isChecked ? ' bg-accent border-accent' : ' border-border'}`}
          >
            {isChecked && <FontAwesome name="check" size={11} color="#fff" />}
          </View>
        )}
        <FontAwesome
          name={isDir ? 'folder' : item.is_media ? (item.mime?.startsWith('video/') ? 'film' : 'music') : 'file-o'}
          size={18}
          color={isDir ? '#f5a623' : item.is_media ? colors.iconSecondary : colors.iconDisabled}
          style={{ width: 20, textAlign: 'center' }}
        />
        <Text
          className={`flex-1 text-base${!isSelectable ? ' text-text-dim' : ' text-text'}`}
          numberOfLines={1}
        >
          {item.name}
        </Text>
        {!selecting && item.is_media && (
          addState === 'loading' ? (
            <ActivityIndicator size="small" color={colors.iconSecondary} />
          ) : addState === 'done' || item.in_library ? (
            <FontAwesome name="check-circle" size={16} color={addState === 'done' ? '#30d158' : colors.iconSecondary} />
          ) : addState === 'error' ? (
            <FontAwesome name="times" size={16} color="#ff453a" />
          ) : (
            <FontAwesome name="plus" size={16} color={colors.iconSecondary} />
          )
        )}
        {isDir && !selecting && (
          <FontAwesome name="chevron-right" size={13} color={colors.iconDisabled} />
        )}
      </Pressable>
    );
  };

  return (
    <View className="flex-1">
      {resultMessage && (
        <View className="py-2.5 px-4 bg-active-row">
          <Text className="text-sm text-center text-[#30d158]">{resultMessage}</Text>
        </View>
      )}

      <FlatList
        ref={flatListRef}
        data={entries}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => ('_uploadHere' in item ? '__upload__' : '_createDir' in item ? '__createdir__' : item.path)}
        renderItem={renderEntry}
        onContentSizeChange={handleContentSizeChange}
        onScroll={(e) => {
          currentScrollOffset.current = e.nativeEvent.contentOffset.y;
          if (!isRestoringScroll.current && pendingScrollRestore.current !== null) {
            pendingScrollRestore.current = null;
          }
        }}
        scrollEventThrottle={100}
        ListEmptyComponent={
          <View className="flex-1 items-center justify-center gap-3 mt-12">
            <Text className="text-base text-text-secondary">This directory is empty.</Text>
          </View>
        }
      />

      {selecting && (
        <View className="p-4 pb-8 border-t border-hairline border-border gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-text-secondary">{selected.size} selected</Text>
            <View className="flex-row items-center gap-1.5">
              <StandardButton
                text="Select All"
                textClassName="text-sm text-accent"
                onPress={() => {
                  const selectable = (data?.entries ?? [])
                    .filter((e) => e.type === 'dir' || e.is_media)
                    .map((e) => e.path);
                  setSelected(new Set(selectable));
                }}
              />
              <Text className="text-sm text-text-dim">·</Text>
              <StandardButton
                text="Select None"
                textClassName="text-sm text-accent"
                onPress={() => setSelected(new Set())}
              />
            </View>
          </View>
          <Pressable
            className={`bg-accent py-3.5 rounded-[10px] items-center${(selected.size === 0 || batchAdd.isPending) ? ' opacity-40' : ''}`}
            onPress={() => batchAdd.mutate()}
            disabled={selected.size === 0 || batchAdd.isPending}
          >
            {batchAdd.isPending ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text className="text-white text-lg font-semibold">{groupId != null ? 'Add to Group' : 'Add to Library'}</Text>
            )}
          </Pressable>
          {batchAdd.isError && (
            <Text className="text-sm text-center text-danger">Something went wrong. Try again.</Text>
          )}
        </View>
      )}
    </View>
  );
}
