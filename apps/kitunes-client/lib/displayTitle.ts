import type { MediaItem } from './types';

export function displayTitle(item: MediaItem): string {
  const title = item.title ?? item.path.split('/').pop() ?? item.path;
  if (item.show_year && item.year != null) {
    return `${title} (${item.year})`;
  }
  return title;
}
