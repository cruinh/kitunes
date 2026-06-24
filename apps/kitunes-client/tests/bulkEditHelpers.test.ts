import { parseSeasonEpisode, sharedValue } from '../lib/bulkEditHelpers';
import type { MediaItem } from '../lib/types';

// ---------------------------------------------------------------------------
// parseSeasonEpisode
// ---------------------------------------------------------------------------

describe('parseSeasonEpisode', () => {
  it('parses S01E02 from a simple filename', () => {
    expect(parseSeasonEpisode('/tv/show/S01E02.mkv')).toEqual({ season: 1, episode: 2 });
  });

  it('is case-insensitive', () => {
    expect(parseSeasonEpisode('/tv/show/s03e12.mkv')).toEqual({ season: 3, episode: 12 });
  });

  it('parses double-digit season and triple-digit episode', () => {
    expect(parseSeasonEpisode('S12E100.mp4')).toEqual({ season: 12, episode: 100 });
  });

  it('parses when surrounded by other text', () => {
    expect(parseSeasonEpisode('Show.Name.S02E05.720p.mkv')).toEqual({ season: 2, episode: 5 });
  });

  it('handles Windows-style backslash paths', () => {
    expect(parseSeasonEpisode('C:\\Videos\\Show\\S01E03.mkv')).toEqual({ season: 1, episode: 3 });
  });

  it('returns null for a plain filename with no SxxExx pattern', () => {
    expect(parseSeasonEpisode('/music/track.mp3')).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(parseSeasonEpisode('')).toBeNull();
  });

  it('does not match SE without leading digits (e.g. "SE01")', () => {
    expect(parseSeasonEpisode('SE01.mkv')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// sharedValue
// ---------------------------------------------------------------------------

function item(title: string | null): MediaItem {
  return { title } as unknown as MediaItem;
}

describe('sharedValue', () => {
  const getTitle = (i: MediaItem) => i.title;

  it('returns empty string for an empty array', () => {
    expect(sharedValue([], getTitle)).toBe('');
  });

  it('returns the value when all items agree', () => {
    expect(sharedValue([item('A'), item('A'), item('A')], getTitle)).toBe('A');
  });

  it('returns empty string when items differ', () => {
    expect(sharedValue([item('A'), item('B')], getTitle)).toBe('');
  });

  it('treats null as empty string for comparison', () => {
    expect(sharedValue([item(null), item(null)], getTitle)).toBe('');
  });

  it('returns empty string when some are null and some are not', () => {
    expect(sharedValue([item('A'), item(null)], getTitle)).toBe('');
  });

  it('returns the value for a single item', () => {
    expect(sharedValue([item('Solo')], getTitle)).toBe('Solo');
  });
});
