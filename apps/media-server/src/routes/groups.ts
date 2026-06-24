import { Hono } from "hono";
import type { Context } from 'hono';
import { db } from "../db/index.js";
import { buildUpdateSQL } from '../db/helpers.js';
import type { GroupRow, JoinedMediaRow } from './types.js';
import { SELECT_JOINED, toResponse } from './library.js';

export type ContentType = 'audio' | 'video' | 'mixed' | 'empty';

type GroupWithType = GroupRow & { content_type: ContentType };

type GroupWithChildren = GroupWithType & {
    children: GroupWithType[];
};

type GroupDetail = GroupWithType & {
    children: GroupWithType[];
    items: ReturnType<typeof toResponse>[];
};

type IdParam = { id: string };

// Computes content_type and aggregate metadata for each group based on all
// media_files in its subtree (the group itself plus all descendants, recursively).
//
// Aggregate columns use COUNT(DISTINCT …) which ignores NULLs:
//   = 0  → all values are NULL → return NULL (nothing to show)
//   = 1  → all non-null values are identical → return that value
//   > 1  → values differ → return 'Various'
export const DESCENDANTS_CTE = `
    descendants(ancestor_id, group_id) AS (
        SELECT id, id FROM groups
        UNION ALL
        SELECT d.ancestor_id, g.id
        FROM descendants d
        JOIN groups g ON g.parent_id = d.group_id
    )
`;

export const GROUP_WITH_TYPE_SQL = `
    WITH RECURSIVE ${DESCENDANTS_CTE}
    SELECT
        g.*,
        CASE WHEN MAX(gca.id) IS NOT NULL THEN 1 ELSE 0 END AS has_cover_art,
        CASE
            WHEN COUNT(m.id) = 0 THEN 'empty'
            WHEN SUM(CASE WHEN m.type = 'audio' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'audio'
            WHEN SUM(CASE WHEN m.type = 'video' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'video'
            ELSE 'mixed'
        END AS content_type,
        CASE
            WHEN COUNT(DISTINCT COALESCE(am.album_artist, am.artist)) = 0 THEN NULL
            WHEN COUNT(DISTINCT COALESCE(am.album_artist, am.artist)) = 1 THEN MIN(COALESCE(am.album_artist, am.artist))
            ELSE 'Various'
        END AS agg_artist,
        CASE
            WHEN COUNT(DISTINCT am.album) = 0 THEN NULL
            WHEN COUNT(DISTINCT am.album) = 1 THEN MIN(am.album)
            ELSE 'Various'
        END AS agg_album,
        CASE
            WHEN COUNT(DISTINCT vm.video_type) = 0 THEN NULL
            WHEN COUNT(DISTINCT vm.video_type) = 1 THEN MIN(vm.video_type)
            ELSE 'Various'
        END AS agg_video_type,
        CASE
            WHEN COUNT(DISTINCT vm.series) = 0 THEN NULL
            WHEN COUNT(DISTINCT vm.series) = 1 THEN MIN(vm.series)
            ELSE 'Various'
        END AS agg_series,
        CASE
            WHEN COUNT(DISTINCT vm.season) = 0 THEN NULL
            WHEN COUNT(DISTINCT vm.season) = 1 THEN CAST(MIN(vm.season) AS TEXT)
            ELSE 'Various'
        END AS agg_season
    FROM groups g
    LEFT JOIN group_cover_art gca ON gca.group_id = g.id
    LEFT JOIN descendants d ON d.ancestor_id = g.id
    LEFT JOIN media_files m ON m.group_id = d.group_id
    LEFT JOIN audio_metadata am ON am.media_file_id = m.id
    LEFT JOIN video_metadata vm ON vm.media_file_id = m.id
`;

export const groups = new Hono();

groups.get('/all', (c: Context) => {
    const rows = db.prepare('SELECT * FROM groups ORDER BY name ASC').all() as GroupRow[];
    return c.json(rows);
});

groups.get('/', (c: Context) => {
    const roots = db.prepare(
        `${GROUP_WITH_TYPE_SQL} WHERE g.parent_id IS NULL GROUP BY g.id ORDER BY g.name ASC`
    ).all() as GroupWithType[];

    const getChildren = db.prepare(
        `${GROUP_WITH_TYPE_SQL} WHERE g.parent_id = ? GROUP BY g.id ORDER BY g.name ASC`
    );

    const result: GroupWithChildren[] = roots.map((group) => ({
        ...group,
        children: getChildren.all(group.id) as GroupWithType[],
    }));

    return c.json(result);
});

