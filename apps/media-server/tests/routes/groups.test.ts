import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTestDb } from '../helpers/db.js';
import { buildApp, seedAudioFile, seedVideoFile } from '../helpers/app.js';
import type Database from 'better-sqlite3';

let _db: Database.Database;
vi.mock('../../src/db/index.js', () => ({ get db() { return _db; } }));

const { groups } = await import('../../src/routes/groups.js');

const app = buildApp([{ path: '/groups', router: groups }]);

beforeEach(() => {
  _db = createTestDb();
});

function seedGroup(db: Database.Database, name: string, parentId?: number): number {
  return Number(
    db.prepare('INSERT INTO groups (name, parent_id) VALUES (?, ?)').run(name, parentId ?? null).lastInsertRowid
  );
}

// ─── POST /groups ─────────────────────────────────────────────────────────────

describe('POST /groups', () => {
  it('creates a root group', async () => {
    const res = await app.request('/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'My Albums' }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { id: number; name: string; parent_id: null };
    expect(body.name).toBe('My Albums');
    expect(body.parent_id).toBeNull();
    expect(typeof body.id).toBe('number');
  });

  it('creates a child group', async () => {
    const parentId = seedGroup(_db, 'Parent');
    const res = await app.request('/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Child', parent_id: parentId }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { parent_id: number };
    expect(body.parent_id).toBe(parentId);
  });
});

// ─── GET /groups/all ──────────────────────────────────────────────────────────

describe('GET /groups/all', () => {
  it('returns empty array when no groups exist', async () => {
    const res = await app.request('/groups/all');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns all groups regardless of nesting', async () => {
    const parentId = seedGroup(_db, 'Parent');
    seedGroup(_db, 'Child', parentId);
    const res = await app.request('/groups/all');
    const body = await res.json() as { name: string }[];
    expect(body).toHaveLength(2);
  });
});

// ─── GET /groups (root list with nested children) ────────────────────────────

describe('GET /groups', () => {
  it('returns empty array when no groups exist', async () => {
    const res = await app.request('/groups');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns root groups with children embedded', async () => {
    const parentId = seedGroup(_db, 'Parent');
    seedGroup(_db, 'Child', parentId);
    const res = await app.request('/groups');
    const body = await res.json() as { name: string; children: { name: string }[] }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.name).toBe('Parent');
    expect(body[0]!.children).toHaveLength(1);
    expect(body[0]!.children[0]!.name).toBe('Child');
  });

  it('labels an empty group with content_type "empty"', async () => {
    seedGroup(_db, 'Empty');
    const res = await app.request('/groups');
    const body = await res.json() as { content_type: string }[];
    expect(body[0]!.content_type).toBe('empty');
  });

  it('labels a group containing only audio as content_type "audio"', async () => {
    const gid = seedGroup(_db, 'Music');
    seedAudioFile(_db, { group_id: gid });
    const res = await app.request('/groups');
    const body = await res.json() as { content_type: string }[];
    expect(body[0]!.content_type).toBe('audio');
  });

  it('labels a group containing only video as content_type "video"', async () => {
    const gid = seedGroup(_db, 'Films');
    seedVideoFile(_db, { group_id: gid });
    const res = await app.request('/groups');
    const body = await res.json() as { content_type: string }[];
    expect(body[0]!.content_type).toBe('video');
  });

  it('labels a group containing both types as content_type "mixed"', async () => {
    const gid = seedGroup(_db, 'Mixed');
    seedAudioFile(_db, { group_id: gid });
    seedVideoFile(_db, { path: '/v/f.mp4', group_id: gid });
    const res = await app.request('/groups');
    const body = await res.json() as { content_type: string }[];
    expect(body[0]!.content_type).toBe('mixed');
  });

  it('does not include grandchildren in the root response', async () => {
    const parentId = seedGroup(_db, 'Parent');
    const childId = seedGroup(_db, 'Child', parentId);
    seedGroup(_db, 'Grandchild', childId);
    const res = await app.request('/groups');
    const body = await res.json() as { name: string; children: unknown[] }[];
    expect(body).toHaveLength(1);
    expect(body[0]!.children).toHaveLength(1);
  });
});

// ─── GET /groups/root ─────────────────────────────────────────────────────────

