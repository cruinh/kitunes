import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync, createWriteStream, unlinkSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import Busboy from 'busboy';
import { db } from '../db/index.js';
import { buildUpdateSQL } from '../db/helpers.js';
import { addSingleFile, addBatch } from '../lib/mediaService.js';
import { fetchTimedLyrics, type LyricLine } from '../lib/lrclib.js';
import { readAudioMetadata, readVideoMetadata } from '../lib/metadata.js';
import type { JoinedMediaRow } from './types.js';
import { GROUP_WITH_TYPE_SQL, DESCENDANTS_CTE } from './groups.js';

type PostBody = { path: string };
type PatchBody = { title?: string; artist?: string; album?: string; year?: number | null; show_year?: boolean };
type PatchGroupBody = { group_id: number | null };
type PatchAudioMetaBody = {
    genre?: string | null;
    track_number?: number | null;
    disc_number?: number | null;
    album_artist?: string | null;
};
type PatchVideoMetaBody = {
    series?: string | null;
    season?: number | null;
    episode?: number | null;
    air_date?: string | null;
    production_date?: string | null;
    rating?: string | null;
    resolution?: string | null;
    video_type?: string | null;
    tmdb_id?: number | null;
};

const VALID_VIDEO_TYPES = new Set(['Movie', 'TV Episode', 'Other']);

type IdParam = { id: string };
type SqliteValue = string | number | Buffer | null;

// ─── JOIN query ──────────────────────────────────────────────────────────────

export const SELECT_JOINED = `
    SELECT
        m.id, m.path, m.type, m.mime_type, m.title, m.duration, m.group_id, m.added_at,
        m.is_favorite, m.show_year, m.last_played_at, m.play_count, m.timed_lyrics, m.year, m.parent_dir,
        am.genre, am.track_number, am.disc_number, am.album_artist, am.artist, am.album,
        vm.series, vm.season, vm.episode, vm.air_date, vm.production_date,
        vm.rating, vm.resolution, vm.video_type, vm.video_codec, vm.tmdb_id,
        (SELECT json_group_array(t.name) FROM media_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.media_file_id = m.id ORDER BY t.name) AS tags_json
    FROM media_files m
    LEFT JOIN audio_metadata am ON am.media_file_id = m.id
    LEFT JOIN video_metadata vm ON vm.media_file_id = m.id
`;

export function toResponse(row: JoinedMediaRow) {
    const {
        genre, track_number, disc_number, album_artist, artist, album,
        series, season, episode, air_date, production_date, rating, resolution, video_type, video_codec, tmdb_id,
        is_favorite,
        play_count,
        timed_lyrics,
        tags_json,
        ...base
    } = row;
    return {
        ...base,
        artist: base.type === 'audio' ? (artist ?? null) : null,
        album:  base.type === 'audio' ? (album  ?? null) : null,
        is_favorite: Boolean(is_favorite),
        show_year: Boolean(base.show_year),
        play_count: play_count ?? 0,
        has_timed_lyrics: timed_lyrics !== null,
        tags: tags_json ? JSON.parse(tags_json) as string[] : [],
        audio_metadata: base.type === 'audio'
            ? { genre, track_number, disc_number, album_artist }
            : null,
        video_metadata: base.type === 'video'
            ? { series, season, episode, air_date, production_date, rating, resolution, video_type, video_codec, tmdb_id }
            : null,
    };
}

