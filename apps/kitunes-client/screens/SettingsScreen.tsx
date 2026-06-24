import FontAwesome from '@expo/vector-icons/FontAwesome';

import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';

import { library, server } from '../lib/api';
import { BUILD_COMMIT, BUILD_VERSION } from '../lib/buildInfo';
import { useServerStore } from '../store/serverStore';
import { useUiStore, type ThemePreference } from '../store/uiStore';
import { useColors } from '../lib/useColors';

type ConnectionStatus = 'idle' | 'checking' | 'ok' | 'error';

export default function SettingsScreen() {
  const colors = useColors();
  const { url, setUrl } = useServerStore();
  const { theme, setTheme, fontScale, setFontSizeSheetVisible } = useUiStore();
  const [draft, setDraft] = useState(url);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [serverBuild, setServerBuild] = useState<{ version: string; commit: string } | null>(null);

  useEffect(() => {
    server.buildInfo().then(setServerBuild).catch(() => {});
  }, [url]);

  const isDirty = draft.trim() !== url;

  const save = () => {
    setUrl(draft.trim());
    setStatus('idle');
  };

  const testConnection = async () => {
    const testUrl = draft.trim();
    if (!testUrl) return;

    setStatus('checking');
    const prev = useServerStore.getState().url;
    setUrl(testUrl);

    try {
      await library.list();
      setStatus('ok');
    } catch {
      setStatus('error');
    } finally {
      if (isDirty) setUrl(prev);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Text className="text-sm font-semibold uppercase tracking-[0.5px] text-text-secondary">Server URL</Text>
        <TextInput
          className="border border-border rounded-lg px-3 py-2.5 text-base text-text bg-background-secondary"
          value={draft}
          onChangeText={(v) => { setDraft(v); setStatus('idle'); }}
          placeholder="http://192.168.1.x:3000"
          placeholderTextColor={colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />

        <View className="flex-row gap-3">
          <Pressable
            className={`flex-1 py-3 rounded-lg items-center justify-center bg-background-sheet${status === 'checking' ? ' opacity-40' : ''}`}
            onPress={testConnection}
            disabled={status === 'checking' || !draft.trim()}
          >
            {status === 'checking' ? (
              <ActivityIndicator color={colors.text} size="small" />
            ) : (
              <Text className="text-base font-semibold text-text">Test Connection</Text>
            )}
          </Pressable>

          <Pressable
            className={`flex-1 py-3 rounded-lg items-center justify-center bg-accent${!isDirty ? ' opacity-40' : ''}`}
            onPress={save}
            disabled={!isDirty}
          >
            <Text className="text-white text-base font-semibold">Save</Text>
          </Pressable>
        </View>

        {status === 'ok' && (
          <Text className="text-sm text-[#30d158]">Connected successfully</Text>
        )}
        {status === 'error' && (
          <Text className="text-sm text-danger">Could not connect — check the URL and make sure the server is running</Text>
        )}

        {url ? (
          <Text className="text-sm mt-2 text-text-dim">Current: {url}</Text>
        ) : (
          <Text className="text-sm mt-2 text-text-dim">No server configured</Text>
        )}

        <Text className="text-sm font-semibold uppercase tracking-[0.5px] mt-2 text-text-secondary">Appearance</Text>
        <View className="flex-row rounded-lg border border-border overflow-hidden bg-background-secondary">
          {(['system', 'light', 'dark'] as ThemePreference[]).map((option) => (
            <Pressable
              key={option}
              className={`flex-1 py-2.5 items-center${theme === option ? ' bg-background-elevated' : ''}`}
              onPress={() => setTheme(option)}
            >
              <Text className={`text-[14px] font-semibold${theme === option ? ' text-text' : ' text-text-secondary'}`}>
                {option.charAt(0).toUpperCase() + option.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable className="flex-row items-center rounded-[10px] px-3.5 py-3.5 gap-3 bg-background-secondary" onPress={() => setFontSizeSheetVisible(true)}>
          <FontAwesome name="font" size={16} color={colors.iconSecondary} style={{ width: 20, textAlign: 'center' }} />
          <Text className="flex-1 text-base text-text">Font Size</Text>
          <Text className="text-base text-text-dim">{Math.round(fontScale * 100)}%</Text>
          <FontAwesome name="chevron-right" size={12} color={colors.iconDisabled} />
        </Pressable>

        <Text className="text-sm font-semibold uppercase tracking-[0.5px] mt-2 text-text-secondary">Server Administration</Text>
        <Pressable className="flex-row items-center rounded-[10px] px-3.5 py-3.5 gap-3 bg-background-secondary" onPress={() => router.push('/admin/storage')}>
          <FontAwesome name="hdd-o" size={16} color={colors.iconSecondary} style={{ width: 20, textAlign: 'center' }} />
          <Text className="flex-1 text-base text-text">Storage</Text>
          <FontAwesome name="chevron-right" size={12} color={colors.iconDisabled} />
        </Pressable>
        <Pressable className="flex-row items-center rounded-[10px] px-3.5 py-3.5 gap-3 bg-background-secondary" onPress={() => router.push('/admin/integrity')}>
          <FontAwesome name="database" size={16} color={colors.iconSecondary} style={{ width: 20, textAlign: 'center' }} />
          <Text className="flex-1 text-base text-text">Database Integrity</Text>
          <FontAwesome name="chevron-right" size={12} color={colors.iconDisabled} />
        </Pressable>

        <Pressable className="mt-4 py-3.5 rounded-[10px] items-center bg-background-elevated" onPress={() => router.back()}>
          <Text className="text-lg font-semibold text-text">Done</Text>
        </Pressable>

        <Text className="text-2xs text-center opacity-40 mt-1 text-text">
          Client: {BUILD_VERSION} · {BUILD_COMMIT}
        </Text>
        {serverBuild && (
          <Text className="text-2xs text-center opacity-40 mt-1 text-text">
            Server: {serverBuild.version} · {serverBuild.commit}
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
