import { Text, View } from 'react-native';

// Native video is handled via expo-video's useVideoPlayer in the now-playing screen.
// This component is a placeholder — it should not be rendered on native.
export function VideoPlayer(_props: { url: string; subtitleUrl?: string; startPosition?: number; onHlsError?: () => void }) {
  return (
    <View className="flex-1 items-center justify-center">
      <Text className="text-[#888] text-sm">Video playback — native only</Text>
    </View>
  );
}