function getById(id: number) {
    return db.prepare(`${SELECT_JOINED} WHERE m.id = ?`).get(id) as JoinedMediaRow;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

export const library = new Hono();

library.get('/', (c: Context) => {
    const rows = db.prepare(`${SELECT_JOINED} ORDER BY m.added_at DESC`).all() as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});

// Must be registered before /:id to avoid being shadowed by the param route.
library.get('/tags', (c: Context) => {
    const rows = db.prepare('SELECT DISTINCT name FROM tags ORDER BY name').all() as { name: string }[];
    return c.json(rows.map((r) => r.name));
});

library.get('/search', (c: Context) => {
    const q = c.req.query('q') ?? '';
    const groupIdStr = c.req.query('group_id');
    const groupId = groupIdStr != null ? parseInt(groupIdStr, 10) : null;
    const pattern = `%${q}%`;

    if (groupId != null && !isNaN(groupId)) {
        const itemRows = db.prepare(`
            WITH RECURSIVE group_tree(id) AS (
                SELECT id FROM groups WHERE id = ?
                UNION ALL
                SELECT g.id FROM groups g JOIN group_tree gt ON g.parent_id = gt.id
            )
            ${SELECT_JOINED}
            WHERE m.group_id IN (SELECT id FROM group_tree)
              AND (m.title LIKE ? OR am.artist LIKE ? OR am.album LIKE ?)
        `).all(groupId, pattern, pattern, pattern) as JoinedMediaRow[];

        const groupRows = q ? db.prepare(`
            WITH RECURSIVE
            group_tree(id) AS (
                SELECT id FROM groups WHERE id = ?
                UNION ALL
                SELECT g.id FROM groups g JOIN group_tree gt ON g.parent_id = gt.id
            ),
            ${DESCENDANTS_CTE}
            SELECT
                g.*,
                CASE WHEN MAX(gca.id) IS NOT NULL THEN 1 ELSE 0 END AS has_cover_art,
                CASE
                    WHEN COUNT(m.id) = 0 THEN 'empty'
                    WHEN SUM(CASE WHEN m.type = 'audio' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'audio'
                    WHEN SUM(CASE WHEN m.type = 'video' THEN 1 ELSE 0 END) = COUNT(m.id) THEN 'video'
                    ELSE 'mixed'
                END AS content_type,
                CASE WHEN COUNT(DISTINCT COALESCE(am.album_artist, am.artist)) = 1 THEN MIN(COALESCE(am.album_artist, am.artist)) ELSE NULL END AS agg_artist,
                CASE WHEN COUNT(DISTINCT am.album) = 1 THEN MIN(am.album) ELSE NULL END AS agg_album,
                CASE WHEN COUNT(DISTINCT vm.video_type) = 1 THEN MIN(vm.video_type) ELSE NULL END AS agg_video_type,
                CASE WHEN COUNT(DISTINCT vm.series) = 1 THEN MIN(vm.series) ELSE NULL END AS agg_series,
                CASE WHEN COUNT(DISTINCT vm.season) = 1 THEN CAST(MIN(vm.season) AS TEXT) ELSE NULL END AS agg_season
            FROM groups g
            LEFT JOIN group_cover_art gca ON gca.group_id = g.id
            LEFT JOIN descendants d ON d.ancestor_id = g.id
            LEFT JOIN media_files m ON m.group_id = d.group_id
            LEFT JOIN audio_metadata am ON am.media_file_id = m.id
            LEFT JOIN video_metadata vm ON vm.media_file_id = m.id
            WHERE g.id IN (SELECT id FROM group_tree)
              AND g.id != ?
              AND g.name LIKE ?
            GROUP BY g.id ORDER BY g.name ASC
        `).all(groupId, groupId, pattern) : [];

        return c.json({ items: itemRows.map(toResponse), groups: groupRows });
    }

    const itemRows = db.prepare(`
        ${SELECT_JOINED}
        WHERE m.title LIKE ? OR am.artist LIKE ? OR am.album LIKE ?
    `).all(pattern, pattern, pattern) as JoinedMediaRow[];

    const groupRows = q ? db.prepare(`
        ${GROUP_WITH_TYPE_SQL}
        WHERE g.name LIKE ?
        GROUP BY g.id ORDER BY g.name ASC
    `).all(pattern) : [];

    return c.json({ items: itemRows.map(toResponse), groups: groupRows });
});

library.post('/', async (c: Context) => {
    let body: PostBody;
    try {
        body = await c.req.json<PostBody>();
    } catch {
        return c.json({ error: 'Invalid JSON in request body' }, 400);
    }

    if (!existsSync(body.path)) return c.json({ error: 'File not found on disk' }, 404);

    const result = await addSingleFile(body.path);
    if (!result.ok) return c.json({ error: result.reason }, 422);
    return c.json(toResponse(getById(result.id)), 201);
});

library.post('/batch', async (c: Context) => {
    let body: { paths: string[] };
    try {
        body = await c.req.json();
    } catch {
        return c.json({ error: 'Invalid JSON in request body' }, 400);
    }

    if (!Array.isArray(body.paths) || body.paths.length === 0) {
        return c.json({ error: 'paths must be a non-empty array' }, 400);
    }

    const { added: addedIds, skipped } = await addBatch(body.paths);
    const added = addedIds.map((id) => toResponse(getById(id)));
    return c.json({ added, skipped }, 201);
});

// ─── POST /library/upload ─────────────────────────────────────────────────────
// Expects multipart/form-data with fields in order: directory, group_id (opt), file.
// Streams directly to disk via busboy; never buffers the whole file in memory.

library.post('/upload', (c: Context) => {
    const contentType = c.req.header('content-type') ?? '';

    return new Promise<Response>((resolve) => {
        const bb = Busboy({ headers: { 'content-type': contentType } });

        let directory = '';
        let groupId: number | null = null;
        let savedPath: string | null = null;
        let fileWritePromise: Promise<void> | null = null;

        bb.on('field', (name: string, val: string) => {
            if (name === 'directory') directory = val;
            else if (name === 'group_id') groupId = val ? Number(val) : null;
        });

        bb.on('file', (_field: string, stream: NodeJS.ReadableStream, info: { filename: string }) => {
            const safeName = path.basename(info.filename);
            if (!safeName || !directory || !existsSync(directory)) {
                stream.resume();
                return;
            }
            savedPath = path.join(directory, safeName);
            const writer = createWriteStream(savedPath);
            fileWritePromise = new Promise((res, rej) => {
                writer.on('finish', res);
                writer.on('error', rej);
            });
            stream.pipe(writer);
        });

        bb.on('finish', async () => {
            try {
                if (fileWritePromise) await fileWritePromise;

                if (!savedPath) {
                    resolve(c.json({ error: 'No file received' }, 400));
                    return;
                }

                const result = await addSingleFile(savedPath);
                if (!result.ok) {
                    try { unlinkSync(savedPath); } catch { /* ignore */ }
                    resolve(c.json({ error: result.reason }, 422));
                    return;
                }

                if (groupId != null) {
                    db.prepare('UPDATE media_files SET group_id = ? WHERE id = ?').run(groupId, result.id);
                }

                resolve(c.json(toResponse(getById(result.id)), 201));
            } catch (err) {
                console.error('[upload]', err);
                if (savedPath) { try { unlinkSync(savedPath); } catch { /* ignore */ } }
                resolve(c.json({ error: 'Upload failed' }, 500));
            }
        });

        bb.on('error', (err: Error) => {
            console.error('[upload] busboy error:', err);
            resolve(c.json({ error: 'Upload parsing failed' }, 500));
        });

        const body = c.req.raw.body;
        if (!body) {
            resolve(c.json({ error: 'No request body' }, 400));
            return;
        }
        // c.req.raw.body is a Web ReadableStream; convert to Node.js Readable for busboy
        Readable.fromWeb(body as ReadableStream<Uint8Array>).pipe(bb);
    });
});

library.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare(`${SELECT_JOINED} WHERE m.id = ?`).get(id) as JoinedMediaRow | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    return c.json(toResponse(row));
});

