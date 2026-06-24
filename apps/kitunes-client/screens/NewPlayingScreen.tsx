import FontAwesome from '@expo/vector-icons/FontAwesome';
import { CoverArt } from '@/components/CoverArt';
import { PlaybackControls } from '@/components/PlaybackControls';
import StandardButton from '@/components/StandardButton';
import { TimingEditor } from '@/components/TimingEditor';
import type { EditLine } from '@/components/TimingEditor';
import { chapters as chaptersApi, hls, library, stream, transcode } from '@/lib/api';
import { TrackSwitcher } from '@/components/TrackSwitcher';
import * as VideoPlayerLib from '@/lib/videoPlayer';
import { usePlaybackStore } from '@/store/playbackStore';
import { useUiStore } from '@/store/uiStore';
import { VideoPlayer } from '@/components/VideoPlayer';
import type { LyricLine } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { displayTitle } from '@/lib/displayTitle';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accent } from '@/lib/tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

const QUEUE_MIN = 44;
const QUEUE_DEFAULT = 200;
const CHAPTERS_PANEL_HEIGHT = 180;

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const ss = String(s % 60).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
const KARAOKE_LINE_HEIGHT = 40;
const COMPACT_THRESHOLD = 300;
const UPPER_MIN = 200;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getActiveIndex(lines: LyricLine[], positionMs: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].start_ms <= positionMs) idx = i;
    else break;
  }
  return idx;
}

// ─── Karaoke view ─────────────────────────────────────────────────────────────

