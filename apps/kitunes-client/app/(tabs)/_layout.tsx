import FontAwesome from '@expo/vector-icons/FontAwesome';
import { MiniPlayer } from '@/components/MiniPlayer';
import { NowPlayingModal } from '@/components/NowPlayingModal';
import { SettingsButton } from '@/components/SettingsButton';
import { Tabs, router } from 'expo-router';
import { View } from 'react-native';

export default function TabLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={{ headerRight: () => <SettingsButton /> }}>
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen
          name="library"
          options={{
            title: 'Library',
            headerShown: false,
            tabBarIcon: ({ color }) => <FontAwesome name="music" size={24} color={color} />,
          }}
          listeners={({ navigation }) => ({
            tabPress: (e) => {
              if (navigation.isFocused()) {
                e.preventDefault();
                router.navigate('/library');
              }
            },
          })}
        />
        <Tabs.Screen
          name="music"
          options={{
            title: 'Music',
            headerShown: false,
            tabBarIcon: ({ color }) => <FontAwesome name="headphones" size={24} color={color} />,
          }}
        />
        <Tabs.Screen
          name="videos"
          options={{
            title: 'Videos',
            headerShown: false,
            tabBarIcon: ({ color }) => <FontAwesome name="film" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="playlists"
          options={{
            title: 'Playlists',
            headerShown: false,
            tabBarIcon: ({ color }) => <FontAwesome name="list" size={24} color={color} />,
          }}
        />
        <Tabs.Screen name="now-playing" options={{ href: null }} />
      </Tabs>
      <MiniPlayer />
      <NowPlayingModal />
    </View>
  );
}
