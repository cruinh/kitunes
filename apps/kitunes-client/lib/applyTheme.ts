import { Appearance } from 'react-native';
import type { ThemePreference } from '../store/uiStore';

export function applyTheme(preference: ThemePreference) {
  if (typeof document === 'undefined') return;
  const scheme = preference === 'system' ? Appearance.getColorScheme() : preference;
  document.documentElement.classList.toggle('dark', scheme === 'dark');
}
