import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import { Text, View } from 'react-native';

import { LibraryBrowser } from '@/components/LibraryBrowser';
import { SettingsButton } from '@/components/SettingsButton';
import { useLibraryBrowser } from '@/hooks/useLibraryBrowser';
import { useLibraryFilters } from '@/hooks/useLibraryFilters';
import { useServerGuard } from '@/hooks/useServerGuard';
import { accent } from '@/lib/tokens';
import StandardButton from '@/components/StandardButton';

export default function LibraryScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const groupId = id !== undefined ? Number(id) : undefined;
  const isRoot = groupId === undefined;

  const { configured } = useServerGuard();
  const navigation = useNavigation();
  const filters = useLibraryFilters();
  const browser = useLibraryBrowser(groupId, filters);
  const { selecting, cancelSelect } = browser;

  useLayoutEffect(() => {
    navigation.setOptions({
      ...(isRoot ? {} : { title: browser.groupName ?? 'Group' }),
      headerLeft: selecting
        ? () => (
            <StandardButton
              text="Cancel"
              onPress={cancelSelect}
              className="flex-row items-center px-2"
              textClassName="text-lg text-accent"
            />
          )
        : undefined,
      headerRight: selecting
        ? undefined
        : () => (
            <View className="flex-row items-center gap-1 mr-1">
              <StandardButton
                icon={{ name: 'plus', size: 20, color: accent }}
                onPress={() => browser.setFabVisible(true)}
                className="flex-row items-center px-2"
              />
              <SettingsButton />
            </View>
          ),
    });
  }, [browser.groupName, isRoot, navigation, selecting]);

  if (isRoot && !configured) {
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text className="text-base text-text-secondary">No server configured.</Text>
        <Text className="text-base text-accent" onPress={() => router.push('/settings')}>Go to Settings</Text>
      </View>
    );
  }

  return <LibraryBrowser browser={browser} filters={filters} />;
}
