import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { admin, transcode } from '@/lib/api';
import { showConfirm } from '@/lib/alert';
import { DonutChart } from '@/components/DonutChart';
import type { StorageFile, TranscodeQueueItem } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

function formatSettings(file: StorageFile): string {
  const audio = `Audio ${file.audio_stream_index + 1}`;
  const subs = file.subtitle_stream_index != null
    ? `Subs ${file.subtitle_stream_index + 1}`
    : 'No subs';
  const quality = file.quality.charAt(0).toUpperCase() + file.quality.slice(1);
  const res = file.max_resolution != null ? `${file.max_resolution}p` : 'Full res';
  return [audio, subs, quality, res].join('  ·  ');
}

function itemLabel(item: TranscodeQueueItem): string {
  return item.media_title ?? item.media_path.split('/').pop() ?? String(item.media_file_id);
}

// ─── Files tab ────────────────────────────────────────────────────────────────

function FilesTab() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin', 'storage'],
    queryFn: () => admin.getStorage(),
  });

  const deleteSingle = useMutation({
    mutationFn: (jobId: number) => admin.deleteStorageJob(jobId),
    onMutate: (jobId) => setDeletingId(jobId),
    onSettled: () => {
      setDeletingId(null);
      queryClient.invalidateQueries({ queryKey: ['admin', 'storage'] });
    },
  });

  const deleteAll = useMutation({
    mutationFn: () => admin.deleteAllStorage(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'storage'] }),
  });

  const confirmDeleteAll = () => {
    if (!data || data.files.length === 0) return;
    showConfirm(
      'Remove All Transcoded Files',
      `Permanently delete ${data.files.length} file${data.files.length !== 1 ? 's' : ''} (${formatBytes(data.total_bytes)})?`,
      () => deleteAll.mutate(),
      'Remove All',
      () => {}
    );
  };

  const confirmDeleteOne = (file: StorageFile) => {
    showConfirm(
      'Remove Transcoded File',
      `Remove "${file.title}" (${formatBytes(file.size_bytes)})?`,
      () => deleteSingle.mutate(file.job_id),
      'Remove',
      () => {}
    );
  };

  if (isLoading) return <View className="flex-1 items-center justify-center"><ActivityIndicator color={accent} size="large" /></View>;

  if (isError || !data) {
    return (
      <View className="flex-1 items-center justify-center gap-4">
        <Text className="text-base text-danger">Failed to load storage info.</Text>
        <Pressable className="px-5 py-2.5 rounded-lg bg-background-elevated" onPress={() => refetch()}>
          <Text className="text-base text-text">Retry</Text>
        </Pressable>
      </View>
    );
  }

  const isMutating = deleteAll.isPending || deleteSingle.isPending;

  return (
    <View className="flex-1">
      <View className="flex-row mx-4 mt-5 mb-2 rounded-xl p-4 bg-background-secondary">
        <View className="flex-1 items-center gap-1">
          <Text className="text-[18px] font-semibold text-text">{data.files.length}</Text>
          <Text className="text-2xs text-center text-text-secondary">Transcoded files</Text>
        </View>
        <View className="w-px my-[2px] bg-border" />
        <View className="flex-1 items-center gap-1">
          <Text className="text-[18px] font-semibold text-text">{formatBytes(data.total_bytes)}</Text>
          <Text className="text-2xs text-center text-text-secondary">Used by transcodes</Text>
        </View>
        {data.available_bytes != null && (
          <>
            <View className="w-px my-[2px] bg-border" />
            <View className="flex-1 items-center gap-1">
              <Text className="text-[18px] font-semibold text-text">{formatBytes(data.available_bytes)}</Text>
              <Text className="text-2xs text-center text-text-secondary">Free space</Text>
            </View>
          </>
        )}
      </View>

      {data.files.length === 0 ? (
        <View className="flex-1 items-center justify-center gap-3">
          <FontAwesome name="check-circle" size={40} color="#30d158" />
          <Text className="text-lg text-text-secondary">No transcoded files</Text>
        </View>
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ paddingVertical: 8 }}>
          {data.files.map(file => (
            <View key={file.job_id} className="flex-row items-center px-4 py-3 gap-3 border-b border-hairline border-border">
              <View className="flex-1 gap-[3px]">
                <Text className="text-base font-medium text-text" numberOfLines={1}>
                  {file.title}
                </Text>
                <Text className="text-2xs text-text-secondary" numberOfLines={1}>
                  Source: {file.source_path}
                </Text>
                <Text className="text-2xs text-text-secondary" numberOfLines={1}>
                  Output: {file.output_path ?? '—'}{!file.file_exists ? ' (missing)' : ''}
                </Text>
                <Text className="text-2xs mt-[2px] text-text-dim">
                  {formatSettings(file)}{'  ·  '}{formatBytes(file.size_bytes)}{'  ·  '}{formatDate(file.created_at)}
                </Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Pressable
                  onPress={() => router.push(`/library/item/${file.media_file_id}`)}
                  hitSlop={8}
                  className="p-[6px]"
                >
                  <FontAwesome name="arrow-right" size={14} color={accent} />
                </Pressable>
                <Pressable
                  onPress={() => confirmDeleteOne(file)}
                  hitSlop={8}
                  className="p-[6px]"
                  disabled={isMutating || deletingId === file.job_id}
                >
                  <FontAwesome
                    name="trash"
                    size={16}
                    color={(isMutating || deletingId === file.job_id) ? colors.iconDisabled : '#ff453a'}
                  />
                </Pressable>
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      {data.files.length > 0 && (
        <View className="p-4 pb-8 border-t border-hairline border-border">
          <Pressable
            className={`bg-[#ff3b30] rounded-[10px] py-[14px] items-center${isMutating ? ' opacity-50' : ''}`}
            onPress={confirmDeleteAll}
            disabled={isMutating}
          >
            {deleteAll.isPending
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text className="text-white text-lg font-semibold">Remove All Transcoded Files</Text>}
          </Pressable>
        </View>
      )}
    </View>
  );
}

// ─── Queue tab ────────────────────────────────────────────────────────────────

function QueueTab() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  const { data: queue = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['transcode', 'queue'],
    queryFn: () => transcode.listQueue(),
    refetchInterval: 3000,
  });

  const cancelJob = useMutation({
    mutationFn: (jobId: number) => transcode.cancelJob(jobId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['transcode', 'queue'] }),
  });

  const prioritize = useMutation({
    mutationFn: (jobId: number) => transcode.prioritizeJob(jobId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['transcode', 'queue'] }),
  });

  const reorder = useMutation({
    mutationFn: (ordered_ids: number[]) => transcode.reorderQueue(ordered_ids),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['transcode', 'queue'] }),
  });

  const confirmCancel = (item: TranscodeQueueItem) => {
    showConfirm(
      item.status === 'running' ? 'Cancel Transcode' : 'Remove from Queue',
      `"${itemLabel(item)}" — ${item.status === 'running' ? 'Stop the current transcode?' : 'Remove this item from the queue?'}`,
      () => cancelJob.mutate(item.id),
      item.status === 'running' ? 'Cancel Transcode' : 'Remove',
      () => {}
    );
  };

  const pendingItems = queue.filter(q => q.status === 'pending');

  const dragProps = (item: TranscodeQueueItem) => {
    if (item.status !== 'pending') return {};
    return {
      draggable: true,
      onDragStart: (e: any) => { e.stopPropagation(); setDraggedId(item.id); },
      onDragEnter: (e: any) => { e.preventDefault(); e.stopPropagation(); if (draggedId !== null && draggedId !== item.id) setDragOverId(item.id); },
      onDragOver: (e: any) => { e.preventDefault(); e.stopPropagation(); },
      onDragLeave: (e: any) => { if (!e.currentTarget.contains?.(e.relatedTarget)) setDragOverId(prev => prev === item.id ? null : prev); },
      onDrop: (e: any) => {
        e.preventDefault(); e.stopPropagation();
        if (draggedId !== null && draggedId !== item.id) {
          const pending = pendingItems.map(p => p.id);
          const fromIdx = pending.indexOf(draggedId);
          const toIdx = pending.indexOf(item.id);
          if (fromIdx !== -1 && toIdx !== -1) {
            const reordered = [...pending];
            reordered.splice(fromIdx, 1);
            reordered.splice(toIdx, 0, draggedId);
            reorder.mutate(reordered);
          }
        }
        setDraggedId(null); setDragOverId(null);
      },
      onDragEnd: () => { setDraggedId(null); setDragOverId(null); },
    } as any;
  };

  if (isLoading) return <View className="flex-1 items-center justify-center"><ActivityIndicator color={accent} size="large" /></View>;

  if (isError) {
    return (
      <View className="flex-1 items-center justify-center gap-4">
        <Text className="text-base text-danger">Failed to load queue.</Text>
        <Pressable className="px-5 py-2.5 rounded-lg bg-background-elevated" onPress={() => refetch()}>
          <Text className="text-base text-text">Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (queue.length === 0) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <FontAwesome name="check-circle" size={40} color="#30d158" />
        <Text className="text-lg text-text-secondary">Queue is empty</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingVertical: 8 }}>
      {queue.map(item => {
        const isRunning = item.status === 'running';
        const isDragOver = dragOverId === item.id && draggedId !== item.id;
        return (
          <View
            key={item.id}
            className={`flex-row items-center py-3 px-3 gap-2 border-b border-hairline border-border${isDragOver ? ' bg-[rgba(10,132,255,0.12)]' : ''}`}
            {...dragProps(item)}
          >
            <View className="w-5 items-center">
              {!isRunning && (
                <FontAwesome name="bars" size={14} color={colors.iconDisabled} />
              )}
            </View>

            <View className="flex-1 gap-[6px]">
              <View className="flex-row items-center gap-[6px]">
                {isRunning && <View className="w-[7px] h-[7px] rounded-[4px] bg-[#30d158]" />}
                <Text className="flex-1 text-sm font-medium text-text" numberOfLines={1}>
                  {itemLabel(item)}
                </Text>
              </View>

              {isRunning ? (
                <View className="flex-row items-center gap-2">
                  <View className="flex-1 h-1 rounded-sm overflow-hidden bg-background-elevated">
                    <View className="h-full bg-accent rounded-sm" style={{ width: `${Math.round(item.progress * 100)}%` as any }} />
                  </View>
                  <Text className="text-xs w-8 text-right text-text-secondary">{Math.round(item.progress * 100)}%</Text>
                </View>
              ) : (
                <Text className="text-xs text-text-dim">Pending</Text>
              )}
            </View>

            <View className="flex-row items-center gap-1">
              <Pressable
                onPress={() => router.push(`/library/item/${item.media_file_id}`)}
                hitSlop={8}
                className="p-[6px]"
              >
                <FontAwesome name="arrow-right" size={14} color={accent} />
              </Pressable>
              {!isRunning && (
                <Pressable
                  onPress={() => prioritize.mutate(item.id)}
                  hitSlop={8}
                  className="p-[6px]"
                  disabled={prioritize.isPending}
                >
                  <FontAwesome name="arrow-up" size={15} color={accent} />
                </Pressable>
              )}
              <Pressable
                onPress={() => confirmCancel(item)}
                hitSlop={8}
                className="p-[6px]"
                disabled={cancelJob.isPending}
              >
                <FontAwesome name="times" size={16} color="#ff453a" />
              </Pressable>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

// ─── Usage tab ────────────────────────────────────────────────────────────────

function UsageRow({ icon, label, bytes, accent: isAccent }: {
  icon: string;
  label: string;
  bytes: number;
  accent?: boolean;
}) {
  return (
    <View className={`flex-row items-center gap-3 px-4 py-3.5${isAccent ? ' border-t border-hairline border-border' : ''}`}>
      <FontAwesome name={icon as any} size={15} color={isAccent ? '#0a84ff' : undefined} style={{ width: 18, textAlign: 'center', opacity: isAccent ? 1 : 0.55 }} />
      <Text className={`flex-1 text-base${isAccent ? ' font-semibold text-text' : ' text-text'}`}>{label}</Text>
      <Text className={`text-base${isAccent ? ' font-semibold text-text' : ' text-text-secondary'}`}>{formatBytes(bytes)}</Text>
    </View>
  );
}

function UsageTab() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin', 'disk-usage'],
    queryFn: () => admin.getDiskUsage(),
  });

  if (isLoading) return <View className="flex-1 items-center justify-center"><ActivityIndicator color={accent} size="large" /></View>;

  if (isError || !data) {
    return (
      <View className="flex-1 items-center justify-center gap-4">
        <Text className="text-base text-danger">Failed to load disk usage.</Text>
        <Pressable className="px-5 py-2.5 rounded-lg bg-background-elevated" onPress={() => refetch()}>
          <Text className="text-base text-text">Retry</Text>
        </Pressable>
      </View>
    );
  }

  const chartSlices = [
    { label: 'Audio files',       bytes: data.audio_bytes ?? 0,     color: '#0a84ff' },
    { label: 'Video files',       bytes: data.video_bytes ?? 0,     color: '#5e5ce6' },
    { label: 'Transcoded files',  bytes: data.transcode_bytes,      color: '#ff9f0a' },
    { label: 'Cover art',         bytes: data.cover_art_bytes,      color: '#30d158' },
    { label: 'Database',          bytes: data.db_bytes,             color: '#636366' },
  ];

  return (
    <ScrollView className="flex-1" contentContainerStyle={{ paddingTop: 20, paddingBottom: 32, gap: 20 }}>
      <View className="mx-4 items-center px-6 py-6 rounded-xl bg-background-secondary border border-border">
        <DonutChart slices={chartSlices} size={200} />
      </View>

      <View className="mx-4 rounded-xl overflow-hidden bg-background-secondary border border-border">
        <UsageRow icon="headphones"  label="Audio files"      bytes={data.audio_bytes ?? 0} />
        <UsageRow icon="film"        label="Video files"      bytes={data.video_bytes ?? 0} />
        <UsageRow icon="scissors"    label="Transcoded files" bytes={data.transcode_bytes} />
        <UsageRow icon="image"       label="Cover art"        bytes={data.cover_art_bytes} />
        <UsageRow icon="database"    label="Database"         bytes={data.db_bytes} />
        <UsageRow icon="hdd-o"       label="Total"            bytes={data.total_bytes} accent />
      </View>

      {data.available_bytes != null && (
        <View className="mx-4 flex-row items-center gap-3 px-4 py-3.5 rounded-xl bg-background-secondary border border-border">
          <FontAwesome name="hdd-o" size={15} style={{ width: 18, textAlign: 'center', opacity: 0.55 }} />
          <Text className="flex-1 text-base text-text">Available on Disk</Text>
          <Text className="text-base text-text-secondary">{formatBytes(data.available_bytes)}</Text>
        </View>
      )}
    </ScrollView>
  );
}

// ─── Root screen ──────────────────────────────────────────────────────────────

type Tab = 'usage' | 'files' | 'queue';

const TAB_LABELS: Record<Tab, string> = { usage: 'Usage', queue: 'Transcoding Queue', files: 'Transcoded Files' };

export default function AdminStorageScreen() {
  const [tab, setTab] = useState<Tab>('usage');

  return (
    <View className="flex-1">
      <View className="flex-row px-4 py-2.5 gap-2 border-b border-hairline border-border">
        {(['usage', 'queue', 'files'] as const).map(t => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            className={`px-4 py-[5px] rounded-xl${tab === t ? ' bg-accent' : ' bg-background-elevated'}`}
          >
            <Text className={`text-sm${tab === t ? ' text-white font-semibold' : ' text-text-secondary'}`}>
              {TAB_LABELS[t]}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'usage' ? <UsageTab /> : tab === 'files' ? <FilesTab /> : <QueueTab />}
    </View>
  );
}
