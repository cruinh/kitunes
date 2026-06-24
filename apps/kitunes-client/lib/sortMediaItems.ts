import type { MediaItem } from './types';
import type { SortCol, SortDir } from '../components/LibraryColumnHeader';

/**
 * Compare two nullable string or number values for sorting.
 * Nulls always sort last regardless of direction.
 */
function cmpVal(av: string | number | null, bv: string | number | null): number {
  if (av === null && bv === null) return 0;
  if (av === null) return 1;  // nulls last
  if (bv === null) return -1;
  if (typeof av === 'number' || typeof bv === 'number') {
    return (av as number) - (bv as number);
  }
  return av.toString().localeCompare(bv.toString());
}

/**
 * Sort an array of media items by the given column, with music-aware
 * secondary and tertiary tiebreakers:
 *
 * - album_artist → album → disc_number → track_number
 * - album        → disc_number → track_number
 * - track_number → disc_number (secondary, ascending)
 *
 * The requested direction applies only to the primary column.
 * Tiebreakers always sort ascending.
 */
export function sortMediaItems<T extends MediaItem>(
  items: T[],
  sortCol: SortCol,
  sortDir: SortDir,
): T[] {
  return [...items].sort((a, b) => {
    let primary: number;

    switch (sortCol) {
      case 'album_artist': {
        const av = a.audio_metadata?.album_artist ?? a.artist ?? null;
        const bv = b.audio_metadata?.album_artist ?? b.artist ?? null;
        primary = cmpVal(av, bv);
        if (primary !== 0) break;
        // secondary: album
        const albumCmp = cmpVal(a.album, b.album);
        if (albumCmp !== 0) return albumCmp;
        // tertiary: disc_number
        const discCmp = cmpVal(
          a.audio_metadata?.disc_number ?? null,
          b.audio_metadata?.disc_number ?? null,
        );
        if (discCmp !== 0) return discCmp;
        // quaternary: track_number
        return cmpVal(
          a.audio_metadata?.track_number ?? null,
          b.audio_metadata?.track_number ?? null,
        );
      }

      case 'album': {
        primary = cmpVal(a.album, b.album);
        if (primary !== 0) break;
        // secondary: disc_number
        const discCmp = cmpVal(
          a.audio_metadata?.disc_number ?? null,
          b.audio_metadata?.disc_number ?? null,
        );
        if (discCmp !== 0) return discCmp;
        // tertiary: track_number
        return cmpVal(
          a.audio_metadata?.track_number ?? null,
          b.audio_metadata?.track_number ?? null,
        );
      }

      case 'disc_number': {
        primary = cmpVal(
          a.audio_metadata?.disc_number ?? null,
          b.audio_metadata?.disc_number ?? null,
        );
        if (primary !== 0) break;
        return cmpVal(
          a.audio_metadata?.track_number ?? null,
          b.audio_metadata?.track_number ?? null,
        );
      }

      case 'track_number': {
        // Disc first so tracks sort within their disc.
        const discCmp = cmpVal(
          a.audio_metadata?.disc_number ?? null,
          b.audio_metadata?.disc_number ?? null,
        );
        if (discCmp !== 0) return sortDir === 'asc' ? discCmp : -discCmp;
        primary = cmpVal(
          a.audio_metadata?.track_number ?? null,
          b.audio_metadata?.track_number ?? null,
        );
        break;
      }

      case 'title':
        primary = cmpVal(a.title, b.title);
        break;

      case 'video_type':
        primary = cmpVal(
          a.video_metadata?.video_type ?? null,
          b.video_metadata?.video_type ?? null,
        );
        break;

      case 'series': {
        primary = cmpVal(
          a.video_metadata?.series ?? null,
          b.video_metadata?.series ?? null,
        );
        if (primary !== 0) break;
        const seasonCmp = cmpVal(
          a.video_metadata?.season ?? null,
          b.video_metadata?.season ?? null,
        );
        if (seasonCmp !== 0) return seasonCmp;
        return cmpVal(
          a.video_metadata?.episode ?? null,
          b.video_metadata?.episode ?? null,
        );
      }

      case 'season': {
        primary = cmpVal(
          a.video_metadata?.season ?? null,
          b.video_metadata?.season ?? null,
        );
        if (primary !== 0) break;
        return cmpVal(
          a.video_metadata?.episode ?? null,
          b.video_metadata?.episode ?? null,
        );
      }

      case 'episode':
        primary = cmpVal(
          a.video_metadata?.episode ?? null,
          b.video_metadata?.episode ?? null,
        );
        break;

      case 'type':
        primary = cmpVal(a.type, b.type);
        break;

      default:
        primary = 0;
    }

    return sortDir === 'asc' ? primary : -primary;
  });
}
