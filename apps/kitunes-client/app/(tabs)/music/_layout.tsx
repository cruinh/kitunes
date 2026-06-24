import { Stack } from 'expo-router';
import { SettingsButton } from '@/components/SettingsButton';

export default function MusicLayout() {
  return (
    <Stack screenOptions={{ headerRight: () => <SettingsButton /> }}>
      <Stack.Screen name="index" options={{ title: 'Music' }} />
      <Stack.Screen name="artist/[name]" options={{ title: 'Artist' }} />
      <Stack.Screen name="album/[name]" options={{ title: 'Album' }} />
    </Stack>
  );
}
