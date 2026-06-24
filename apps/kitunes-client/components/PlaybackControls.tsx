import FontAwesome from '@expo/vector-icons/FontAwesome';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SeekBar } from './SeekBar';
import { VolumeSlider } from './VolumeSlider';
import { hls } from '../lib/api';
import { accent } from '../lib/tokens';
import { usePlaybackStore } from '../store/playbackStore';
import { useColors } from '../lib/useColors';
import StandardButton from './StandardButton';
import * as VideoPlayer from '../lib/videoPlayer';
import type { RepeatMode } from '../store/playbackStore';
import type { MediaItem } from '../lib/types';

function buildMetaLine(item: MediaItem): string | null {
  if (item.type === 'audio') {
    const parts = [
      item.title,
      item.artist,
      item.album,
      item.audio_metadata?.track_number != null ? `Track ${item.audio_metadata.track_number}` : null,
    ];
    const filtered = parts.filter((p): p is string => !!p);
    return filtered.length > 0 ? filtered.join(' · ') : null;
  }

  if (item.type === 'video') {
    const vm = item.video_metadata;
    const videoType = vm?.video_type;

    if (videoType === 'TV Episode') {
      const parts: (string | null)[] = [
        vm?.series ?? null,
        vm?.season != null ? `S${vm.season}` : null,
        vm?.episode != null ? `E${vm.episode}` : null,
        item.title ?? null,
      ];
      const filtered = parts.filter(Boolean) as string[];
      return filtered.length > 0 ? filtered.join(' · ') : null;
    }

    if (videoType === 'Movie') {
      const year = (vm?.air_date ?? vm?.production_date)?.slice(0, 4) ?? null;
      const parts = [item.title ?? null, year];
      const filtered = parts.filter(Boolean) as string[];
      return filtered.length > 0 ? filtered.join(' · ') : null;
    }

    return item.title ?? null;
  }

  return null;
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function RepeatButton({ mode, onPress }: { mode: RepeatMode; onPress: () => void }) {
  const colors = useColors();
  const active = mode !== 'off';
  const color = active ? accent : colors.iconSecondary;
  return (
    <Pressable onPress={onPress} hitSlop={8} className="relative w-7 h-7 items-center justify-center">
      <FontAwesome6
        name={mode === 'shuffle' ? 'shuffle' : 'repeat'}
        size={16}
        color={color}
      />
      {mode === 'repeat-one' && (
        <Text className="absolute top-0 right-0 text-[9px] font-bold text-accent">1</Text>
      )}
    </Pressable>
  );
}

export function PlaybackControls({ hlsSessionId }: { hlsSessionId?: string | null }) {
  const colors = useColors();
  const { status, position, duration, play, pause, next, previous, seekTo, queue, currentIndex, repeatMode, cycleRepeatMode } =
    usePlaybackStore();

  const currentItem = queue[currentIndex];
  const isVideo = currentItem?.type === 'video';

  // For video, subscribe directly to the video element — bypasses Zustand entirely
  // so React never re-renders on timeupdate (which fires every ~250ms).
  const [videoPosition, setVideoPosition] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  useEffect(() => {
    if (!isVideo) return;
    setVideoPosition(0);
    setVideoDuration(0);
    const sub = VideoPlayer.addStatusListener((s) => {
      setVideoPosition(Math.round(s.currentTime * 1000));
      // Apply the same known-duration floor used in videoController — HLS manifests
      // grow as FFmpeg encodes, so s.duration starts very short until complete.
      const knownDuration = currentItem?.duration ?? 0; // seconds
      setVideoDuration(Math.round(Math.max(s.duration, knownDuration) * 1000));
    });
    return () => sub.remove();
  }, [isVideo, currentItem?.id]);

  // Poll the server for how many seconds have been transcoded so we can show a
  // buffer bar on the seek track. Only active for HLS video sessions.
  const [bufferFraction, setBufferFraction] = useState(0);
  useEffect(() => {
    setBufferFraction(0);
    if (!isVideo || !hlsSessionId) return;

    const totalSeconds = currentItem?.duration ?? 0;
    let stopped = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    async function poll() {
      if (stopped) return;
      try {
        const { transcoded_seconds, finished } = await hls.progress(hlsSessionId!);
        if (!stopped) {
          setBufferFraction(totalSeconds > 0 ? Math.min(1, transcoded_seconds / totalSeconds) : 0);
          if (finished) { stopped = true; return; }
        }
      } catch {}
      if (!stopped) timeoutId = setTimeout(poll, 2000);
    }

    poll();
    return () => {
      stopped = true;
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [isVideo, hlsSessionId, currentItem?.duration]);

  const displayPosition = isVideo ? videoPosition : position;
  const displayDuration = isVideo ? videoDuration : duration;
  const metaLine = currentItem ? buildMetaLine(currentItem) : null;

  const isPlaying = status === 'playing';
  // Button is enabled whenever there's a previous track to go to, or we're past
  // the very start and can restart the current track.
  const hasPrev = currentIndex > 0 || displayPosition > 0;
  const hasNext = currentIndex < queue.length - 1 || repeatMode === 'repeat' || repeatMode === 'shuffle';

  // For video, use real-time display position for the restart threshold and seek
  // the element directly — the store position is only written every 5 s, so using
  // it would make the button silently do nothing in the window just past 5%.
  const handlePrevious = () => {
    if (isVideo) {
      if (currentIndex === 0 || (displayDuration > 0 && displayPosition > displayDuration * 0.05)) {
        VideoPlayer.seekTo(0);
        seekTo(0);
        return;
      }
    }
    previous();
  };

  return (
    <View className="px-6 pb-3 gap-1.5">
      <SeekBar position={displayPosition} duration={displayDuration} onSeek={seekTo} bufferFraction={bufferFraction} />
      <View className="gap-1">
        <View className="flex-row justify-between">
          <Text className="text-xs text-text-secondary">{formatMs(displayPosition)}</Text>
          <Text className="text-xs text-text-secondary">{formatMs(displayDuration)}</Text>
        </View>
        {metaLine && (
          <Text className="text-2xs text-center text-text-dim" numberOfLines={1}>
            {metaLine}
          </Text>
        )}
      </View>
      <View className="flex-row items-center">
        <View className="flex-1 items-start pl-1">
          <RepeatButton mode={repeatMode} onPress={cycleRepeatMode} />
        </View>
        <View className="flex-row items-center justify-center gap-5">
          <StandardButton
            icon={{ name: 'step-backward', size: 19, color: hasPrev ? colors.icon : colors.iconDisabled }}
            onPress={handlePrevious}
            disabled={!hasPrev}
          />
          <Pressable
            onPress={() => seekTo(Math.max(0, displayPosition - 15000))}
            className="items-center justify-center gap-0.5"
            hitSlop={8}
          >
            <FontAwesome name="rotate-left" size={20} color={colors.icon} />
            <Text className="text-[9px] font-bold text-text">15</Text>
          </Pressable>
          <Pressable
            onPress={isPlaying ? pause : play}
            className="w-[46px] h-[46px] rounded-full items-center justify-center bg-background-sheet"
            hitSlop={8}
          >
            <FontAwesome name={isPlaying ? 'pause' : 'play'} size={20} color={colors.icon} />
          </Pressable>
          <Pressable
            onPress={() => seekTo(Math.min(displayDuration, displayPosition + 30000))}
            className="items-center justify-center gap-0.5"
            hitSlop={8}
          >
            <FontAwesome name="rotate-right" size={20} color={colors.icon} />
            <Text className="text-[9px] font-bold text-text">30</Text>
          </Pressable>
          <StandardButton
            icon={{ name: 'step-forward', size: 19, color: hasNext ? colors.icon : colors.iconDisabled }}
            onPress={next}
            disabled={!hasNext}
          />
        </View>
        <View className="flex-1 items-end pr-1">
          <VolumeSlider />
        </View>
      </View>
    </View>
  );
}
