import type { MediaItem } from './types';
import type { RepeatMode } from '../store/playbackStore';

const KEY = 'kitunes-playback';

export type PersistedPlayback = {
  queue: MediaItem[];
  currentIndex: number;
  position: number; // ms
  repeatMode?: RepeatMode;
  volume?: number;
  muted?: boolean;
  shuffleOrder?: number[];
  shufflePos?: number;
};

export function savePlaybackState(state: PersistedPlayback): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

export function loadPlaybackState(): PersistedPlayback | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PersistedPlayback) : null;
  } catch {
    return null;
  }
}

export function clearPlaybackState(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
