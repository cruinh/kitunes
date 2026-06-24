import FontAwesome from '@expo/vector-icons/FontAwesome';
import { RelativePathString, router } from 'expo-router';
import { Pressable } from 'react-native';

export function SettingsButton() {
  return (
    <Pressable
      onPress={() => router.push('/settings' as RelativePathString)}
      hitSlop={8}
      style={{ paddingHorizontal: 8 }}
    >
      <FontAwesome name="cog" size={22} color="#fff" />
    </Pressable>
  );
}
