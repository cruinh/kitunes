import { View, Pressable } from 'react-native';
import { useColors } from '../lib/useColors';

type Props = {
  position: number; // ms
  duration: number; // ms
  onSeek: (ms: number) => void;
  bufferFraction?: number; // unused on native; prop accepted for API parity with web
};

export function SeekBar({ position, duration, onSeek }: Props) {
  const colors = useColors();
  const progress = duration > 0 ? position / duration : 0;

  return (
    <Pressable
      className="flex-row h-4 items-center"
      onPress={(e) => {
        if (duration === 0) return;
        const { locationX, target } = e.nativeEvent as any;
        const width = (target as any)?.offsetWidth ?? 300;
        onSeek((locationX / width) * duration);
      }}
    >
      <View className="h-1 rounded-sm" style={{ flex: progress, backgroundColor: colors.seekFill }} />
      <View className="h-1 rounded-sm" style={{ flex: 1 - progress, backgroundColor: colors.seekTrack }} />
    </Pressable>
  );
}