library.patch('/:id', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: PatchBody;
    try { body = await c.req.json<PatchBody>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    if (!db.prepare('SELECT 1 FROM media_files WHERE id = ?').get(id)) {
        return c.json({ error: 'Not found' }, 404);
    }

    const { artist, album, ...coreBody } = body;
    const patchData = { ...coreBody, ...(coreBody.show_year !== undefined && { show_year: coreBody.show_year ? 1 : 0 }) };
    const update = buildUpdateSQL(['title', 'year', 'show_year'], patchData as Record<string, unknown>);

    if (!update && artist === undefined && album === undefined) {
        return c.json({ error: 'No fields to update' }, 400);
    }

    db.transaction(() => {
        if (update) {
            update.values.push(id);
            db.prepare(`UPDATE media_files SET ${update.setClauses} WHERE id = ?`).run(...update.values);
        }
        if (artist !== undefined || album !== undefined) {
            const amUpdate = buildUpdateSQL(['artist', 'album'], { artist, album } as Record<string, unknown>);
            if (amUpdate) {
                db.prepare(`
                    INSERT INTO audio_metadata (media_file_id, artist, album)
                    VALUES (?, ${artist !== undefined ? '?' : 'NULL'}, ${album !== undefined ? '?' : 'NULL'})
                    ON CONFLICT(media_file_id) DO UPDATE SET ${amUpdate.setClauses}
                `).run(id, ...amUpdate.values, ...amUpdate.values);
            }
        }
    })();

    return c.json(toResponse(getById(id)));
});

