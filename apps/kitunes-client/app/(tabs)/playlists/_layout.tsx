import { Stack } from 'expo-router';
import { SettingsButton } from '@/components/SettingsButton';

export default function PlaylistsLayout() {
  return (
    <Stack screenOptions={{ headerRight: () => <SettingsButton /> }}>
      <Stack.Screen name="index" options={{ title: 'Playlists' }} />
      <Stack.Screen name="new" options={{ title: 'New Playlist' }} />
      <Stack.Screen name="[id]" options={{ title: 'Playlist' }} />
      <Stack.Screen name="[id]/edit" options={{ title: 'Edit Playlist' }} />
    </Stack>
  );
}
