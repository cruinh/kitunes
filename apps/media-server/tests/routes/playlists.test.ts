import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestDb } from '../helpers/db.js';
import { buildApp, seedAudioFile } from '../helpers/app.js';
import type Database from 'better-sqlite3';

let _db: Database.Database;
vi.mock('../../src/db/index.js', () => ({ get db() { return _db; } }));

const { playlists } = await import('../../src/routes/playlists.js');

const app = buildApp([{ path: '/playlists', router: playlists }]);

beforeEach(() => {
  _db = createTestDb();
});

function seedPlaylist(db: Database.Database, name: string, description?: string): number {
  return Number(
    db.prepare('INSERT INTO playlists (name, description) VALUES (?, ?)').run(name, description ?? null).lastInsertRowid
  );
}

async function createPlaylist(name: string): Promise<number> {
  const res = await app.request('/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return ((await res.json()) as { id: number }).id;
}

// ─── GET /playlists ───────────────────────────────────────────────────────────

describe('GET /playlists', () => {
  it('returns an empty array when no playlists exist', async () => {
    const res = await app.request('/playlists');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns playlists with item_count', async () => {
    seedPlaylist(_db, 'My Mix');
    const res = await app.request('/playlists');
    const body = await res.json() as { name: string; item_count: number; content_type: string }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.name).toBe('My Mix');
    expect(body[0]!.item_count).toBe(0);
    expect(body[0]!.content_type).toBe('empty');
  });

  it('reflects item_count after adding items', async () => {
    const plId = seedPlaylist(_db, 'Mix');
    const mediaId = seedAudioFile(_db);
    _db.prepare('INSERT INTO playlist_items (playlist_id, media_id, position) VALUES (?, ?, 0)').run(plId, mediaId);
    const res = await app.request('/playlists');
    const body = await res.json() as { item_count: number; content_type: string }[];
    expect(body[0]!.item_count).toBe(1);
    expect(body[0]!.content_type).toBe('audio');
  });
});

// ─── GET /playlists/:id ───────────────────────────────────────────────────────

