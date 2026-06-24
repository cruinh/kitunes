import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Modal, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import NowPlayingScreen from '../screens/NewPlayingScreen';
import { useUiStore } from '../store/uiStore';
import { useColors } from '../lib/useColors';
import { usePlaybackStore } from '../store/playbackStore';

export function NowPlayingModal() {
  const colors = useColors();
  const { nowPlayingVisible, closeNowPlaying } = useUiStore();
  const router = useRouter();
  const current = usePlaybackStore((s) => s.queue[s.currentIndex]);

  const handleGoToItem = () => {
    closeNowPlaying();
    router.push(`/library/item/${current!.id}`);
  };

  return (
    <Modal
      visible={nowPlayingVisible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={closeNowPlaying}
    >
      <View className="flex-1 bg-background">
        <View className="h-12 px-2 flex-row items-center justify-between border-b border-hairline border-border">
          <Pressable onPress={closeNowPlaying} className="p-2" hitSlop={12}>
            <FontAwesome name="chevron-down" size={20} color={colors.textSecondary} />
          </Pressable>
          {current && (
            <Pressable onPress={handleGoToItem} className="p-2" hitSlop={12}>
              <FontAwesome name="external-link" size={16} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
        <NowPlayingScreen />
      </View>
    </Modal>
  );
}
