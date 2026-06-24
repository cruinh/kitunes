import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestDb } from '../helpers/db.js';
import { buildApp, seedAudioFile } from '../helpers/app.js';
import type Database from 'better-sqlite3';

let _db: Database.Database;
vi.mock('../../src/db/index.js', () => ({ get db() { return _db; } }));

const { musicRouter } = await import('../../src/routes/music.js');

const app = buildApp([{ path: '/music', router: musicRouter }]);

beforeEach(() => {
  _db = createTestDb();
});

// ─── GET /music/artists ───────────────────────────────────────────────────────

describe('GET /music/artists', () => {
  it('returns an empty array when no audio exists', async () => {
    const res = await app.request('/music/artists');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns artists sorted case-insensitively', async () => {
    seedAudioFile(_db, { path: '/b.mp3', artist: 'Zebra' });
    seedAudioFile(_db, { path: '/a.mp3', artist: 'apple' });
    const res = await app.request('/music/artists');
    const body = await res.json() as { name: string }[];
    expect(body[0]!.name).toBe('apple');
    expect(body[1]!.name).toBe('Zebra');
  });

  it('groups by album_artist when present, overriding track artist', async () => {
    seedAudioFile(_db, { path: '/a.mp3', artist: 'Track Artist', album_artist: 'Album Artist' });
    seedAudioFile(_db, { path: '/b.mp3', artist: 'Track Artist', album_artist: 'Album Artist' });
    const res = await app.request('/music/artists');
    const body = await res.json() as { name: string; track_count: number }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.name).toBe('Album Artist');
    expect(body[0]!.track_count).toBe(2);
  });

  it('excludes audio files with no artist', async () => {
    seedAudioFile(_db, { path: '/no-artist.mp3' }); // artist is null
    const res = await app.request('/music/artists');
    expect(await res.json()).toEqual([]);
  });

  it('reports album_count correctly', async () => {
    seedAudioFile(_db, { path: '/a.mp3', artist: 'Band', album: 'Album 1' });
    seedAudioFile(_db, { path: '/b.mp3', artist: 'Band', album: 'Album 2' });
    seedAudioFile(_db, { path: '/c.mp3', artist: 'Band', album: 'Album 1' });
    const res = await app.request('/music/artists');
    const body = await res.json() as { album_count: number; track_count: number }[];
    expect(body[0]!.album_count).toBe(2);
    expect(body[0]!.track_count).toBe(3);
  });
});

// ─── GET /music/albums ────────────────────────────────────────────────────────

describe('GET /music/albums', () => {
  it('returns an empty array when no audio with albums exists', async () => {
    seedAudioFile(_db); // no album
    const res = await app.request('/music/albums');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns albums sorted case-insensitively', async () => {
    seedAudioFile(_db, { path: '/a.mp3', artist: 'A', album: 'Zebra' });
    seedAudioFile(_db, { path: '/b.mp3', artist: 'A', album: 'apple' });
    const res = await app.request('/music/albums');
    const body = await res.json() as { album: string }[];
    expect(body[0]!.album).toBe('apple');
    expect(body[1]!.album).toBe('Zebra');
  });

  it('filters by artist when provided', async () => {
    seedAudioFile(_db, { path: '/a.mp3', artist: 'Band A', album: 'A Album' });
    seedAudioFile(_db, { path: '/b.mp3', artist: 'Band B', album: 'B Album' });
    const res = await app.request('/music/albums?artist=Band+A');
    const body = await res.json() as { album: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.album).toBe('A Album');
  });
});

// ─── GET /music/tags ──────────────────────────────────────────────────────────

describe('GET /music/tags', () => {
  it('returns only tags belonging to audio items', async () => {
    const audioId = seedAudioFile(_db, { path: '/a.mp3' });
    _db.prepare("INSERT INTO tags (name) VALUES ('rock'), ('jazz')").run();
    _db.prepare('INSERT INTO media_tags (media_file_id, tag_id) SELECT ?, id FROM tags').run(audioId);
    const res = await app.request('/music/tags');
    const body = await res.json() as string[];
    expect(body).toEqual(['jazz', 'rock']);
  });
});

// ─── GET /music/artists/:name/items ──────────────────────────────────────────

describe('GET /music/artists/:name/items', () => {
  it('returns tracks for the given artist', async () => {
    seedAudioFile(_db, { path: '/a.mp3', title: 'Track 1', artist: 'The Band' });
    seedAudioFile(_db, { path: '/b.mp3', title: 'Track 2', artist: 'Other' });
    const res = await app.request('/music/artists/The%20Band/items');
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('Track 1');
  });

  it('returns an empty array for an unknown artist', async () => {
    const res = await app.request('/music/artists/Unknown/items');
    expect(await res.json()).toEqual([]);
  });

  it('orders tracks by album, disc number, track number', async () => {
    seedAudioFile(_db, { path: '/c.mp3', title: 'C', artist: 'Band', album: 'A', disc_number: 1, track_number: 3 });
    seedAudioFile(_db, { path: '/a.mp3', title: 'A', artist: 'Band', album: 'A', disc_number: 1, track_number: 1 });
    seedAudioFile(_db, { path: '/b.mp3', title: 'B', artist: 'Band', album: 'A', disc_number: 1, track_number: 2 });
    const res = await app.request('/music/artists/Band/items');
    const body = await res.json() as { title: string }[];
    expect(body.map((t) => t.title)).toEqual(['A', 'B', 'C']);
  });
});

// ─── GET /music/albums/:name/items ───────────────────────────────────────────

describe('GET /music/albums/:name/items', () => {
  it('returns tracks for the given album', async () => {
    seedAudioFile(_db, { path: '/a.mp3', title: 'T1', artist: 'Band', album: 'Great LP' });
    seedAudioFile(_db, { path: '/b.mp3', title: 'T2', artist: 'Band', album: 'Other LP' });
    const res = await app.request('/music/albums/Great%20LP/items?artist=Band');
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('T1');
  });

  it('returns an empty array for an unknown album', async () => {
    const res = await app.request('/music/albums/Unknown/items?artist=Band');
    expect(await res.json()).toEqual([]);
  });
});
