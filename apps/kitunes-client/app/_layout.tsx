import '../global.css';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { useAppColorScheme } from '@/lib/useAppColorScheme';
import { applyTheme } from '@/lib/applyTheme';
import { applyFontScale, FONT_SCALE_STEPS, DEFAULT_FONT_SCALE } from '@/lib/fontScale';
import { FontSizeSheet } from '@/components/FontSizeSheet';
import { PlayerProvider } from '@/components/PlayerProvider';
import { VideoProvider } from '@/components/VideoProvider';
import { useServerStoreHydrated } from '@/store/serverStore';
import { useUiStore, type ThemePreference } from '@/store/uiStore';
import { accent } from '@/lib/tokens';

const queryClient = new QueryClient();

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const colorScheme = useAppColorScheme();
  const hydrated = useServerStoreHydrated();
  const theme = useUiStore((s) => s.theme);
  const fontScale = useUiStore((s) => s.fontScale);
  const fontSizeSheetVisible = useUiStore((s) => s.fontSizeSheetVisible);
  const setFontSizeSheetVisible = useUiStore((s) => s.setFontSizeSheetVisible);

  useEffect(() => { applyTheme(theme); }, [theme]);
  useEffect(() => { applyFontScale(fontScale); }, [fontScale]);

  // Electron IPC bridge — no-op on web
  useEffect(() => {
    const bridge = (window as any).electronBridge;
    if (!bridge) return;

    bridge.onSetTheme((t: ThemePreference) => useUiStore.getState().setTheme(t));
    bridge.onOpenFontSizes(() => useUiStore.getState().setFontSizeSheetVisible(true));
    bridge.onAdjustFontScale((delta: number) => {
      const current = useUiStore.getState().fontScale;
      if (delta === 0) {
        useUiStore.getState().setFontScale(DEFAULT_FONT_SCALE);
      } else {
        const idx = FONT_SCALE_STEPS.indexOf(current);
        const next = FONT_SCALE_STEPS[Math.max(0, Math.min(FONT_SCALE_STEPS.length - 1, idx + delta))];
        useUiStore.getState().setFontScale(next);
      }
    });
  }, []);

  // Keep Electron menu checkmarks in sync with store
  useEffect(() => {
    (window as any).electronBridge?.notifyTheme?.(theme);
  }, [theme]);

  if (!hydrated) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <PlayerProvider />
      <VideoProvider />
      <FontSizeSheet visible={fontSizeSheetVisible} onClose={() => setFontSizeSheetVisible(false)} />
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ presentation: 'modal', title: 'Settings', headerTintColor: accent }} />
          <Stack.Screen name="admin/storage" options={{ title: 'Storage', headerTintColor: accent }} />
          <Stack.Screen name="admin/integrity" options={{ title: 'Database Integrity', headerTintColor: accent }} />
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
