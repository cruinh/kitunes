import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestDb } from '../helpers/db.js';
import { buildApp, seedVideoFile } from '../helpers/app.js';
import type Database from 'better-sqlite3';

let _db: Database.Database;
vi.mock('../../src/db/index.js', () => ({ get db() { return _db; } }));

const { videoRouter } = await import('../../src/routes/video.js');

const app = buildApp([{ path: '/video', router: videoRouter }]);

beforeEach(() => {
  _db = createTestDb();
});

// ─── GET /video/movies ────────────────────────────────────────────────────────

describe('GET /video/movies', () => {
  it('returns an empty array when no movies exist', async () => {
    const res = await app.request('/video/movies');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns only items with video_type "Movie"', async () => {
    seedVideoFile(_db, { path: '/a.mp4', title: 'Film', video_type: 'Movie' });
    seedVideoFile(_db, { path: '/b.mp4', title: 'Episode', video_type: 'TV Episode', series: 'Show' });
    const res = await app.request('/video/movies');
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('Film');
  });

  it('returns movies sorted by title case-insensitively', async () => {
    seedVideoFile(_db, { path: '/z.mp4', title: 'Zebra', video_type: 'Movie' });
    seedVideoFile(_db, { path: '/a.mp4', title: 'apple', video_type: 'Movie' });
    const res = await app.request('/video/movies');
    const body = await res.json() as { title: string }[];
    expect(body[0]!.title).toBe('apple');
    expect(body[1]!.title).toBe('Zebra');
  });
});

// ─── GET /video/tv-shows ──────────────────────────────────────────────────────

describe('GET /video/tv-shows', () => {
  it('returns an empty array when no TV episodes exist', async () => {
    const res = await app.request('/video/tv-shows');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('groups episodes by series', async () => {
    seedVideoFile(_db, { path: '/s1e1.mp4', series: 'Show A', video_type: 'TV Episode', season: 1, episode: 1 });
    seedVideoFile(_db, { path: '/s1e2.mp4', series: 'Show A', video_type: 'TV Episode', season: 1, episode: 2 });
    seedVideoFile(_db, { path: '/t1e1.mp4', series: 'Show B', video_type: 'TV Episode', season: 1, episode: 1 });
    const res = await app.request('/video/tv-shows');
    const body = await res.json() as { series: string; episode_count: number }[];
    expect(body).toHaveLength(2);
    const showA = body.find((s) => s.series === 'Show A');
    expect(showA?.episode_count).toBe(2);
  });

  it('excludes items without a series', async () => {
    seedVideoFile(_db, { path: '/noseries.mp4', video_type: 'TV Episode' });
    const res = await app.request('/video/tv-shows');
    expect(await res.json()).toEqual([]);
  });
});

// ─── GET /video/tv-shows/:id/seasons ─────────────────────────────────────────

describe('GET /video/tv-shows/:id/seasons', () => {
  it('returns 404 when the representative id does not exist', async () => {
    const res = await app.request('/video/tv-shows/999/seasons');
    expect(res.status).toBe(404);
  });

  it('returns seasons for a show', async () => {
    const ep1 = seedVideoFile(_db, { path: '/s1e1.mp4', series: 'My Show', video_type: 'TV Episode', season: 1, episode: 1 });
    seedVideoFile(_db, { path: '/s2e1.mp4', series: 'My Show', video_type: 'TV Episode', season: 2, episode: 1 });

    const res = await app.request(`/video/tv-shows/${ep1}/seasons`);
    expect(res.status).toBe(200);
    const body = await res.json() as { season: number; episode_count: number }[];
    expect(body).toHaveLength(2);
    const s1 = body.find((s) => s.season === 1);
    expect(s1?.episode_count).toBe(1);
  });
});

// ─── GET /video/tv-shows/:id/season/:number ──────────────────────────────────

describe('GET /video/tv-shows/:id/season/:number', () => {
  it('returns 404 when the show does not exist', async () => {
    const res = await app.request('/video/tv-shows/999/season/1');
    expect(res.status).toBe(404);
  });

  it('returns episodes for a specific season', async () => {
    const ep1 = seedVideoFile(_db, { path: '/s1e1.mp4', title: 'S1E1', series: 'Show', video_type: 'TV Episode', season: 1, episode: 1 });
    seedVideoFile(_db, { path: '/s2e1.mp4', title: 'S2E1', series: 'Show', video_type: 'TV Episode', season: 2, episode: 1 });

    const res = await app.request(`/video/tv-shows/${ep1}/season/1`);
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('S1E1');
  });

  it('returns episodes with null season when season param is "null"', async () => {
    const ep = seedVideoFile(_db, { path: '/unset.mp4', title: 'No Season', series: 'Show', video_type: 'TV Episode' });
    seedVideoFile(_db, { path: '/s1.mp4', title: 'S1E1', series: 'Show', video_type: 'TV Episode', season: 1 });

    const res = await app.request(`/video/tv-shows/${ep}/season/null`);
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('No Season');
  });

  it('returns episodes ordered by episode number', async () => {
    const ep1 = seedVideoFile(_db, { path: '/e3.mp4', title: 'Ep 3', series: 'Show', video_type: 'TV Episode', season: 1, episode: 3 });
    seedVideoFile(_db, { path: '/e1.mp4', title: 'Ep 1', series: 'Show', video_type: 'TV Episode', season: 1, episode: 1 });
    seedVideoFile(_db, { path: '/e2.mp4', title: 'Ep 2', series: 'Show', video_type: 'TV Episode', season: 1, episode: 2 });

    const res = await app.request(`/video/tv-shows/${ep1}/season/1`);
    const body = await res.json() as { title: string }[];
    expect(body.map((e) => e.title)).toEqual(['Ep 1', 'Ep 2', 'Ep 3']);
  });
});

// ─── GET /video/tv-shows/:id/episodes ────────────────────────────────────────

describe('GET /video/tv-shows/:id/episodes', () => {
  it('returns 404 when the show does not exist', async () => {
    const res = await app.request('/video/tv-shows/999/episodes');
    expect(res.status).toBe(404);
  });

  it('returns all episodes for a show in season/episode order', async () => {
    const ep1 = seedVideoFile(_db, { path: '/s2e1.mp4', title: 'S2E1', series: 'Show', video_type: 'TV Episode', season: 2, episode: 1 });
    seedVideoFile(_db, { path: '/s1e1.mp4', title: 'S1E1', series: 'Show', video_type: 'TV Episode', season: 1, episode: 1 });

    const res = await app.request(`/video/tv-shows/${ep1}/episodes`);
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(2);
    expect(body[0]!.title).toBe('S1E1');
    expect(body[1]!.title).toBe('S2E1');
  });
});

// ─── GET /video/other ─────────────────────────────────────────────────────────

describe('GET /video/other', () => {
  it('returns an empty array when no "Other" videos exist', async () => {
    const res = await app.request('/video/other');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns videos with video_type "Other" or NULL', async () => {
    seedVideoFile(_db, { path: '/a.mp4', title: 'Typed Other', video_type: 'Other' });
    seedVideoFile(_db, { path: '/b.mp4', title: 'No Type' }); // video_type is NULL
    seedVideoFile(_db, { path: '/c.mp4', title: 'A Movie', video_type: 'Movie' });
    const res = await app.request('/video/other');
    const body = await res.json() as { title: string }[];
    const titles = body.map((v) => v.title).sort();
    expect(titles).toEqual(['No Type', 'Typed Other']);
  });
});
