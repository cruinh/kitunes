import { Hono } from 'hono';
import type { Context } from 'hono';
import { db } from '../db/index.js';
import { buildUpdateSQL } from '../db/helpers.js';
import type { MediaRow } from './types.js';

type PlaylistRow = {
    id: number;
    name: string;
    description: string | null;
};

type PlaylistSummary = PlaylistRow & {
    item_count: number;
    content_type: 'audio' | 'video' | 'mixed' | 'empty';
};

type PlaylistDetail = PlaylistRow & {
    items: MediaRow[];
};

type IdParam = { id: string };
type ItemIdParams = { id: string; mediaId: string };

type SqliteValue = string | number | Buffer | null;

export const playlists = new Hono();

playlists.get('/', (c: Context) => {
    const rows = db.prepare(`
        SELECT p.*,
               COUNT(pi.id) AS item_count,
               CASE
                   WHEN COUNT(pi.id) = 0 THEN 'empty'
                   WHEN COUNT(DISTINCT mf.type) = 1 THEN MIN(mf.type)
                   ELSE 'mixed'
               END AS content_type
        FROM playlists p
        LEFT JOIN playlist_items pi ON pi.playlist_id = p.id
        LEFT JOIN media_files mf ON mf.id = pi.media_id
        GROUP BY p.id
    `).all() as PlaylistSummary[];
    return c.json(rows);
});

playlists.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const playlist = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow | undefined;
    if (!playlist) {
        return c.json({ error: 'Not found' }, 404);
    }

    const items = db.prepare(`
        SELECT mf.*
        FROM media_files mf
        JOIN playlist_items pi ON pi.media_id = mf.id
        WHERE pi.playlist_id = ?
        ORDER BY pi.position
    `).all(id) as MediaRow[];

    const result: PlaylistDetail = { ...playlist, items };
    return c.json(result);
});

playlists.post('/', async (c: Context) => {
    let body: { name: string; description?: string };
    try { body = await c.req.json<{ name: string; description?: string }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const result = db.prepare('INSERT INTO playlists (name, description) VALUES (?, ?)').run(
        body.name,
        body.description ?? null
    );

    const row = db.prepare('SELECT * FROM playlists WHERE id = ?').get(result.lastInsertRowid) as PlaylistRow;
    return c.json(row, 201);
});

playlists.patch('/:id', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { name?: string; description?: string | null };
    try { body = await c.req.json<{ name?: string; description?: string | null }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const update = buildUpdateSQL(['name', 'description'], body as Record<string, unknown>);
    if (!update) return c.json({ error: 'No fields to update' }, 400);

    update.values.push(id);
    const result = db.prepare(`UPDATE playlists SET ${update.setClauses} WHERE id = ?`).run(...update.values);

    if (result.changes === 0) {
        return c.json({ error: 'Not found' }, 404);
    }

    const row = db.prepare('SELECT * FROM playlists WHERE id = ?').get(id) as PlaylistRow;
    return c.json(row);
});

playlists.delete('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare('DELETE FROM playlists WHERE id = ?').run(id);

    if (result.changes === 0) {
        return c.json({ error: 'Not found' }, 404);
    }

    return new Response(null, { status: 204 });
});

playlists.post('/:id/items', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { media_ids: number[] };
    try { body = await c.req.json<{ media_ids: number[] }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const playlist = db.prepare('SELECT id FROM playlists WHERE id = ?').get(id);
    if (!playlist) {
        return c.json({ error: 'Not found' }, 404);
    }

    const maxPosition = (db.prepare('SELECT MAX(position) AS max FROM playlist_items WHERE playlist_id = ?').get(id) as { max: number | null }).max ?? -1;

    const insert = db.prepare('INSERT OR IGNORE INTO playlist_items (playlist_id, media_id, position) VALUES (?, ?, ?)');

    const run = db.transaction(() => {
        let position = maxPosition + 1;
        for (const mediaId of body.media_ids) {
            insert.run(id, mediaId, position);
            position++;
        }
    });

    run();
    return new Response(null, { status: 204 });
});

playlists.delete('/:id/items/:mediaId', (c: Context<any, string, { in: { param: ItemIdParams } }>) => {
    const id = Number(c.req.param('id'));
    const mediaId = Number(c.req.param('mediaId'));

    const result = db.prepare('DELETE FROM playlist_items WHERE playlist_id = ? AND media_id = ?').run(id, mediaId);

    if (result.changes === 0) {
        return c.json({ error: 'Not found' }, 404);
    }

    return new Response(null, { status: 204 });
});

playlists.put('/:id/items/order', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { ordered_ids: number[] };
    try { body = await c.req.json<{ ordered_ids: number[] }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const playlist = db.prepare('SELECT id FROM playlists WHERE id = ?').get(id);
    if (!playlist) {
        return c.json({ error: 'Not found' }, 404);
    }

    const update = db.prepare('UPDATE playlist_items SET position = ? WHERE playlist_id = ? AND media_id = ?');

    const run = db.transaction(() => {
        body.ordered_ids.forEach((mediaId, index) => {
            update.run(index, id, mediaId);
        });
    });

    run();
    return new Response(null, { status: 204 });
});