describe('GET /groups/root', () => {
  it('returns a library root with empty content when nothing is seeded', async () => {
    const res = await app.request('/groups/root');
    expect(res.status).toBe(200);
    const body = await res.json() as { id: null; name: string; items: unknown[]; children: unknown[] };
    expect(body.id).toBeNull();
    expect(body.name).toBe('Library');
    expect(body.items).toEqual([]);
    expect(body.children).toEqual([]);
  });

  it('includes ungrouped items in the root', async () => {
    seedAudioFile(_db, { title: 'Loose Track' });
    const res = await app.request('/groups/root');
    const body = await res.json() as { items: { title: string }[] };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.title).toBe('Loose Track');
  });

  it('does not include grouped items in the root items list', async () => {
    const gid = seedGroup(_db, 'A Group');
    seedAudioFile(_db, { title: 'In Group', group_id: gid });
    const res = await app.request('/groups/root');
    const body = await res.json() as { items: unknown[] };
    expect(body.items).toHaveLength(0);
  });
});

// ─── GET /groups/:id ─────────────────────────────────────────────────────────

describe('GET /groups/:id', () => {
  it('returns 404 for a non-existent group', async () => {
    const res = await app.request('/groups/999');
    expect(res.status).toBe(404);
  });

  it('returns the group detail with children and items', async () => {
    const parentId = seedGroup(_db, 'Parent');
    seedGroup(_db, 'Child', parentId);
    seedAudioFile(_db, { title: 'Track', group_id: parentId });

    const res = await app.request(`/groups/${parentId}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { name: string; children: { name: string }[]; items: { title: string }[] };
    expect(body.name).toBe('Parent');
    expect(body.children).toHaveLength(1);
    expect(body.children[0]!.name).toBe('Child');
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.title).toBe('Track');
  });
});

// ─── GET /groups/:id/subtree ──────────────────────────────────────────────────

describe('GET /groups/:id/subtree', () => {
  it('returns an empty array for a group with no children', async () => {
    const id = seedGroup(_db, 'Leaf');
    const res = await app.request(`/groups/${id}/subtree`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns all descendants recursively', async () => {
    const root = seedGroup(_db, 'Root');
    const child = seedGroup(_db, 'Child', root);
    seedGroup(_db, 'Grandchild', child);

    const res = await app.request(`/groups/${root}/subtree`);
    const body = await res.json() as { name: string }[];
    expect(body).toHaveLength(2);
    const names = body.map((g) => g.name).sort();
    expect(names).toEqual(['Child', 'Grandchild']);
  });
});

// ─── PATCH /groups/:id ───────────────────────────────────────────────────────

describe('PATCH /groups/:id', () => {
  it('returns 404 for a non-existent group', async () => {
    const res = await app.request('/groups/999', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Name' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 400 when no valid fields are provided', async () => {
    const id = seedGroup(_db, 'Original');
    const res = await app.request(`/groups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unknown: 'field' }),
    });
    expect(res.status).toBe(400);
  });

  it('renames a group', async () => {
    const id = seedGroup(_db, 'Old Name');
    const res = await app.request(`/groups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Name' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { name: string };
    expect(body.name).toBe('New Name');
  });

  it('re-parents a group', async () => {
    const newParentId = seedGroup(_db, 'New Parent');
    const id = seedGroup(_db, 'Orphan');
    const res = await app.request(`/groups/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_id: newParentId }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { parent_id: number };
    expect(body.parent_id).toBe(newParentId);
  });
});

// ─── DELETE /groups/:id ───────────────────────────────────────────────────────

describe('DELETE /groups/:id', () => {
  it('returns 404 for a non-existent group', async () => {
    const res = await app.request('/groups/999', { method: 'DELETE' });
    expect(res.status).toBe(404);
  });

  it('deletes a group and returns 204', async () => {
    const id = seedGroup(_db, 'To Delete');
    const res = await app.request(`/groups/${id}`, { method: 'DELETE' });
    expect(res.status).toBe(204);
    const check = await app.request(`/groups/${id}`);
    expect(check.status).toBe(404);
  });

  it('cascade-deletes child groups', async () => {
    const parentId = seedGroup(_db, 'Parent');
    seedGroup(_db, 'Child', parentId);
    await app.request(`/groups/${parentId}`, { method: 'DELETE' });
    const res = await app.request('/groups/all');
    expect(await res.json()).toEqual([]);
  });
});