library.patch('/:id/audio-metadata', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const existing = db.prepare('SELECT type FROM media_files WHERE id = ?').get(id) as { type: string } | undefined;
    if (!existing) return c.json({ error: 'Not found' }, 404);
    if (existing.type !== 'audio') return c.json({ error: 'Item is not audio' }, 422);

    let body: PatchAudioMetaBody;
    try { body = await c.req.json<PatchAudioMetaBody>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const allowed: (keyof PatchAudioMetaBody)[] = ['genre', 'track_number', 'disc_number', 'album_artist'];
    const updateFields: string[] = [];
    const insertFields: (keyof PatchAudioMetaBody)[] = [];
    const values: SqliteValue[] = [];

    for (const key of allowed) {
        if (body[key] !== undefined) {
            updateFields.push(`${key} = excluded.${key}`);
            insertFields.push(key);
            values.push(body[key] as SqliteValue);
        }
    }

    if (values.length === 0) return c.json({ error: 'No fields to update' }, 400);

    db.prepare(`
        INSERT INTO audio_metadata (media_file_id, ${insertFields.join(', ')})
        VALUES (?, ${insertFields.map(() => '?').join(', ')})
        ON CONFLICT(media_file_id) DO UPDATE SET ${updateFields.join(', ')}
    `).run(id, ...values);

    return c.json(toResponse(getById(id)));
});

library.patch('/:id/video-metadata', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const existing = db.prepare('SELECT type FROM media_files WHERE id = ?').get(id) as { type: string } | undefined;
    if (!existing) return c.json({ error: 'Not found' }, 404);
    if (existing.type !== 'video') return c.json({ error: 'Item is not video' }, 422);

    let body: PatchVideoMetaBody;
    try { body = await c.req.json<PatchVideoMetaBody>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    if (body.video_type !== undefined && body.video_type !== null && !VALID_VIDEO_TYPES.has(body.video_type)) {
        return c.json({ error: 'video_type must be "Movie", "TV Episode", "Other", or null' }, 422);
    }

    const allowed: (keyof PatchVideoMetaBody)[] = [
        'series', 'season', 'episode', 'air_date', 'production_date', 'rating', 'resolution', 'video_type', 'tmdb_id',
    ];
    const updateFields: string[] = [];
    const insertFields: (keyof PatchVideoMetaBody)[] = [];
    const values: SqliteValue[] = [];

    for (const key of allowed) {
        if (body[key] !== undefined) {
            updateFields.push(`${key} = excluded.${key}`);
            insertFields.push(key);
            values.push(body[key] as SqliteValue);
        }
    }

    if (values.length === 0) return c.json({ error: 'No fields to update' }, 400);

    db.prepare(`
        INSERT INTO video_metadata (media_file_id, ${insertFields.join(', ')})
        VALUES (?, ${insertFields.map(() => '?').join(', ')})
        ON CONFLICT(media_file_id) DO UPDATE SET ${updateFields.join(', ')}
    `).run(id, ...values);

    return c.json(toResponse(getById(id)));
});

