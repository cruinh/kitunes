import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, View } from 'react-native';

import { usePlaybackStore } from '../store/playbackStore';
import { sliderToVolume, volumeToSlider } from '../lib/playbackUtils';
import { useColors } from '../lib/useColors';
import { accent } from '@/lib/tokens';

export function VolumeSlider() {
  const colors = useColors();
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const setVolume = usePlaybackStore((s) => s.setVolume);
  const toggleMute = usePlaybackStore((s) => s.toggleMute);

  const displayVolume = (muted || volume === 0) ? 0 : volumeToSlider(volume);
  const iconName = displayVolume === 0 ? 'volume-off' : displayVolume < 0.5 ? 'volume-down' : 'volume-up';

  return (
    <View className="flex-row items-center gap-1.5">
      <Pressable onPress={toggleMute} hitSlop={8} className="w-5 items-center">
        <FontAwesome name={iconName} size={15} color={muted ? colors.iconDisabled : colors.iconSecondary} />
      </Pressable>
      {/* @ts-ignore */}
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={displayVolume}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setVolume(sliderToVolume(parseFloat(e.target.value)));
        }}
        style={{
          width: 80,
          accentColor: accent,
          cursor: 'pointer',
        }}
      />
    </View>
  );
}
