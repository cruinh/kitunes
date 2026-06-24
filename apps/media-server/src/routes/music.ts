import { Hono } from 'hono';
import { db } from '../db/index.js';
import { SELECT_JOINED, toResponse } from './library.js';
import type { JoinedMediaRow } from './types.js';

export const musicRouter = new Hono();

// COALESCE prefers album_artist over track artist so compilation albums stay grouped.
const ART = `COALESCE(am.album_artist, am.artist)`;

// ─── GET /library/music/artists ──────────────────────────────────────────────

type ArtistRow = { name: string; track_count: number; album_count: number; representative_id: number };

musicRouter.get('/artists', (c) => {
    const includeTags = (c.req.query('include_tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    const excludeTags = (c.req.query('exclude_tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean);

    const tagSubquery = `
        SELECT DISTINCT COALESCE(am2.album_artist, am2.artist)
        FROM media_files m2
        LEFT JOIN audio_metadata am2 ON am2.media_file_id = m2.id
        JOIN media_tags mt ON mt.media_file_id = m2.id
        JOIN tags t ON t.id = mt.tag_id
        WHERE m2.type = 'audio'
    `;
    const includeClause = includeTags.length > 0
        ? `AND ${ART} IN (${tagSubquery} AND t.name IN (${includeTags.map(() => '?').join(',')}))`
        : '';
    const excludeClause = excludeTags.length > 0
        ? `AND ${ART} NOT IN (${tagSubquery} AND t.name IN (${excludeTags.map(() => '?').join(',')}))`
        : '';

    const rows = db.prepare(`
        SELECT
            ${ART} AS name,
            COUNT(*) AS track_count,
            COUNT(DISTINCT am.album) AS album_count,
            MIN(m.id) AS representative_id
        FROM media_files m
        LEFT JOIN audio_metadata am ON am.media_file_id = m.id
        WHERE m.type = 'audio'
          AND ${ART} IS NOT NULL
          AND TRIM(${ART}) != ''
          ${includeClause}
          ${excludeClause}
        GROUP BY ${ART}
        ORDER BY name COLLATE NOCASE
    `).all(...includeTags, ...excludeTags) as ArtistRow[];
    return c.json(rows);
});

// ─── GET /library/music/albums?artist=X ──────────────────────────────────────

type AlbumRow = { album: string; artist: string | null; parent_dir: string | null; track_count: number; representative_id: number };

musicRouter.get('/albums', (c) => {
    const artist = c.req.query('artist');
    const includeTags = (c.req.query('include_tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean);
    const excludeTags = (c.req.query('exclude_tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean);

    const albumTagSubquery = `
        SELECT DISTINCT am2.album, COALESCE(am2.album_artist, am2.artist), COALESCE(m2.parent_dir, '')
        FROM media_files m2
        LEFT JOIN audio_metadata am2 ON am2.media_file_id = m2.id
        JOIN media_tags mt ON mt.media_file_id = m2.id
        JOIN tags t ON t.id = mt.tag_id
        WHERE m2.type = 'audio' AND am2.album IS NOT NULL
    `;
    const includeClause = includeTags.length > 0
        ? `AND (am.album, COALESCE(${ART}, ''), COALESCE(m.parent_dir, '')) IN (${albumTagSubquery} AND t.name IN (${includeTags.map(() => '?').join(',')}))`
        : '';
    const excludeClause = excludeTags.length > 0
        ? `AND (am.album, COALESCE(${ART}, ''), COALESCE(m.parent_dir, '')) NOT IN (${albumTagSubquery} AND t.name IN (${excludeTags.map(() => '?').join(',')}))`
        : '';

    const base = `
        SELECT
            am.album,
            ${ART} AS artist,
            m.parent_dir,
            COUNT(*) AS track_count,
            MIN(m.id) AS representative_id
        FROM media_files m
        LEFT JOIN audio_metadata am ON am.media_file_id = m.id
        WHERE m.type = 'audio'
          AND am.album IS NOT NULL
          AND TRIM(am.album) != ''
          ${includeClause}
          ${excludeClause}
    `;
    const params = [...includeTags, ...excludeTags];
    const rows = (artist
        ? db.prepare(`${base} AND ${ART} = ? GROUP BY am.album, ${ART}, m.parent_dir ORDER BY am.album COLLATE NOCASE`).all(...params, artist)
        : db.prepare(`${base} GROUP BY am.album, ${ART}, m.parent_dir ORDER BY am.album COLLATE NOCASE`).all(...params)
    ) as AlbumRow[];
    return c.json(rows);
});

// ─── GET /library/music/tags ─────────────────────────────────────────────────

musicRouter.get('/tags', (c) => {
    const rows = db.prepare(`
        SELECT DISTINCT t.name
        FROM tags t
        JOIN media_tags mt ON mt.tag_id = t.id
        JOIN media_files m ON m.id = mt.media_file_id
        WHERE m.type = 'audio'
        ORDER BY t.name COLLATE NOCASE
    `).all() as { name: string }[];
    return c.json(rows.map((r) => r.name));
});

// ─── GET /library/music/artists/:name/items ───────────────────────────────────

musicRouter.get('/artists/:name/items', (c) => {
    const name = c.req.param('name');
    const rows = db.prepare(`
        ${SELECT_JOINED}
        WHERE m.type = 'audio'
          AND ${ART} = ?
        ORDER BY COALESCE(am.album, '') COLLATE NOCASE,
                 COALESCE(am.disc_number, 0),
                 COALESCE(am.track_number, 0)
    `).all(name) as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});

// ─── GET /library/music/albums/:name/items?artist=X&folder=Y ─────────────────

musicRouter.get('/albums/:name/items', (c) => {
    const album = c.req.param('name');
    const artist = c.req.query('artist') ?? '';
    const folder = c.req.query('folder');
    const rows = (folder
        ? db.prepare(`
            ${SELECT_JOINED}
            WHERE m.type = 'audio'
              AND am.album = ?
              AND ${ART} = ?
              AND m.parent_dir = ?
            ORDER BY COALESCE(am.disc_number, 0),
                     COALESCE(am.track_number, 0)
        `).all(album, artist, folder)
        : db.prepare(`
            ${SELECT_JOINED}
            WHERE m.type = 'audio'
              AND am.album = ?
              AND ${ART} = ?
            ORDER BY COALESCE(am.disc_number, 0),
                     COALESCE(am.track_number, 0)
        `).all(album, artist)
    ) as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});
