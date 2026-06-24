import { useColorScheme } from 'react-native';
import { useUiStore } from '@/store/uiStore';

export function useAppColorScheme(): 'light' | 'dark' {
  const system = useColorScheme();
  const theme = useUiStore((s) => s.theme);
  if (theme === 'light' || theme === 'dark') return theme;
  return system ?? 'light';
}