function KaraokeView({ lines, positionMs }: { lines: LyricLine[]; positionMs: number }) {
  const colors = useColors();
  const seekTo = usePlaybackStore((s) => s.seekTo);
  const listRef = useRef<FlatList>(null);
  const activeIndex = useMemo(() => getActiveIndex(lines, positionMs), [lines, positionMs]);

  useEffect(() => {
    if (activeIndex >= 0 && lines.length > 0) {
      listRef.current?.scrollToIndex({
        index: activeIndex,
        animated: true,
        viewPosition: 0.35,
      });
    }
  }, [activeIndex]);

  return (
    <FlatList
      ref={listRef}
      data={lines}
      keyExtractor={(_, i) => String(i)}
      style={{ flex: 1, width: '100%' }}
      contentContainerStyle={{ paddingVertical: 60 }}
      showsVerticalScrollIndicator={false}
      getItemLayout={(_, index) => ({
        length: KARAOKE_LINE_HEIGHT,
        offset: KARAOKE_LINE_HEIGHT * index,
        index,
      })}
      onScrollToIndexFailed={({ index }) => {
        setTimeout(() => {
          listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.35 });
        }, 100);
      }}
      renderItem={({ item, index }) => {
        const dist = index - activeIndex;
        const isCurrent = dist === 0 && activeIndex >= 0;
        const opacity = isCurrent ? 1 : Math.max(0.25, 1 - Math.abs(dist) * 0.18);
        return (
          <Pressable
            className="justify-center"
            style={{ height: KARAOKE_LINE_HEIGHT }}
            onPress={() => seekTo(item.start_ms)}
          >
            <Text
              style={[
                { fontSize: 15, textAlign: 'center', lineHeight: 20, color: colors.textSecondary },
                isCurrent && { color: colors.text, fontSize: 18, fontWeight: '600' },
                { opacity },
              ]}
              numberOfLines={2}
            >
              {item.text}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function NowPlayingScreen() {
  const colors = useColors();
  const { queue, currentIndex, status, position, jumpTo, seekTo } = usePlaybackStore();
  const { nowPlayingVisible } = useUiStore();
  const current = queue[currentIndex];
  const listRef = useRef<FlatList>(null);
  const queryClient = useQueryClient();

  const [queueHeight, setQueueHeight] = useState(QUEUE_DEFAULT);
  const [containerHeight, setContainerHeight] = useState(0);
  const collapsed = queueHeight <= QUEUE_MIN;
  const isCompact = containerHeight > 0 && (containerHeight - queueHeight) < COMPACT_THRESHOLD;
  const didDragRef = useRef(false);

  useEffect(() => {
    if (containerHeight > 0) {
      const maxQ = Math.max(QUEUE_MIN, containerHeight - UPPER_MIN);
      setQueueHeight((h) => Math.min(h, maxQ));
    }
  }, [containerHeight]);
  const [showLyrics, setShowLyrics] = useState(false);
  const [editingTiming, setEditingTiming] = useState(false);
  const [showChapters, setShowChapters] = useState(false);

  const isAudio = current?.type === 'audio';

  type HlsTrackState = {
    manifestUrl: string;
    audioIndex: number | null;
    subtitleIndex: number | null;
    burnSubtitleIndex: number | null;
    subtitleStreamIndices: number[];
    sessionStartTime: number;
  };
  const [hlsTrackState, setHlsTrackState] = useState<HlsTrackState | null>(null);

  const isHlsVideo = current?.type === 'video' && !!(hlsTrackState?.manifestUrl ?? current._playbackUrl)?.endsWith('.m3u8');
  const hlsStartPosition = hlsTrackState?.sessionStartTime ?? 0;
  const [switchingAudio, setSwitchingAudio] = useState(false);
  const [switchingBurnSubtitle, setSwitchingBurnSubtitle] = useState(false);
  const [autoHlsStarting, setAutoHlsStarting] = useState(false);
  const [autoHlsError, setAutoHlsError] = useState<string | null>(null);

  const effectiveManifestUrl = hlsTrackState?.manifestUrl ?? current?._playbackUrl;
  const effectiveAudioIndex: number | null = hlsTrackState !== null
    ? hlsTrackState.audioIndex
    : (current?._audioStreamIndex ?? null);
  const effectiveBurnSubtitleIndex: number | null = hlsTrackState !== null
    ? hlsTrackState.burnSubtitleIndex
    : (current?._burnSubtitleIndex ?? null);
  // No VTT overlay when a subtitle is burned into the video.
  const effectiveSubtitleIndex: number | null = effectiveBurnSubtitleIndex !== null
    ? null
    : (hlsTrackState !== null
      ? hlsTrackState.subtitleIndex
      : (current?._subtitleStreamIndex ?? null));
  const hlsSessionId = effectiveManifestUrl?.match(/\/hls\/([0-9a-f-]{36})\/index\.m3u8/)?.[1] ?? null;
  const hlsSessionIdRef = useRef<string | null>(null);
  hlsSessionIdRef.current = hlsSessionId;
  const intendedTrackRef = useRef({ audioIndex: effectiveAudioIndex, burnSubtitleIndex: effectiveBurnSubtitleIndex });
  useEffect(() => {
    intendedTrackRef.current = { audioIndex: effectiveAudioIndex, burnSubtitleIndex: effectiveBurnSubtitleIndex };
  }, [effectiveAudioIndex, effectiveBurnSubtitleIndex]);
  const effectiveSubtitleStreamIndices: number[] = hlsTrackState !== null
    ? hlsTrackState.subtitleStreamIndices
    : (current?._subtitleStreamIndices ?? []);
  const effectiveSubtitleUrl = (hlsSessionId && effectiveSubtitleIndex !== null)
    ? hls.subtitleUrl(hlsSessionId, effectiveSubtitleIndex)
    : undefined;

  const streamsQuery = useQuery({
    queryKey: ['streams', current?.id],
    queryFn: () => transcode.getStreams(current!.id),
    enabled: isHlsVideo,
  });

  const chaptersQuery = useQuery({
    queryKey: ['chapters', current?.id],
    queryFn: () => chaptersApi.list(current!.id),
    enabled: current?.type === 'video',
  });
  const chapterList = chaptersQuery.data ?? [];
  const hasChapters = chapterList.length > 0;

  const switchAudio = async (newAudioStreamIndex: number) => {
    if (!current || !effectiveManifestUrl) return;
    intendedTrackRef.current = { audioIndex: newAudioStreamIndex, burnSubtitleIndex: effectiveBurnSubtitleIndex };
    const savedTime = VideoPlayerLib.getCurrentTime();
    setSwitchingAudio(true);
    try {
      const oldSessionId = effectiveManifestUrl.match(/\/hls\/([0-9a-f-]{36})\/index\.m3u8/)?.[1];
      if (oldSessionId) await hls.stop(oldSessionId).catch(() => {});
      const result = await hls.start(current.id, {
        audio_stream_index: newAudioStreamIndex,
        max_resolution: current._maxResolution ?? null,
        burn_subtitle_index: effectiveBurnSubtitleIndex,
        start_time: savedTime > 0 ? savedTime : null,
      });
      const newManifestUrl = hls.manifestUrl(result.session_id);
      const keepSubtitle = effectiveSubtitleIndex !== null &&
        result.subtitle_stream_indices.includes(effectiveSubtitleIndex);
      setHlsTrackState({
        manifestUrl: newManifestUrl,
        audioIndex: newAudioStreamIndex,
        subtitleIndex: keepSubtitle ? effectiveSubtitleIndex : null,
        burnSubtitleIndex: effectiveBurnSubtitleIndex,
        subtitleStreamIndices: result.subtitle_stream_indices,
        sessionStartTime: savedTime,
      });
    } finally {
      setSwitchingAudio(false);
    }
  };

  const switchSubtitle = (newIndex: number | null) => {
    setHlsTrackState((prev) => ({
      manifestUrl: prev?.manifestUrl ?? current!._playbackUrl!,
      audioIndex: prev !== null ? prev.audioIndex : (current?._audioStreamIndex ?? null),
      subtitleIndex: newIndex,
      burnSubtitleIndex: null, // selecting a VTT track clears any burn-in
      subtitleStreamIndices: prev?.subtitleStreamIndices ?? (current?._subtitleStreamIndices ?? []),
      sessionStartTime: prev?.sessionStartTime ?? 0,
    }));
  };

  const switchBurnSubtitle = async (newIndex: number | null) => {
    if (!current || !effectiveManifestUrl) return;
    intendedTrackRef.current = { audioIndex: effectiveAudioIndex, burnSubtitleIndex: newIndex };
    const savedTime = VideoPlayerLib.getCurrentTime();
    setSwitchingBurnSubtitle(true);
    try {
      const oldSessionId = effectiveManifestUrl.match(/\/hls\/([0-9a-f-]{36})\/index\.m3u8/)?.[1];
      if (oldSessionId) await hls.stop(oldSessionId).catch(() => {});
      const result = await hls.start(current.id, {
        audio_stream_index: effectiveAudioIndex,
        max_resolution: current._maxResolution ?? null,
        burn_subtitle_index: newIndex,
        start_time: savedTime > 0 ? savedTime : null,
      });
      const newManifestUrl = hls.manifestUrl(result.session_id);
      setHlsTrackState({
        manifestUrl: newManifestUrl,
        audioIndex: effectiveAudioIndex,
        subtitleIndex: null, // burned-in subtitle supersedes any VTT track
        burnSubtitleIndex: newIndex,
        subtitleStreamIndices: result.subtitle_stream_indices,
        sessionStartTime: savedTime,
      });
    } finally {
      setSwitchingBurnSubtitle(false);
    }
  };

  const handleHlsError = useCallback(async () => {
    if (!current) return;
    const { audioIndex, burnSubtitleIndex } = intendedTrackRef.current;
    const savedTime = VideoPlayerLib.getCurrentTime();
    const oldSessionId = effectiveManifestUrl?.match(/\/hls\/([0-9a-f-]{36})\/index\.m3u8/)?.[1];
    if (oldSessionId) hls.stop(oldSessionId).catch(() => {});
    try {
      const result = await hls.start(current.id, {
        max_resolution: current._maxResolution ?? null,
        audio_stream_index: audioIndex,
        burn_subtitle_index: burnSubtitleIndex,
        start_time: savedTime > 0 ? savedTime : null,
      });
      const newManifestUrl = hls.manifestUrl(result.session_id);
      setHlsTrackState({
        manifestUrl: newManifestUrl,
        audioIndex,
        subtitleIndex: result.subtitle_stream_indices.includes(effectiveSubtitleIndex ?? -1)
          ? effectiveSubtitleIndex
          : null,
        burnSubtitleIndex,
        subtitleStreamIndices: result.subtitle_stream_indices,
        sessionStartTime: savedTime,
      });
    } catch { /* leave the error state for the user to handle manually */ }
  }, [current, effectiveManifestUrl, effectiveSubtitleIndex]);

  const lyricsQuery = useQuery({
    queryKey: ['lyrics', current?.id],
    queryFn: () => library.getLyrics(current!.id),
    enabled: isAudio,
  });

  const timedLyricsQuery = useQuery({
    queryKey: ['timed-lyrics', current?.id],
    queryFn: () => library.getTimedLyrics(current!.id),
    enabled: isAudio,
  });

  const saveTimedLyrics = useMutation({
    mutationFn: (lines: LyricLine[] | null) => library.updateTimedLyrics(current!.id, lines),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['timed-lyrics', current?.id] });
      setEditingTiming(false);
    },
  });

  const importTimedLyrics = useMutation({
    mutationFn: () => library.importTimedLyrics(current!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['timed-lyrics', current?.id] });
    },
  });

  const timedLines = timedLyricsQuery.data?.lines ?? null;
  const plainLyrics = lyricsQuery.data?.lyrics ?? null;
  const hasTimedLyrics = !!timedLines && timedLines.length > 0;
  const hasPlainLyrics = !!plainLyrics;

  useEffect(() => {
    return () => {
      const id = hlsSessionIdRef.current;
      if (id) hls.stop(id).catch(() => {});
    };
  }, [current?.id]);

  useEffect(() => {
    setShowLyrics(false);
    setEditingTiming(false);
    setShowChapters(false);
    setHlsTrackState(null);
    setSwitchingAudio(false);
    setSwitchingBurnSubtitle(false);
    setAutoHlsStarting(false);
    setAutoHlsError(null);
  }, [current?.id]);

  useEffect(() => {
    if (current?.type !== 'video' || current._playbackUrl) return;
    let cancelled = false;
    setAutoHlsStarting(true);
    setAutoHlsError(null);
    hls.start(current.id, {})
      .then((result) => {
        if (cancelled) {
          hls.stop(result.session_id).catch(() => {});
          return;
        }
        const manifestUrl = hls.manifestUrl(result.session_id);
        setHlsTrackState({
          manifestUrl,
          audioIndex: null,
          subtitleIndex: null,
          burnSubtitleIndex: null,
          subtitleStreamIndices: result.subtitle_stream_indices,
          sessionStartTime: 0,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setAutoHlsError(err instanceof Error ? err.message : 'Failed to start stream');
      })
      .finally(() => {
        if (!cancelled) setAutoHlsStarting(false);
      });
    return () => { cancelled = true; };
  }, [current?.id, current?.type, current?._playbackUrl]);

  useEffect(() => {
    if (nowPlayingVisible && queue.length > 1) {
      listRef.current?.scrollToIndex({
        index: currentIndex,
        animated: true,
        viewPosition: 0.3,
      });
    }
  }, [nowPlayingVisible, currentIndex]);

  const buildEditLines = (): EditLine[] => {
    if (hasTimedLyrics) {
      return timedLines!.map((l) => ({ text: l.text, start_ms: l.start_ms }));
    }
    if (hasPlainLyrics) {
      return plainLyrics!.split('\n').filter((l) => l.trim()).map((text) => ({ text, start_ms: null }));
    }
    return [];
  };

  const handleDividerMouseDown = (e: any) => {
    if (Platform.OS !== 'web') return;
    e.preventDefault();
    didDragRef.current = false;
    const startY: number = e.clientY;
    const startHeight = queueHeight;
    const maxQ = containerHeight > 0 ? Math.max(QUEUE_MIN, containerHeight - UPPER_MIN) : QUEUE_DEFAULT * 2;
    const onMove = (ev: MouseEvent) => {
      didDragRef.current = true;
      setQueueHeight(Math.max(QUEUE_MIN, Math.min(maxQ, startHeight + startY - ev.clientY)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleCollapsed = () => {
    if (didDragRef.current) { didDragRef.current = false; return; }
    setQueueHeight((h) => (h <= QUEUE_MIN ? QUEUE_DEFAULT : QUEUE_MIN));
  };

  if (!current || status === 'idle') {
    return (
      <View className="flex-1 items-center justify-center gap-2">
        <Text className="text-[17px] font-semibold text-text">Nothing playing.</Text>
        <Text className="text-[14px] text-text-secondary">Play something from Library or Playlists.</Text>
      </View>
    );
  }

  const showQueue = queue.length > 1;

  const lyricsControls = isAudio && !editingTiming ? (
    <View className="flex-row items-center gap-2 mt-2">
      <Pressable
        className={`flex-row items-center gap-[5px] px-3 py-[5px] rounded-xl${showLyrics ? ' bg-accent' : ' bg-background-elevated'}`}
        onPress={() => setShowLyrics((v) => !v)}
        hitSlop={8}
      >
        <FontAwesome name="align-left" size={13} color={showLyrics ? '#fff' : colors.textSecondary} />
        <Text className={`text-xs font-semibold${showLyrics ? ' text-white' : ' text-text-secondary'}`}>
          Lyrics
        </Text>
      </Pressable>
      {showLyrics && (
        <Pressable
          className="px-3 py-[5px] rounded-xl bg-background-elevated"
          onPress={() => setEditingTiming(true)}
          hitSlop={8}
        >
          <Text className="text-xs font-semibold text-text-secondary">
            {hasTimedLyrics ? 'Edit Timing' : 'Add Timing'}
          </Text>
        </Pressable>
      )}
    </View>
  ) : null;

  return (
    <View className="flex-1" onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}>
      {current.type === 'audio' ? (
        <View className="flex-1 items-center justify-center px-6 gap-2 overflow-hidden">
          {isCompact ? (
            <View className="flex-row items-center gap-3 w-full px-2">
              <CoverArt id={current.id} size={48} />
              <View className="flex-1 gap-0.5">
                <Text className="text-base font-bold text-text" numberOfLines={1}>
                  {displayTitle(current)}
                </Text>
                {current.artist ? (
                  <Text className="text-sm text-text-secondary" numberOfLines={1}>
                    {current.artist}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : editingTiming ? (
            <TimingEditor
              initialLines={buildEditLines()}
              positionMs={position}
              onSave={(lines) => saveTimedLyrics.mutate(lines.length > 0 ? lines : null)}
              onCancel={() => setEditingTiming(false)}
            />
          ) : showLyrics ? (
            hasTimedLyrics ? (
              <KaraokeView lines={timedLines!} positionMs={position} />
            ) : hasPlainLyrics ? (
              <ScrollView
                style={{ flex: 1, width: '100%' }}
                contentContainerStyle={{ paddingHorizontal: 4, paddingVertical: 16 }}
                showsVerticalScrollIndicator={false}
              >
                <Text className="text-[15px] leading-6 text-text" selectable>{plainLyrics}</Text>
              </ScrollView>
            ) : (
              <View className="flex-1 items-center justify-center gap-3">
                <Text className="text-[15px] italic text-text-dim">No lyrics saved for this track.</Text>
                <StandardButton
                  icon={importTimedLyrics.isPending
                    ? undefined
                    : { name: 'download', size: 14, color: colors.accent }}
                  text={importTimedLyrics.isPending ? 'Searching…' : importTimedLyrics.data?.found === false ? 'Not found on LRCLIB' : 'Get lyrics from LRCLIB'}
                  onPress={() => importTimedLyrics.mutate()}
                  disabled={importTimedLyrics.isPending}
                />
              </View>
            )
          ) : (
            <>
              <CoverArt id={current.id} size={260} className="mb-4" />
              <Text className="text-2xl font-bold text-center text-text" numberOfLines={2}>
                {displayTitle(current)}
              </Text>
              {current.artist ? (
                <Text className="text-base text-center text-text-secondary" numberOfLines={1}>{current.artist}</Text>
              ) : null}
              {current.album ? (
                <Text className="text-sm text-center text-text-dim" numberOfLines={1}>{current.album}</Text>
              ) : null}
            </>
          )}
          {!isCompact && lyricsControls}
        </View>
      ) : (
        <View className="flex-1">
          {autoHlsStarting ? (
            <View className="flex-1 bg-black items-center justify-center">
              <ActivityIndicator color="white" />
            </View>
          ) : autoHlsError ? (
            <View className="flex-1 bg-black items-center justify-center px-8 gap-2">
              <Text className="text-white text-base font-semibold text-center">Failed to start stream</Text>
              <Text className="text-[#888] text-sm text-center">{autoHlsError}</Text>
            </View>
          ) : (
            <VideoPlayer
              url={effectiveManifestUrl ?? stream.url(current.id)}
              subtitleUrl={effectiveSubtitleUrl}
              startPosition={hlsStartPosition}
              onHlsError={isHlsVideo ? handleHlsError : undefined}
            />
          )}
          {isHlsVideo && (streamsQuery.isPending ? (
            <View className="px-4 py-2">
              <ActivityIndicator size="small" color={accent} />
            </View>
          ) : streamsQuery.isError ? (
            <View className="px-4 py-2">
              <Text className="text-xs text-text-secondary">Could not load track info</Text>
            </View>
          ) : streamsQuery.data ? (
            <TrackSwitcher
              audioTracks={streamsQuery.data.audio}
              subtitleTracks={streamsQuery.data.subtitle.filter((t) => effectiveSubtitleStreamIndices.includes(t.stream_index))}
              imageSubs={streamsQuery.data.subtitle.filter((t) => !effectiveSubtitleStreamIndices.includes(t.stream_index))}
              activeAudioIndex={effectiveAudioIndex}
              activeSubtitleIndex={effectiveSubtitleIndex}
              activeBurnSubtitleIndex={effectiveBurnSubtitleIndex}
              onSwitchAudio={switchAudio}
              onSwitchSubtitle={switchSubtitle}
              onSwitchBurnSubtitle={switchBurnSubtitle}
              switchingAudio={switchingAudio}
              switchingBurnSubtitle={switchingBurnSubtitle}
            />
          ) : null)}
          {hasChapters && (
            <View className="flex-row items-center px-3 py-1.5 gap-2">
              <Pressable
                className={`flex-row items-center gap-[5px] px-3 py-[5px] rounded-xl${showChapters ? ' bg-accent' : ' bg-background-elevated'}`}
                onPress={() => setShowChapters((v) => !v)}
              >
                <FontAwesome name="list-ul" size={11} color={showChapters ? '#fff' : colors.textSecondary} />
                <Text className={`text-xs font-semibold${showChapters ? ' text-white' : ' text-text-secondary'}`}>
                  Chapters
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      )}

      <PlaybackControls hlsSessionId={hlsSessionId} />

      {current.type === 'video' && hasChapters && showChapters && (
        <View
          className="border-t border-border overflow-hidden shrink-0"
          style={{ height: CHAPTERS_PANEL_HEIGHT }}
        >
          <FlatList
            data={chapterList}
            keyExtractor={(item) => String(item.chapter_index)}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ padding: 12, gap: 10 }}
            renderItem={({ item }) => (
              <Pressable
                className="w-[130px] rounded-lg overflow-hidden gap-1 pb-2 bg-background-secondary"
                onPress={() => seekTo(item.start_ms)}
              >
                {item.has_thumbnail ? (
                  <Image
                    source={{ uri: chaptersApi.thumbnailUrl(current.id, item.chapter_index) }}
                    className="w-[130px] h-[73px]"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="w-[130px] h-[73px] items-center justify-center bg-background-elevated">
                    <FontAwesome name="film" size={18} color={colors.textDim} />
                  </View>
                )}
                <Text className="text-xs font-medium px-1.5 leading-4 text-text" numberOfLines={2}>
                  {item.title ?? `Chapter ${item.chapter_index + 1}`}
                </Text>
                <Text className="text-2xs px-1.5 text-text-secondary">
                  {formatMs(item.start_ms)}
                </Text>
              </Pressable>
            )}
          />
        </View>
      )}

      {showQueue && (
        <View
          className="border-t border-border overflow-hidden shrink-0"
          style={{ height: queueHeight }}
        >
          <Pressable
            className="flex-row items-center px-4 py-2.5 gap-2"
            style={Platform.OS === 'web' ? { cursor: 'ns-resize' } as any : undefined}
            onPress={toggleCollapsed}
            {...(Platform.OS === 'web' ? { onMouseDown: handleDividerMouseDown } as any : {})}
          >
            <View className="absolute top-[5px] left-1/2 -translate-x-4 w-8 h-[3px] rounded-sm bg-background-elevated" />
            <Text className="flex-1 text-xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Queue</Text>
            <FontAwesome name={collapsed ? 'chevron-up' : 'chevron-down'} size={11} color={colors.textDim} />
          </Pressable>

          {!collapsed && (
            <FlatList
              ref={listRef}
              style={{ flex: 1 }}
              data={queue}
              keyExtractor={(item, i) => `${item.id}-${i}`}
              onScrollToIndexFailed={({ index }) => {
                setTimeout(() => {
                  listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.3 });
                }, 100);
              }}
              renderItem={({ item, index }) => {
                const isCurrent = index === currentIndex;
                return (
                  <Pressable
                    className={`flex-row items-center gap-2.5 py-1.5 px-4 rounded-md${isCurrent ? ' bg-active-row' : ''}`}
                    onPress={() => jumpTo(index)}
                  >
                    <View className="w-3.5 items-center">
                      {isCurrent ? <FontAwesome name="play" size={10} color={accent} /> : null}
                    </View>
                    <CoverArt id={item.id} size={36} />
                    <View className="flex-1">
                      <Text
                        className={`text-[14px]${isCurrent ? ' text-accent font-semibold' : ' text-text'}`}
                        numberOfLines={1}
                      >
                        {displayTitle(item)}
                      </Text>
                      {item.artist ? (
                        <Text className="text-xs text-text-secondary" numberOfLines={1}>{item.artist}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}
