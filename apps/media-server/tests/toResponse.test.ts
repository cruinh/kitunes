import { describe, it, expect, vi } from 'vitest';

// Prevent db/index.ts from executing (it requires DB_PATH env + real filesystem)
vi.mock('../src/db/index.js', () => ({ db: {} }));

import { toResponse } from '../src/routes/library.js';
import type { JoinedMediaRow } from '../src/routes/types.js';

const BASE_ROW: JoinedMediaRow = {
  id: 1,
  path: '/music/track.mp3',
  type: 'audio',
  mime_type: 'audio/mpeg',
  title: 'Test Track',
  duration: 180,
  group_id: null,
  added_at: '2024-01-01T00:00:00',
  is_favorite: 0,
  show_year: 0,
  last_played_at: null,
  play_count: null,
  timed_lyrics: null,
  year: null,
  parent_dir: '/music',
  // audio metadata
  genre: 'Rock',
  track_number: 1,
  disc_number: null,
  album_artist: null,
  artist: 'Test Artist',
  album: 'Test Album',
  // video metadata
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
  // tags
  tags_json: null,
};

describe('toResponse', () => {
  describe('audio item', () => {
    it('includes artist and album for audio', () => {
      const result = toResponse(BASE_ROW);
      expect(result.artist).toBe('Test Artist');
      expect(result.album).toBe('Test Album');
    });

    it('includes audio_metadata and sets video_metadata to null', () => {
      const result = toResponse(BASE_ROW);
      expect(result.audio_metadata).toEqual({
        genre: 'Rock',
        track_number: 1,
        disc_number: null,
        album_artist: null,
      });
      expect(result.video_metadata).toBeNull();
    });

    it('coerces is_favorite integer to boolean', () => {
      expect(toResponse({ ...BASE_ROW, is_favorite: 0 }).is_favorite).toBe(false);
      expect(toResponse({ ...BASE_ROW, is_favorite: 1 }).is_favorite).toBe(true);
    });

    it('coerces show_year integer to boolean', () => {
      expect(toResponse({ ...BASE_ROW, show_year: 0 }).show_year).toBe(false);
      expect(toResponse({ ...BASE_ROW, show_year: 1 }).show_year).toBe(true);
    });

    it('defaults play_count to 0 when null', () => {
      expect(toResponse({ ...BASE_ROW, play_count: null }).play_count).toBe(0);
      expect(toResponse({ ...BASE_ROW, play_count: 5 }).play_count).toBe(5);
    });

    it('sets has_timed_lyrics false when timed_lyrics is null', () => {
      expect(toResponse({ ...BASE_ROW, timed_lyrics: null }).has_timed_lyrics).toBe(false);
    });

    it('sets has_timed_lyrics true when timed_lyrics has content', () => {
      expect(toResponse({ ...BASE_ROW, timed_lyrics: '[00:01.00] Hello' }).has_timed_lyrics).toBe(true);
    });

    it('parses tags_json into an array', () => {
      const result = toResponse({ ...BASE_ROW, tags_json: '["rock","indie"]' });
      expect(result.tags).toEqual(['rock', 'indie']);
    });

    it('returns empty tags array when tags_json is null', () => {
      expect(toResponse({ ...BASE_ROW, tags_json: null }).tags).toEqual([]);
    });
  });

  describe('video item', () => {
    const VIDEO_ROW: JoinedMediaRow = {
      ...BASE_ROW,
      type: 'video',
      mime_type: 'video/mp4',
      path: '/video/film.mp4',
      artist: null,
      album: null,
      series: 'My Show',
      season: 2,
      episode: 5,
      air_date: '2023-06-01',
      video_type: 'TV Episode',
    };

    it('sets artist and album to null for video', () => {
      const result = toResponse(VIDEO_ROW);
      expect(result.artist).toBeNull();
      expect(result.album).toBeNull();
    });

    it('sets audio_metadata to null and includes video_metadata', () => {
      const result = toResponse(VIDEO_ROW);
      expect(result.audio_metadata).toBeNull();
      expect(result.video_metadata).toMatchObject({
        series: 'My Show',
        season: 2,
        episode: 5,
        air_date: '2023-06-01',
        video_type: 'TV Episode',
      });
    });
  });
});
