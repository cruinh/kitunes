import { Hono } from 'hono';
import type { Context } from 'hono';
import { config } from '../config.js';
import { db } from '../db/index.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const IMG_BASE = 'https://image.tmdb.org/t/p';

export type TmdbSearchResult = {
    tmdb_id: number;
    type: 'movie' | 'tv';
    title: string;
    year: string | null;
    poster_url: string | null;
    overview: string | null;
};

export type TmdbImportData = {
    type: 'movie' | 'tv_episode';
    tmdb_id: number;
    title: string;
    series: string | null;
    season: number | null;
    episode: number | null;
    production_date: string | null;
    air_date: string | null;
    video_type: 'Movie' | 'TV Episode';
    poster_url: string | null;
    directors: Array<{ name: string }>;
    cast: Array<{ name: string; character: string }>;
};

function authHeaders(): Record<string, string> {
    return { Authorization: `Bearer ${config.tmdbReadToken ?? ''}` };
}

async function tmdbGet<T>(path: string): Promise<T> {
    const res = await fetch(`${TMDB_BASE}${path}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(`TMDB ${res.status}: ${res.statusText}`);
    return res.json() as Promise<T>;
}

export const tmdbRouter = new Hono();

// ─── GET /tmdb/search?q=&type=movie|tv ───────────────────────────────────────

tmdbRouter.get('/search', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const q = c.req.query('q') ?? '';
    const type = c.req.query('type') === 'tv' ? 'tv' : 'movie';

    if (!q.trim()) return c.json([]);

    try {
        const data = await tmdbGet<{ results: any[] }>(
            `/${type === 'tv' ? 'search/tv' : 'search/movie'}?query=${encodeURIComponent(q)}&include_adult=false`
        );

        const results: TmdbSearchResult[] = (data.results ?? []).slice(0, 10).map((r: any) => ({
            tmdb_id: r.id,
            type,
            title: type === 'tv' ? (r.name ?? r.original_name) : (r.title ?? r.original_title),
            year: type === 'tv'
                ? (r.first_air_date?.slice(0, 4) ?? null)
                : (r.release_date?.slice(0, 4) ?? null),
            poster_url: r.poster_path ? `${IMG_BASE}/w185${r.poster_path}` : null,
            overview: r.overview ?? null,
        }));

        return c.json(results);
    } catch (err) {
        console.error('TMDB search failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/movie/:id ─────────────────────────────────────────────────────

tmdbRouter.get('/movie/:id', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const id = c.req.param('id');
    try {
        const movie = await tmdbGet<any>(`/movie/${id}?append_to_response=credits`);

        const directors = (movie.credits?.crew ?? [])
            .filter((p: any) => p.job === 'Director')
            .map((p: any) => ({ name: p.name }));
        const cast = (movie.credits?.cast ?? [])
            .slice(0, 10)
            .map((p: any) => ({ name: p.name, character: p.character ?? '' }));

        const result: TmdbImportData = {
            type: 'movie',
            tmdb_id: movie.id,
            title: movie.title ?? movie.original_title,
            series: null,
            season: null,
            episode: null,
            production_date: movie.release_date ?? null,
            air_date: null,
            video_type: 'Movie',
            poster_url: movie.poster_path ? `${IMG_BASE}/w500${movie.poster_path}` : null,
            directors,
            cast,
        };

        return c.json(result);
    } catch (err) {
        console.error('TMDB movie detail failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/tv/:seriesId/seasons ──────────────────────────────────────────

tmdbRouter.get('/tv/:seriesId/seasons', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const seriesId = c.req.param('seriesId');
    try {
        const series = await tmdbGet<any>(`/tv/${seriesId}`);
        const seasons = (series.seasons ?? []).map((s: any) => ({
            season_number: s.season_number,
            name: s.name ?? `Season ${s.season_number}`,
            episode_count: s.episode_count ?? 0,
            air_date: s.air_date ?? null,
        }));
        return c.json(seasons);
    } catch (err) {
        console.error('TMDB seasons failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/tv/:seriesId/season/:seasonNumber ──────────────────────────────

tmdbRouter.get('/tv/:seriesId/season/:seasonNumber', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const seriesId = c.req.param('seriesId');
    const seasonNum = Number(c.req.param('seasonNumber'));
    if (!Number.isInteger(seasonNum) || seasonNum < 0) {
        return c.json({ error: 'Invalid season number' }, 400);
    }

    try {
        const season = await tmdbGet<any>(`/tv/${seriesId}/season/${seasonNum}`);
        const episodes = (season.episodes ?? []).map((e: any) => ({
            episode_number: e.episode_number,
            name: e.name ?? `Episode ${e.episode_number}`,
            air_date: e.air_date ?? null,
        }));
        return c.json(episodes);
    } catch (err) {
        console.error('TMDB season episodes failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/tv/:seriesId/episode?season=&episode= ─────────────────────────

tmdbRouter.get('/tv/:seriesId/episode', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const seriesId = c.req.param('seriesId');
    const seasonNum = Number(c.req.query('season'));
    const episodeNum = Number(c.req.query('episode'));

    if (!Number.isInteger(seasonNum) || seasonNum < 0 || !Number.isInteger(episodeNum) || episodeNum < 1) {
        return c.json({ error: 'season must be a non-negative integer and episode a positive integer' }, 400);
    }

    const season = String(seasonNum);
    const episode = String(episodeNum);

    try {
        const [series, ep] = await Promise.all([
            tmdbGet<any>(`/tv/${seriesId}`),
            tmdbGet<any>(`/tv/${seriesId}/season/${season}/episode/${episode}?append_to_response=credits`),
        ]);

        const directors = (ep.credits?.crew ?? [])
            .filter((p: any) => p.job === 'Director')
            .map((p: any) => ({ name: p.name }));
        const cast = (ep.credits?.cast ?? [])
            .slice(0, 10)
            .map((p: any) => ({ name: p.name, character: p.character ?? '' }));

        const result: TmdbImportData = {
            type: 'tv_episode',
            tmdb_id: series.id,
            title: ep.name ?? '',
            series: series.name ?? null,
            season: ep.season_number ?? Number(season),
            episode: ep.episode_number ?? Number(episode),
            production_date: null,
            air_date: ep.air_date ?? null,
            video_type: 'TV Episode',
            poster_url: series.poster_path ? `${IMG_BASE}/w500${series.poster_path}` : null,
            directors,
            cast,
        };

        return c.json(result);
    } catch (err) {
        console.error('TMDB TV episode detail failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/movie/:id/images ──────────────────────────────────────────────

tmdbRouter.get('/movie/:id/images', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);
    const id = c.req.param('id');
    try {
        const data = await tmdbGet<any>(`/movie/${id}/images`);
        const images = (data.posters ?? []).map((p: any) => ({
            file_path: p.file_path as string,
            poster_url: `${IMG_BASE}/w185${p.file_path}`,
        }));
        return c.json(images);
    } catch (err) {
        console.error('TMDB movie images failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── GET /tmdb/tv/:seriesId/season/:seasonNumber/images ───────────────────────

tmdbRouter.get('/tv/:seriesId/season/:seasonNumber/images', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);
    const seriesId = c.req.param('seriesId');
    const seasonNum = Number(c.req.param('seasonNumber'));
    if (!Number.isInteger(seasonNum) || seasonNum < 0) {
        return c.json({ error: 'Invalid season number' }, 400);
    }
    try {
        const data = await tmdbGet<any>(`/tv/${seriesId}/season/${seasonNum}/images`);
        const images = (data.posters ?? []).map((p: any) => ({
            file_path: p.file_path as string,
            poster_url: `${IMG_BASE}/w185${p.file_path}`,
        }));
        return c.json(images);
    } catch (err) {
        console.error('TMDB TV season images failed:', err);
        return c.json({ error: 'TMDB request failed' }, 502);
    }
});

// ─── POST /tmdb/season-poster/:showId/:season ─────────────────────────────────
// Downloads a TMDB poster path and stores it as season cover art.

tmdbRouter.post('/season-poster/:showId/:season', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const showId = Number(c.req.param('showId'));
    const season = Number(c.req.param('season'));
    if (isNaN(showId) || isNaN(season)) return c.json({ error: 'Invalid show or season' }, 400);

    const seriesRow = db.prepare(
        `SELECT vm.series FROM media_files m
         JOIN video_metadata vm ON vm.media_file_id = m.id WHERE m.id = ?`
    ).get(showId) as { series: string | null } | undefined;
    if (!seriesRow?.series) return c.json({ error: 'Show not found' }, 404);

    db.prepare(
        `INSERT INTO tv_seasons (show_id, season, name) VALUES (?, ?, NULL)
         ON CONFLICT(show_id, season) DO NOTHING`
    ).run(showId, season);
    const tvSeason = db.prepare('SELECT id FROM tv_seasons WHERE show_id = ? AND season = ?')
        .get(showId, season) as { id: number } | undefined;
    if (!tvSeason) return c.json({ error: 'Season not found' }, 404);

    let body: { poster_path: string };
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    if (!body.poster_path) return c.json({ error: 'poster_path required' }, 400);

    try {
        const imageUrl = `${IMG_BASE}/w500${body.poster_path}`;
        const res = await fetch(imageUrl);
        if (!res.ok) return c.json({ error: 'Failed to fetch poster from TMDB' }, 502);

        const buffer = Buffer.from(await res.arrayBuffer());
        const mime = res.headers.get('content-type') ?? 'image/jpeg';

        db.prepare(`
            INSERT INTO season_cover_art (season_id, mime, data) VALUES (?, ?, ?)
            ON CONFLICT(season_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
        `).run(tvSeason.id, mime, buffer);

        return new Response(null, { status: 204 });
    } catch (err) {
        console.error('TMDB season poster import failed:', err);
        return c.json({ error: 'Failed to import poster' }, 502);
    }
});

// ─── POST /tmdb/poster/:mediaId ───────────────────────────────────────────────
// Downloads a TMDB poster path and stores it as the item's cover art.

tmdbRouter.post('/poster/:mediaId', async (c: Context) => {
    if (!config.tmdbReadToken) return c.json({ error: 'TMDB not configured' }, 503);

    const mediaId = Number(c.req.param('mediaId'));
    const media = db.prepare('SELECT id FROM media_files WHERE id = ?').get(mediaId);
    if (!media) return c.json({ error: 'Not found' }, 404);

    let body: { poster_path: string };
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    if (!body.poster_path) return c.json({ error: 'poster_path required' }, 400);

    try {
        const imageUrl = `${IMG_BASE}/w500${body.poster_path}`;
        const res = await fetch(imageUrl);
        if (!res.ok) return c.json({ error: 'Failed to fetch poster from TMDB' }, 502);

        const buffer = Buffer.from(await res.arrayBuffer());
        const mime = res.headers.get('content-type') ?? 'image/jpeg';

        db.prepare(`
            INSERT INTO cover_art (media_file_id, mime, data) VALUES (?, ?, ?)
            ON CONFLICT(media_file_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
        `).run(mediaId, mime, buffer);

        return new Response(null, { status: 204 });
    } catch (err) {
        console.error('TMDB poster import failed:', err);
        return c.json({ error: 'Failed to import poster' }, 502);
    }
});
