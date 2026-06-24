import { Hono } from 'hono';
import type { Context } from 'hono';
import { db } from '../db/index.js';
import { SELECT_JOINED, toResponse } from './library.js';
import type { JoinedMediaRow } from './types.js';

export const videoRouter = new Hono();

type ShowRow   = { series: string; season_count: number; episode_count: number; representative_id: number };
type SeasonRow = {
    season: number | null;
    episode_count: number;
    representative_id: number;
    tv_season_id: number | null;
    season_name: string | null;
    has_season_art: number; // 0 or 1
};

// ─── GET /library/video/movies ───────────────────────────────────────────────

videoRouter.get('/movies', (c: Context) => {
    const rows = db.prepare(`
        ${SELECT_JOINED}
        WHERE m.type = 'video'
          AND vm.video_type = 'Movie'
        ORDER BY COALESCE(m.title, '') COLLATE NOCASE
    `).all() as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});

// ─── GET /library/video/tv-shows ─────────────────────────────────────────────

videoRouter.get('/tv-shows', (c: Context) => {
    const rows = db.prepare(`
        SELECT
            vm.series,
            COUNT(DISTINCT vm.season) AS season_count,
            COUNT(*) AS episode_count,
            COALESCE(MIN(CASE WHEN COALESCE(vm.season, 1) >= 1 THEN m.id END), MIN(m.id)) AS representative_id
        FROM media_files m
        JOIN video_metadata vm ON vm.media_file_id = m.id
        WHERE m.type = 'video'
          AND vm.video_type = 'TV Episode'
          AND vm.series IS NOT NULL
          AND TRIM(vm.series) != ''
        GROUP BY vm.series
        ORDER BY vm.series COLLATE NOCASE
    `).all() as ShowRow[];
    return c.json(rows);
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function seriesForRepId(id: number): string | null {
    const row = db.prepare(`
        SELECT vm.series FROM media_files m
        JOIN video_metadata vm ON vm.media_file_id = m.id
        WHERE m.id = ?
    `).get(id) as { series: string | null } | undefined;
    return row?.series ?? null;
}

// ─── GET /library/video/tv-shows/:id/seasons ─────────────────────────────────

videoRouter.get('/tv-shows/:id/seasons', (c: Context) => {
    const id = Number(c.req.param('id'));
    const series = seriesForRepId(id);
    if (!series) return c.json({ error: 'Not found' }, 404);

    const rows = db.prepare(`
        SELECT
            vm.season,
            COUNT(*) AS episode_count,
            MIN(m.id) AS representative_id,
            ts.id AS tv_season_id,
            ts.name AS season_name,
            CASE WHEN sca.season_id IS NOT NULL THEN 1 ELSE 0 END AS has_season_art
        FROM media_files m
        JOIN video_metadata vm ON vm.media_file_id = m.id
        LEFT JOIN tv_seasons ts ON ts.show_id = ? AND ts.season = vm.season
        LEFT JOIN season_cover_art sca ON sca.season_id = ts.id
        WHERE m.type = 'video'
          AND vm.video_type = 'TV Episode'
          AND vm.series = ?
        GROUP BY vm.season
        ORDER BY COALESCE(vm.season, 9999)
    `).all(id, series) as SeasonRow[];
    return c.json(rows.map(r => ({ ...r, has_season_art: Boolean(r.has_season_art) })));
});

// ─── GET /library/video/tv-shows/:id/season/:number ──────────────────────────
// :number is a season integer, or the string "null" for episodes with no season.

videoRouter.get('/tv-shows/:id/season/:number', (c: Context) => {
    const id = Number(c.req.param('id'));
    const seasonParam = c.req.param('number');
    const series = seriesForRepId(id);
    if (!series) return c.json({ error: 'Not found' }, 404);

    const rows = (seasonParam === 'null'
        ? db.prepare(`
            ${SELECT_JOINED}
            WHERE m.type = 'video'
              AND vm.video_type = 'TV Episode'
              AND vm.series = ?
              AND vm.season IS NULL
            ORDER BY COALESCE(vm.episode, 0)
          `).all(series)
        : db.prepare(`
            ${SELECT_JOINED}
            WHERE m.type = 'video'
              AND vm.video_type = 'TV Episode'
              AND vm.series = ?
              AND vm.season = ?
            ORDER BY COALESCE(vm.episode, 0)
          `).all(series, Number(seasonParam))
    ) as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});

// ─── GET /library/video/tv-shows/:id/episodes ────────────────────────────────
// All episodes for a show in season/episode order — used for Play All.

videoRouter.get('/tv-shows/:id/episodes', (c: Context) => {
    const id = Number(c.req.param('id'));
    const series = seriesForRepId(id);
    if (!series) return c.json({ error: 'Not found' }, 404);

    const rows = db.prepare(`
        ${SELECT_JOINED}
        WHERE m.type = 'video'
          AND vm.video_type = 'TV Episode'
          AND vm.series = ?
        ORDER BY COALESCE(vm.season, 9999), COALESCE(vm.episode, 0)
    `).all(series) as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});

// ─── tv_seasons helpers ───────────────────────────────────────────────────────

type TvSeasonRow = { id: number; show_id: number; season: number; name: string | null };
type SeasonArtRow = { season_id: number; mime: string; data: Buffer };

const ARTWORK_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function upsertSeason(showId: number, season: number, name?: string | null): TvSeasonRow | null {
    const series = seriesForRepId(showId);
    if (!series) return null;
    db.prepare(`
        INSERT INTO tv_seasons (show_id, season, name) VALUES (?, ?, ?)
        ON CONFLICT(show_id, season) DO UPDATE SET name = COALESCE(excluded.name, name)
    `).run(showId, season, name ?? null);
    return db.prepare('SELECT * FROM tv_seasons WHERE show_id = ? AND season = ?')
        .get(showId, season) as TvSeasonRow | null;
}

function seasonRepId(series: string, season: number): number | null {
    const row = db.prepare(`
        SELECT MIN(m.id) AS rep_id
        FROM media_files m
        JOIN video_metadata vm ON vm.media_file_id = m.id
        WHERE m.type = 'video'
          AND vm.video_type = 'TV Episode'
          AND vm.series = ?
          AND vm.season = ?
    `).get(series, season) as { rep_id: number | null } | undefined;
    return row?.rep_id ?? null;
}

// ─── PATCH /library/video/tv-shows/:id/season/:number/metadata ────────────────

videoRouter.patch('/tv-shows/:id/season/:number/metadata', async (c: Context) => {
    const showId = Number(c.req.param('id'));
    const season = Number(c.req.param('number'));
    if (isNaN(season)) return c.json({ error: 'Season must be an integer' }, 400);

    let body: { name?: string | null };
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const row = upsertSeason(showId, season, body.name);
    if (!row) return c.json({ error: 'Show not found' }, 404);
    return c.json(row);
});

// ─── GET /library/video/tv-shows/:id/season/:number/artwork ──────────────────
// Serves season-specific art if set; falls back to the representative episode art.

videoRouter.get('/tv-shows/:id/season/:number/artwork', (c: Context) => {
    const showId = Number(c.req.param('id'));
    const season = Number(c.req.param('number'));

    const tvSeason = db.prepare('SELECT * FROM tv_seasons WHERE show_id = ? AND season = ?')
        .get(showId, season) as TvSeasonRow | undefined;

    if (tvSeason) {
        const art = db.prepare('SELECT * FROM season_cover_art WHERE season_id = ?')
            .get(tvSeason.id) as SeasonArtRow | undefined;
        if (art) {
            return new Response(art.data, {
                status: 200,
                headers: {
                    'Content-Type': art.mime,
                    'Content-Length': String(art.data.length),
                    'Cache-Control': 'max-age=86400',
                },
            });
        }
    }

    // Fall back to representative episode art for this season.
    const series = seriesForRepId(showId);
    if (series) {
        const repId = seasonRepId(series, season);
        if (repId != null) {
            const episodeArt = db.prepare('SELECT * FROM cover_art WHERE media_file_id = ?')
                .get(repId) as { mime: string; data: Buffer } | undefined;
            if (episodeArt) {
                return new Response(episodeArt.data, {
                    status: 200,
                    headers: {
                        'Content-Type': episodeArt.mime,
                        'Content-Length': String(episodeArt.data.length),
                        'Cache-Control': 'max-age=86400',
                    },
                });
            }
        }
    }

    return c.json({ error: 'Not found' }, 404);
});

// ─── PUT /library/video/tv-shows/:id/season/:number/artwork ──────────────────

videoRouter.put('/tv-shows/:id/season/:number/artwork', async (c: Context) => {
    const showId = Number(c.req.param('id'));
    const season = Number(c.req.param('number'));
    if (isNaN(season)) return c.json({ error: 'Season must be an integer' }, 400);

    const tvSeason = upsertSeason(showId, season);
    if (!tvSeason) return c.json({ error: 'Show not found' }, 404);

    const body = await c.req.parseBody();
    const file = body['image'];
    if (!file || typeof file === 'string') return c.json({ error: 'Expected multipart field "image"' }, 400);

    const mime = (file as File).type;
    if (!ARTWORK_MIMES.has(mime)) return c.json({ error: 'Image must be JPEG, PNG, WebP, or GIF' }, 415);
    if ((file as File).size > 10 * 1024 * 1024) return c.json({ error: 'Image must be 10 MB or smaller' }, 413);

    const buffer = Buffer.from(await (file as File).arrayBuffer());
    db.prepare(`
        INSERT INTO season_cover_art (season_id, mime, data) VALUES (?, ?, ?)
        ON CONFLICT(season_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
    `).run(tvSeason.id, mime, buffer);

    return new Response(null, { status: 204 });
});

// ─── DELETE /library/video/tv-shows/:id/season/:number/artwork ───────────────

videoRouter.delete('/tv-shows/:id/season/:number/artwork', (c: Context) => {
    const showId = Number(c.req.param('id'));
    const season = Number(c.req.param('number'));

    const tvSeason = db.prepare('SELECT id FROM tv_seasons WHERE show_id = ? AND season = ?')
        .get(showId, season) as { id: number } | undefined;
    if (tvSeason) {
        db.prepare('DELETE FROM season_cover_art WHERE season_id = ?').run(tvSeason.id);
    }
    return new Response(null, { status: 204 });
});

// ─── GET /library/video/other ────────────────────────────────────────────────

videoRouter.get('/other', (c: Context) => {
    const rows = db.prepare(`
        ${SELECT_JOINED}
        WHERE m.type = 'video'
          AND (vm.video_type = 'Other' OR vm.video_type IS NULL)
        ORDER BY COALESCE(m.title, '') COLLATE NOCASE
    `).all() as JoinedMediaRow[];
    return c.json(rows.map(toResponse));
});
