import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePlaybackStore } from '../store/playbackStore';
import { useUiStore } from '../store/uiStore';
import { useColors } from '../lib/useColors';
import { displayTitle } from '../lib/displayTitle';
import { CoverArt } from './CoverArt';
import { RepeatButton } from './PlaybackControls';
import { SeekBar } from './SeekBar';
import { VolumeSlider } from './VolumeSlider';
import StandardButton from './StandardButton';

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, '0')}`;
}

export function MiniPlayer() {
  const colors = useColors();
  const { status, queue, currentIndex, position, duration, play, pause, next, previous, seekTo, repeatMode, cycleRepeatMode } =
    usePlaybackStore();
  const { openNowPlaying } = useUiStore();
  const [volumeOpen, setVolumeOpen] = useState(false);

  const current = queue[currentIndex];
  if (status === 'idle' || !current) return null;

  const isPlaying = status === 'playing';
  const hasPrev = currentIndex > 0 || (duration > 0 && position > duration * 0.05);
  const hasNext = currentIndex < queue.length - 1;

  return (
    <View className="border-t border-hairline border-border bg-background-secondary">
      <View className="h-16 flex-row items-center px-2 gap-1">
        <Pressable className="flex-1 flex-row items-center gap-1" onPress={openNowPlaying}>
          <CoverArt id={current.id} size={44} style={{ borderRadius: 4, marginRight: 4 }} />

          <View className="flex-1 gap-1 justify-center mr-1">
            <View className="flex-row items-baseline gap-2">
              <Text className="flex-1 text-sm font-medium pb-[5px] text-text" numberOfLines={1}>
                {displayTitle(current)}
                {current.artist ? `  •  ${current.artist}` : ''}
              </Text>
              <Text className="text-2xs shrink-0 text-text-secondary">{formatMs(position)}  /  {formatMs(duration)}</Text>
            </View>
            <SeekBar position={position} duration={duration} onSeek={seekTo} />
          </View>
        </Pressable>

        <RepeatButton mode={repeatMode} onPress={cycleRepeatMode} />

        <StandardButton
          icon={{ name: 'step-backward', size: 17, color: hasPrev ? colors.icon : colors.iconDisabled }}
          onPress={previous}
          disabled={!hasPrev}
          className="w-9 h-9 items-center justify-center"
        />

        <StandardButton
          icon={{ name: isPlaying ? 'pause' : 'play', size: 17, color: colors.icon }}
          onPress={isPlaying ? pause : play}
          className="w-9 h-9 items-center justify-center"
        />

        <StandardButton
          icon={{ name: 'step-forward', size: 17, color: hasNext ? colors.icon : colors.iconDisabled }}
          onPress={next}
          disabled={!hasNext}
          className="w-9 h-9 items-center justify-center"
        />

        <View className="items-center">
          {volumeOpen && (
            <View
              className="absolute bottom-full right-0 w-[200px] px-3 py-2.5 rounded-[10px] bg-background-elevated"
              style={{
                shadowColor: '#000',
                shadowOffset: { width: 0, height: -2 },
                shadowOpacity: 0.4,
                shadowRadius: 6,
                elevation: 8,
              }}
            >
              <VolumeSlider />
            </View>
          )}
          <StandardButton
            icon={{ name: 'volume-up', size: 17, color: colors.icon }}
            onPress={() => setVolumeOpen((v) => !v)}
            className={`w-9 h-9 items-center justify-center${volumeOpen ? ' bg-background-sheet rounded-lg' : ''}`}
          />
        </View>
      </View>
    </View>
  );
}
