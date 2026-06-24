import { displayTitle } from '../lib/displayTitle';
import type { MediaItem } from '../lib/types';

function item(overrides: Partial<MediaItem>): MediaItem {
  return {
    id: 1,
    path: '/music/track.mp3',
    type: 'audio',
    mime_type: 'audio/mpeg',
    title: null,
    duration: null,
    group_id: null,
    added_at: '',
    is_favorite: false,
    show_year: false,
    year: null,
    last_played_at: null,
    play_count: 0,
    has_timed_lyrics: false,
    parent_dir: null,
    tags: [],
    genre: null,
    track_number: null,
    disc_number: null,
    album_artist: null,
    artist: null,
    album: null,
    series: null,
    season: null,
    episode: null,
    air_date: null,
    production_date: null,
    rating: null,
    resolution: null,
    video_type: null,
    video_codec: null,
    tmdb_id: null,
    ...overrides,
  };
}

describe('displayTitle', () => {
  it('returns the title when set', () => {
    expect(displayTitle(item({ title: 'My Track' }))).toBe('My Track');
  });

  it('falls back to the filename when title is null', () => {
    expect(displayTitle(item({ path: '/music/cool-song.mp3', title: null }))).toBe('cool-song.mp3');
  });

  it('falls back to the full path when there is no slash', () => {
    expect(displayTitle(item({ path: 'nopath', title: null }))).toBe('nopath');
  });

  it('appends the year when show_year is true and year is set', () => {
    expect(displayTitle(item({ title: 'Dune', show_year: true, year: 2021 }))).toBe('Dune (2021)');
  });

  it('does not append the year when show_year is false', () => {
    expect(displayTitle(item({ title: 'Dune', show_year: false, year: 2021 }))).toBe('Dune');
  });

  it('does not append the year when show_year is true but year is null', () => {
    expect(displayTitle(item({ title: 'Dune', show_year: true, year: null }))).toBe('Dune');
  });

  it('appends year to fallback filename when title is null', () => {
    expect(displayTitle(item({ path: '/films/dune.mp4', title: null, show_year: true, year: 2021 }))).toBe('dune.mp4 (2021)');
  });
});
