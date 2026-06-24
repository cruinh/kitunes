import { Stack } from 'expo-router';
import { SettingsButton } from '@/components/SettingsButton';

export default function VideosLayout() {
  return (
    <Stack screenOptions={{ headerRight: () => <SettingsButton /> }}>
      <Stack.Screen name="index" options={{ title: 'Videos' }} />
      <Stack.Screen name="show/[id]" options={{ title: 'TV Show' }} />
      <Stack.Screen name="show/[id]/season/[number]" options={{ title: 'Season' }} />
      <Stack.Screen name="item/[id]" options={{ title: 'Item' }} />
    </Stack>
  );
}