describe('GET /playlists/:id', () => {
  it('returns 404 for a non-existent playlist', async () => {
    const res = await app.request('/playlists/999');
    expect(res.status).toBe(404);
  });

  it('returns playlist detail with ordered items', async () => {
    const plId = seedPlaylist(_db, 'My Mix');
    const id1 = seedAudioFile(_db, { path: '/a.mp3', title: 'First' });
    const id2 = seedAudioFile(_db, { path: '/b.mp3', title: 'Second' });
    _db.prepare('INSERT INTO playlist_items (playlist_id, media_id, position) VALUES (?, ?, ?)').run(plId, id2, 0);
    _db.prepare('INSERT INTO playlist_items (playlist_id, media_id, position) VALUES (?, ?, ?)').run(plId, id1, 1);

    const res = await app.request(`/playlists/${plId}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { name: string; items: { title: string }[] };
    expect(body.name).toBe('My Mix');
    expect(body.items[0]!.title).toBe('Second');
    expect(body.items[1]!.title).toBe('First');
  });
});

// ─── POST /playlists ──────────────────────────────────────────────────────────

describe('POST /playlists', () => {
  it('creates a playlist and returns 201', async () => {
    const res = await app.request('/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Chill Vibes', description: 'Sunday morning' }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { name: string; description: string };
    expect(body.name).toBe('Chill Vibes');
    expect(body.description).toBe('Sunday morning');
  });

  it('creates a playlist without a description', async () => {
    const res = await app.request('/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Simple' }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { description: null };
    expect(body.description).toBeNull();
  });
});

// ─── PATCH /playlists/:id ─────────────────────────────────────────────────────

describe('PATCH /playlists/:id', () => {
  it('returns 404 for a non-existent playlist', async () => {
    const res = await app.request('/playlists/999', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New' }),
    });
    expect(res.status).toBe(404);
  });

  it('renames a playlist', async () => {
    const id = seedPlaylist(_db, 'Old Name');
    const res = await app.request(`/playlists/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Name' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { name: string };
    expect(body.name).toBe('New Name');
  });
});

// ─── DELETE /playlists/:id ────────────────────────────────────────────────────

describe('DELETE /playlists/:id', () => {
  it('returns 404 for a non-existent playlist', async () => {
    const res = await app.request('/playlists/999', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });

  it('deletes a playlist and returns 204', async () => {
    const id = seedPlaylist(_db, 'To Delete');
    const res = await app.request(`/playlists/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(204);
    const check = await app.request(`/playlists/${id}`);
    expect(check.status).toBe(404);
  });
});

// ─── POST /playlists/:id/items ────────────────────────────────────────────────

describe('POST /playlists/:id/items', () => {
  it('returns 404 when playlist does not exist', async () => {
    const mediaId = seedAudioFile(_db);
    const res = await app.request('/playlists/999/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [mediaId] }),
    });
    expect(res.status).toBe(404);
  });

  it('adds items to a playlist and returns 204', async () => {
    const plId = await createPlaylist('Mix');
    const id1 = seedAudioFile(_db, { path: '/a.mp3' });
    const id2 = seedAudioFile(_db, { path: '/b.mp3' });

    const res = await app.request(`/playlists/${plId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [id1, id2] }),
    });
    expect(res.status).toBe(204);

    const detail = await (await app.request(`/playlists/${plId}`)).json() as { items: unknown[] };
    expect(detail.items).toHaveLength(2);
  });

  it('ignores duplicate item additions', async () => {
    const plId = await createPlaylist('Mix');
    const mediaId = seedAudioFile(_db);
    await app.request(`/playlists/${plId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [mediaId] }),
    });
    await app.request(`/playlists/${plId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [mediaId] }),
    });

    const detail = await (await app.request(`/playlists/${plId}`)).json() as { items: unknown[] };
    expect(detail.items).toHaveLength(1);
  });
});

// ─── DELETE /playlists/:id/items/:mediaId ─────────────────────────────────────

describe('DELETE /playlists/:id/items/:mediaId', () => {
  it('returns 404 when the item is not in the playlist', async () => {
    const plId = await createPlaylist('Mix');
    const res = await app.request(`/playlists/${plId}/items/999`, { method: 'DELETE' });
    expect(res.status).toBe(404);
  });

  it('removes an item from a playlist', async () => {
    const plId = await createPlaylist('Mix');
    const mediaId = seedAudioFile(_db);
    await app.request(`/playlists/${plId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [mediaId] }),
    });

    const res = await app.request(`/playlists/${plId}/items/${mediaId}`, { method: 'DELETE' });
    expect(res.status).toBe(204);

    const detail = await (await app.request(`/playlists/${plId}`)).json() as { items: unknown[] };
    expect(detail.items).toHaveLength(0);
  });
});

// ─── PUT /playlists/:id/items/order ──────────────────────────────────────────

describe('PUT /playlists/:id/items/order', () => {
  it('returns 404 when playlist does not exist', async () => {
    const res = await app.request('/playlists/999/items/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_ids: [] }),
    });
    expect(res.status).toBe(404);
  });

  it('reorders items', async () => {
    const plId = await createPlaylist('Mix');
    const id1 = seedAudioFile(_db, { path: '/a.mp3', title: 'Alpha' });
    const id2 = seedAudioFile(_db, { path: '/b.mp3', title: 'Beta' });
    await app.request(`/playlists/${plId}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ media_ids: [id1, id2] }),
    });

    await app.request(`/playlists/${plId}/items/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_ids: [id2, id1] }),
    });

    const detail = await (await app.request(`/playlists/${plId}`)).json() as { items: { title: string }[] };
    expect(detail.items[0]!.title).toBe('Beta');
    expect(detail.items[1]!.title).toBe('Alpha');
  });
});
