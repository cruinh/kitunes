import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestDb } from '../helpers/db.js';
import { buildApp, seedAudioFile } from '../helpers/app.js';
import type Database from 'better-sqlite3';

let _db: Database.Database;
vi.mock('../../src/db/index.js', () => ({ get db() { return _db; } }));

// Import routes AFTER the mock is registered
const { library } = await import('../../src/routes/library.js');

const app = buildApp([{ path: '/library', router: library }]);

beforeEach(() => {
  _db = createTestDb();
});

describe('GET /library', () => {
  it('returns an empty array when no items exist', async () => {
    const res = await app.request('/library');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns seeded items', async () => {
    seedAudioFile(_db, { title: 'My Track' });
    const res = await app.request('/library');
    const body = await res.json() as { title: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.title).toBe('My Track');
  });
});

describe('GET /library/:id', () => {
  it('returns 404 for a non-existent item', async () => {
    const res = await app.request('/library/999');
    expect(res.status).toBe(404);
  });

  it('returns the item when it exists', async () => {
    const id = seedAudioFile(_db, { title: 'Found Track' });
    const res = await app.request(`/library/${id}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { id: number; title: string };
    expect(body.id).toBe(id);
    expect(body.title).toBe('Found Track');
  });
});

describe('PATCH /library/:id', () => {
  it('returns 404 for a non-existent item', async () => {
    const res = await app.request('/library/999', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'New Title' }),
    });
    expect(res.status).toBe(404);
  });

  it('updates the title', async () => {
    const id = seedAudioFile(_db, { title: 'Old Title' });
    const res = await app.request(`/library/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'New Title' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string };
    expect(body.title).toBe('New Title');
  });

  it('updates artist only', async () => {
    const id = seedAudioFile(_db, { title: 'Track' });
    const res = await app.request(`/library/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artist: 'New Artist' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { artist: string };
    expect(body.artist).toBe('New Artist');
  });

  it('updates artist and album together', async () => {
    const id = seedAudioFile(_db, { title: 'Track' });
    const res = await app.request(`/library/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artist: 'The Band', album: 'The Album' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { artist: string; album: string };
    expect(body.artist).toBe('The Band');
    expect(body.album).toBe('The Album');
  });

  it('returns 400 when no valid fields are provided', async () => {
    const id = seedAudioFile(_db);
    const res = await app.request(`/library/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unknown_field: 'value' }),
    });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /library/:id', () => {
  it('returns 404 for a non-existent item', async () => {
    const res = await app.request('/library/999', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });

  it('deletes an existing item and returns 204', async () => {
    const id = seedAudioFile(_db);
    const res = await app.request(`/library/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(204);
    const check = await app.request(`/library/${id}`);
    expect(check.status).toBe(404);
  });
});

describe('PUT /library/:id/tags', () => {
  it('sets tags on an item', async () => {
    const id = seedAudioFile(_db);
    const res = await app.request(`/library/${id}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags: ['rock', 'indie'] }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { tags: string[] };
    expect([...body.tags].sort()).toEqual(['indie', 'rock']);
  });

  it('replaces tags atomically on a second call', async () => {
    const id = seedAudioFile(_db);
    await app.request(`/library/${id}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags: ['rock', 'indie'] }),
    });
    const res = await app.request(`/library/${id}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags: ['jazz'] }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { tags: string[] };
    expect(body.tags).toEqual(['jazz']);
  });
});

describe('PATCH /library/:id/favorite', () => {
  it('toggles favorite on', async () => {
    const id = seedAudioFile(_db);
    const res = await app.request(`/library/${id}/favorite`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_favorite: true }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { is_favorite: boolean };
    expect(body.is_favorite).toBe(true);
  });
});

describe('GET /library/tags', () => {
  it('returns an empty array when no tags exist', async () => {
    const res = await app.request('/library/tags');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns distinct tags across items', async () => {
    const id1 = seedAudioFile(_db, { path: '/music/a.mp3' });
    const id2 = seedAudioFile(_db, { path: '/music/b.mp3' });
    await app.request(`/library/${id1}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags: ['rock', 'indie'] }),
    });
    await app.request(`/library/${id2}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags: ['rock', 'jazz'] }),
    });
    const res = await app.request('/library/tags');
    const tags = await res.json() as string[];
    expect(tags).toEqual(['indie', 'jazz', 'rock']);
  });
});
