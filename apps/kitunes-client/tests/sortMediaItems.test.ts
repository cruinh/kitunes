import { sortMediaItems } from '../lib/sortMediaItems';
import type { MediaItem } from '../lib/types';

function makeAudio(overrides: Partial<MediaItem> & { audio?: { track_number?: number | null; disc_number?: number | null; album_artist?: string | null } } = {}): MediaItem {
  const { audio, ...rest } = overrides;
  return {
    id: Math.random(),
    path: '/music/track.mp3',
    type: 'audio',
    mime_type: 'audio/mpeg',
    title: 'Track',
    artist: null,
    album: null,
    duration: 180,
    group_id: null,
    added_at: '2024-01-01T00:00:00',
    is_favorite: false,
    show_year: false,
    last_played_at: null,
    play_count: 0,
    has_timed_lyrics: false,
    year: null,
    parent_dir: '/music',
    tags: [],
    audio_metadata: {
      genre: null,
      track_number: audio?.track_number ?? null,
      disc_number: audio?.disc_number ?? null,
      album_artist: audio?.album_artist ?? null,
    },
    video_metadata: null,
    ...rest,
  } as MediaItem;
}

function titles(items: MediaItem[]): (string | null)[] {
  return items.map((i) => i.title);
}

describe('sortMediaItems — title', () => {
  it('sorts ascending', () => {
    const items = [makeAudio({ title: 'C' }), makeAudio({ title: 'A' }), makeAudio({ title: 'B' })];
    expect(titles(sortMediaItems(items, 'title', 'asc'))).toEqual(['A', 'B', 'C']);
  });

  it('sorts descending', () => {
    const items = [makeAudio({ title: 'C' }), makeAudio({ title: 'A' }), makeAudio({ title: 'B' })];
    expect(titles(sortMediaItems(items, 'title', 'desc'))).toEqual(['C', 'B', 'A']);
  });

  it('places nulls last when ascending', () => {
    const items = [makeAudio({ title: null as any }), makeAudio({ title: 'A' })];
    expect(titles(sortMediaItems(items, 'title', 'asc'))[1]).toBeNull();
  });
});

describe('sortMediaItems — track_number', () => {
  it('sorts by disc then track ascending', () => {
    const items = [
      makeAudio({ title: 'D2T1', audio: { disc_number: 2, track_number: 1 } }),
      makeAudio({ title: 'D1T2', audio: { disc_number: 1, track_number: 2 } }),
      makeAudio({ title: 'D1T1', audio: { disc_number: 1, track_number: 1 } }),
    ];
    expect(titles(sortMediaItems(items, 'track_number', 'asc'))).toEqual(['D1T1', 'D1T2', 'D2T1']);
  });

  it('sorts by disc then track descending (disc order reverses too)', () => {
    const items = [
      makeAudio({ title: 'D1T1', audio: { disc_number: 1, track_number: 1 } }),
      makeAudio({ title: 'D1T2', audio: { disc_number: 1, track_number: 2 } }),
      makeAudio({ title: 'D2T1', audio: { disc_number: 2, track_number: 1 } }),
    ];
    expect(titles(sortMediaItems(items, 'track_number', 'desc'))).toEqual(['D2T1', 'D1T2', 'D1T1']);
  });
});

describe('sortMediaItems — album', () => {
  it('breaks album ties by disc then track', () => {
    const items = [
      makeAudio({ title: 'T3', album: 'X', audio: { disc_number: 1, track_number: 3 } }),
      makeAudio({ title: 'T1', album: 'X', audio: { disc_number: 1, track_number: 1 } }),
      makeAudio({ title: 'T2', album: 'X', audio: { disc_number: 1, track_number: 2 } }),
    ];
    expect(titles(sortMediaItems(items, 'album', 'asc'))).toEqual(['T1', 'T2', 'T3']);
  });
});

describe('sortMediaItems — album_artist', () => {
  it('falls back to artist when album_artist is null', () => {
    const items = [
      makeAudio({ title: 'Z', artist: 'Zed', audio: { album_artist: null } }),
      makeAudio({ title: 'A', artist: 'Alpha', audio: { album_artist: null } }),
    ];
    expect(titles(sortMediaItems(items, 'album_artist', 'asc'))).toEqual(['A', 'Z']);
  });

  it('prefers album_artist over artist', () => {
    const items = [
      makeAudio({ title: 'Z', artist: 'Alpha', audio: { album_artist: 'Zed' } }),
      makeAudio({ title: 'A', artist: 'Zed', audio: { album_artist: 'Alpha' } }),
    ];
    expect(titles(sortMediaItems(items, 'album_artist', 'asc'))).toEqual(['A', 'Z']);
  });
});

describe('sortMediaItems — does not mutate input', () => {
  it('returns a new array', () => {
    const items = [makeAudio({ title: 'B' }), makeAudio({ title: 'A' })];
    const sorted = sortMediaItems(items, 'title', 'asc');
    expect(sorted).not.toBe(items);
    expect(items[0].title).toBe('B');
  });
});