library.patch('/:id/group', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: PatchGroupBody;
    try { body = await c.req.json<PatchGroupBody>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const result = db.prepare('UPDATE media_files SET group_id = ? WHERE id = ?').run(body.group_id, id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return c.json(toResponse(getById(id)));
});

library.patch('/:id/favorite', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare(
        'UPDATE media_files SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END WHERE id = ?'
    ).run(id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return c.json(toResponse(getById(id)));
});

library.post('/:id/played', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare(
        `UPDATE media_files SET last_played_at = datetime('now'), play_count = play_count + 1 WHERE id = ?`
    ).run(id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});

library.delete('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare('DELETE FROM media_files WHERE id = ?').run(id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});

// ─── Tags ─────────────────────────────────────────────────────────────────────

library.put('/:id/tags', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const exists = db.prepare('SELECT 1 FROM media_files WHERE id = ?').get(id);
    if (!exists) return c.json({ error: 'Not found' }, 404);

    let body: { tags: string[] };
    try { body = await c.req.json<{ tags: string[] }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    if (!Array.isArray(body.tags)) return c.json({ error: 'tags must be an array' }, 400);

    const tags = body.tags.map((t) => String(t).trim()).filter(Boolean);

    db.transaction(() => {
        db.prepare('DELETE FROM media_tags WHERE media_file_id = ?').run(id);
        const ensureTag = db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
        const getTagId = db.prepare('SELECT id FROM tags WHERE name = ?');
        const insertLink = db.prepare('INSERT OR IGNORE INTO media_tags (media_file_id, tag_id) VALUES (?, ?)');
        for (const name of tags) {
            ensureTag.run(name);
            const tag = getTagId.get(name) as { id: number };
            insertLink.run(id, tag.id);
        }
    })();

    return c.json(toResponse(getById(id)));
});

// ─── Lyrics ──────────────────────────────────────────────────────────────────

library.get('/:id/lyrics', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare('SELECT lyrics FROM media_files WHERE id = ?').get(id) as { lyrics: string | null } | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    return c.json({ lyrics: row.lyrics });
});

library.put('/:id/lyrics', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { lyrics: string | null };
    try { body = await c.req.json<{ lyrics: string | null }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const result = db.prepare('UPDATE media_files SET lyrics = ? WHERE id = ?').run(body.lyrics ?? null, id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});

library.get('/:id/timed-lyrics', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare('SELECT timed_lyrics FROM media_files WHERE id = ?').get(id) as { timed_lyrics: string | null } | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    const lines: LyricLine[] | null = row.timed_lyrics ? JSON.parse(row.timed_lyrics) : null;
    return c.json({ lines });
});

library.put('/:id/timed-lyrics', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: { lines: LyricLine[] | null };
    try { body = await c.req.json<{ lines: LyricLine[] | null }>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const value = body.lines && body.lines.length > 0 ? JSON.stringify(body.lines) : null;
    const result = db.prepare('UPDATE media_files SET timed_lyrics = ? WHERE id = ?').run(value, id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});

library.post('/:id/reset-metadata', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare('SELECT path, type FROM media_files WHERE id = ?').get(id) as { path: string; type: string } | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);

    if (!existsSync(row.path)) return c.json({ error: 'File not found on disk' }, 422);

    if (row.type === 'audio') {
        const meta = await readAudioMetadata(row.path);
        db.transaction(() => {
            db.prepare(
                'UPDATE media_files SET title = ?, duration = ?, year = ? WHERE id = ?'
            ).run(meta.title, meta.duration, meta.year, id);

            db.prepare(`
                INSERT INTO audio_metadata (media_file_id, genre, track_number, disc_number, album_artist, artist, album)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(media_file_id) DO UPDATE SET
                    genre = excluded.genre,
                    track_number = excluded.track_number,
                    disc_number = excluded.disc_number,
                    album_artist = excluded.album_artist,
                    artist = excluded.artist,
                    album = excluded.album
            `).run(id, meta.genre, meta.track_number, meta.disc_number, meta.album_artist, meta.artist, meta.album);

            db.prepare('DELETE FROM cover_art WHERE media_file_id = ?').run(id);
            if (meta.coverArt) {
                db.prepare('INSERT INTO cover_art (media_file_id, mime, data) VALUES (?, ?, ?)').run(id, meta.coverArt.mime, meta.coverArt.data);
            }
        })();
    } else {
        const meta = await readVideoMetadata(row.path);
        db.transaction(() => {
            db.prepare('UPDATE media_files SET duration = ? WHERE id = ?').run(meta.duration, id);

            db.prepare(`
                INSERT INTO video_metadata (media_file_id, resolution, video_codec)
                VALUES (?, ?, ?)
                ON CONFLICT(media_file_id) DO UPDATE SET
                    resolution = excluded.resolution,
                    video_codec = excluded.video_codec
            `).run(id, meta.resolution, meta.video_codec);

            db.prepare('DELETE FROM media_streams WHERE media_file_id = ?').run(id);
            const insertStream = db.prepare(
                'INSERT INTO media_streams (media_file_id, stream_index, codec_type, codec_name, language, title) VALUES (?, ?, ?, ?, ?, ?)'
            );
            for (const s of meta.streams) {
                insertStream.run(id, s.stream_index, s.codec_type, s.codec_name, s.language, s.title);
            }
        })();
    }

    return c.json(toResponse(getById(id)));
});

library.post('/:id/timed-lyrics/import', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const media = db.prepare(`
        SELECT m.title, m.duration, am.artist, am.album
        FROM media_files m LEFT JOIN audio_metadata am ON am.media_file_id = m.id
        WHERE m.id = ?
    `).get(id) as { title: string | null; artist: string | null; album: string | null; duration: number | null } | undefined;
    if (!media) return c.json({ error: 'Not found' }, 404);
    if (!media.title && !media.artist) return c.json({ lines: null, found: false });

    const lines = await fetchTimedLyrics(media.title, media.artist, media.album, media.duration);
    if (!lines) return c.json({ lines: null, found: false });

    db.prepare('UPDATE media_files SET timed_lyrics = ? WHERE id = ?').run(JSON.stringify(lines), id);
    return c.json({ lines, found: true });
});
