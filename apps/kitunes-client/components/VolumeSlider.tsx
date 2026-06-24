import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { usePlaybackStore } from '../store/playbackStore';
import { sliderToVolume, volumeToSlider } from '../lib/playbackUtils';
import { useColors } from '../lib/useColors';
import StandardButton from './StandardButton';

type Props = {
  style?: object;
};

export function VolumeSlider({ style }: Props) {
  const colors = useColors();
  const volume = usePlaybackStore((s) => s.volume);
  const muted = usePlaybackStore((s) => s.muted);
  const setVolume = usePlaybackStore((s) => s.setVolume);
  const toggleMute = usePlaybackStore((s) => s.toggleMute);

  const [trackWidth, setTrackWidth] = useState(0);

  const sliderPos = muted ? 0 : volumeToSlider(volume);
  const icon = muted || volume === 0 ? 'volume-off' : volume < 0.5 ? 'volume-down' : 'volume-up';
  const fillWidth = trackWidth * sliderPos;

  return (
    <View className="flex-row items-center gap-1.5 h-4" style={style}>
      <StandardButton
        icon={{ name: icon, size: 14, color: muted ? colors.iconDisabled : colors.iconSecondary }}
        onPress={toggleMute}
        className="w-[18px] items-center"
      />
      <Pressable
        className="flex-1 h-4 justify-center"
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          if (trackWidth > 0) {
            const p = Math.min(1, e.nativeEvent.locationX / trackWidth);
            setVolume(sliderToVolume(p));
          }
        }}
      >
        <View className="absolute left-0 right-0 h-1 rounded-sm" style={{ backgroundColor: colors.seekTrack }} />
        <View className="absolute left-0 h-1 bg-accent rounded-sm" style={{ width: fillWidth }} />
      </Pressable>
    </View>
  );
}