groups.get('/root', (c: Context) => {
    const agg = db.prepare(`
        SELECT
            CASE
                WHEN COUNT(m.id) = 0 THEN 'empty'
                WHEN SUM(CASE WHEN m.type = 'audio' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'audio'
                WHEN SUM(CASE WHEN m.type = 'video' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'video'
                ELSE 'mixed'
            END AS content_type,
            CASE
                WHEN COUNT(DISTINCT COALESCE(am.album_artist, am.artist)) = 0 THEN NULL
                WHEN COUNT(DISTINCT COALESCE(am.album_artist, am.artist)) = 1 THEN MIN(COALESCE(am.album_artist, am.artist))
                ELSE 'Various'
            END AS agg_artist,
            CASE
                WHEN COUNT(DISTINCT m.album) = 0 THEN NULL
                WHEN COUNT(DISTINCT m.album) = 1 THEN MIN(m.album)
                ELSE 'Various'
            END AS agg_album,
            CASE
                WHEN COUNT(DISTINCT vm.video_type) = 0 THEN NULL
                WHEN COUNT(DISTINCT vm.video_type) = 1 THEN MIN(vm.video_type)
                ELSE 'Various'
            END AS agg_video_type,
            CASE
                WHEN COUNT(DISTINCT vm.series) = 0 THEN NULL
                WHEN COUNT(DISTINCT vm.series) = 1 THEN MIN(vm.series)
                ELSE 'Various'
            END AS agg_series,
            CASE
                WHEN COUNT(DISTINCT vm.season) = 0 THEN NULL
                WHEN COUNT(DISTINCT vm.season) = 1 THEN CAST(MIN(vm.season) AS TEXT)
                ELSE 'Various'
            END AS agg_season
        FROM media_files m
        LEFT JOIN audio_metadata am ON am.media_file_id = m.id
        LEFT JOIN video_metadata vm ON vm.media_file_id = m.id
    `).get() as { content_type: ContentType; agg_artist: string | null; agg_album: string | null; agg_video_type: string | null; agg_series: string | null; agg_season: string | null };

    const children = db.prepare(
        `${GROUP_WITH_TYPE_SQL} WHERE g.parent_id IS NULL GROUP BY g.id ORDER BY g.name ASC`
    ).all() as GroupWithType[];

    const items = (db.prepare(`${SELECT_JOINED} WHERE m.group_id IS NULL`).all() as JoinedMediaRow[]).map(toResponse);

    return c.json({
        id: null,
        name: 'Library',
        parent_id: null,
        has_cover_art: 0,
        ...agg,
        children,
        items,
    });
});

groups.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const group = db.prepare(
        `${GROUP_WITH_TYPE_SQL} WHERE g.id = ? GROUP BY g.id`
    ).get(id) as GroupWithType | undefined;
    if (!group) {
        return c.json({ error: 'Not found' }, 404);
    }

    const children = db.prepare(
        `${GROUP_WITH_TYPE_SQL} WHERE g.parent_id = ? GROUP BY g.id ORDER BY g.name ASC`
    ).all(id) as GroupWithType[];

    const items = (db.prepare(`${SELECT_JOINED} WHERE m.group_id = ?`).all(id) as JoinedMediaRow[]).map(toResponse);

    const result: GroupDetail = { ...group, children, items };
    return c.json(result);
});

// ─── GET /library-groups/:id/subtree ─────────────────────────────────────────

groups.get('/:id/subtree', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const rows = db.prepare(`
        WITH RECURSIVE sub(id) AS (
            SELECT id FROM groups WHERE parent_id = ?
            UNION ALL
            SELECT g.id FROM groups g JOIN sub s ON g.parent_id = s.id
        )
        SELECT id, name, parent_id FROM groups WHERE id IN (SELECT id FROM sub)
        ORDER BY name ASC
    `).all(id) as { id: number; name: string; parent_id: number | null }[];
    return c.json(rows);
});

groups.post('/', async (c: Context) => {
    let body: { name: string; parent_id?: number };
    try { body = await c.req.json<{ name: string; parent_id?: number }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const result = db.prepare('INSERT INTO groups (name, parent_id) VALUES (?, ?)').run(
        body.name,
        body.parent_id ?? null
    );

    const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(result.lastInsertRowid) as GroupRow;
    return c.json(row, 201);
});

groups.patch('/:id', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { name?: string; parent_id?: number | null };
    try { body = await c.req.json<{ name?: string; parent_id?: number | null }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const update = buildUpdateSQL(['name', 'parent_id'], body as Record<string, unknown>);
    if (!update) return c.json({ error: 'No fields to update' }, 400);

    update.values.push(id);
    const result = db.prepare(`UPDATE groups SET ${update.setClauses} WHERE id = ?`).run(...update.values);

    if (result.changes === 0) {
        return c.json({ error: 'Not found' }, 404);
    }

    const row = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as GroupRow;
    return c.json(row);
});

// ─── Group cover art ─────────────────────────────────────────────────────────

type GroupCoverArtRow = { id: number; group_id: number; mime: string; data: Buffer };

groups.get('/:id/artwork', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare('SELECT * FROM group_cover_art WHERE group_id = ?').get(id) as GroupCoverArtRow | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    return new Response(row.data, {
        status: 200,
        headers: {
            'Content-Type': row.mime,
            'Content-Length': String(row.data.length),
            'Cache-Control': 'max-age=86400',
        },
    });
});

groups.put('/:id/artwork', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const exists = db.prepare('SELECT id FROM groups WHERE id = ?').get(id);
    if (!exists) return c.json({ error: 'Not found' }, 404);

    const body = await c.req.parseBody();
    const file = body['image'];
    if (!file || typeof file === 'string') return c.json({ error: 'Expected multipart field "image"' }, 400);

    const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    const MAX_SIZE = 10 * 1024 * 1024;
    const mime = (file as File).type;
    if (!ALLOWED_MIMES.has(mime)) return c.json({ error: 'Image must be JPEG, PNG, WebP, or GIF' }, 415);
    if ((file as File).size > MAX_SIZE) return c.json({ error: 'Image must be 10 MB or smaller' }, 413);

    const buffer = Buffer.from(await (file as File).arrayBuffer());
    db.prepare(`
        INSERT INTO group_cover_art (group_id, mime, data) VALUES (?, ?, ?)
        ON CONFLICT(group_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
    `).run(id, mime, buffer);

    return new Response(null, { status: 204 });
});

groups.delete('/:id/artwork', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    db.prepare('DELETE FROM group_cover_art WHERE group_id = ?').run(id);
    return new Response(null, { status: 204 });
});

groups.delete('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare('DELETE FROM groups WHERE id = ?').run(id);

    if (result.changes === 0) {
        return c.json({ error: 'Not found' }, 404);
    }

    return new Response(null, { status: 204 });
});
