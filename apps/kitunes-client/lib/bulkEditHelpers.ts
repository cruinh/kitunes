import type { MediaItem } from './types';

export function parseSeasonEpisode(path: string): { season: number; episode: number } | null {
  const basename = path.replace(/\\/g, '/').split('/').pop() ?? '';
  const m = basename.match(/\bS(\d{1,2})E(\d{1,3})\b/i);
  if (!m) return null;
  return { season: parseInt(m[1], 10), episode: parseInt(m[2], 10) };
}

export function sharedValue(items: MediaItem[], getter: (i: MediaItem) => string | null | undefined): string {
  if (items.length === 0) return '';
  const first = getter(items[0]) ?? '';
  return items.every((i) => (getter(i) ?? '') === first) ? first : '';
}
