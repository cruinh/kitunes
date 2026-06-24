import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync, unlinkSync } from 'node:fs';
import { db } from '../db/index.js';
import { serveFile } from '../lib/range.js';
import { runNext, killJob, initTranscode, type JobRow, type Quality } from '../lib/transcodeQueue.js';

export { initTranscode };

// ─── Types ────────────────────────────────────────────────────────────────────

type StreamRow = {
    id: number;
    stream_index: number;
    codec_type: 'audio' | 'subtitle';
    codec_name: string | null;
    language: string | null;
    title: string | null;
};

type StartBody = {
    audio_stream_index: number;
    subtitle_stream_index: number | null;
    subtitle_type_index: number | null;
    quality?: Quality;
    max_resolution?: number | null;
};

// ─── Routers ──────────────────────────────────────────────────────────────────

/** Mounted at /library */
export const transcodeLibrary = new Hono();

/** Mounted at /transcode-jobs */
export const transcodeJobsRouter = new Hono();

/** Mounted at /transcoded */
export const transcodedRouter = new Hono();

// ─── GET /library/:id/streams ─────────────────────────────────────────────────

transcodeLibrary.get('/:id/streams', (c: Context) => {
    const id = Number(c.req.param('id'));

    const rows = db.prepare(`
        SELECT id, stream_index, codec_type, codec_name, language, title
        FROM media_streams
        WHERE media_file_id = ? AND codec_type != 'video'
        ORDER BY stream_index
    `).all(id) as StreamRow[];

    const audio: (StreamRow & { type_index: number })[] = [];
    const subtitle: (StreamRow & { type_index: number })[] = [];

    for (const r of rows) {
        if (r.codec_type === 'audio') {
            audio.push({ ...r, type_index: audio.length });
        } else {
            subtitle.push({ ...r, type_index: subtitle.length });
        }
    }

    return c.json({ audio, subtitle });
});

// ─── GET /library/:id/transcode-jobs ─────────────────────────────────────────

transcodeLibrary.get('/:id/transcode-jobs', (c: Context) => {
    const id = Number(c.req.param('id'));
    const rows = db.prepare(
        `SELECT * FROM transcode_jobs WHERE media_file_id = ? ORDER BY created_at DESC`
    ).all(id) as JobRow[];
    return c.json(rows);
});

// ─── POST /library/:id/transcode ─────────────────────────────────────────────

transcodeLibrary.post('/:id/transcode', async (c: Context) => {
    const id = Number(c.req.param('id'));

    const media = db.prepare(
        `SELECT path, duration FROM media_files WHERE id = ? AND type = 'video'`
    ).get(id) as { path: string; duration: number } | undefined;

    if (!media) return c.json({ error: 'Not found or not a video' }, 404);
    if (!existsSync(media.path)) return c.json({ error: 'File not found on disk' }, 410);

    let body: StartBody;
    try {
        body = await c.req.json<StartBody>();
    } catch {
        return c.json({ error: 'Invalid JSON' }, 400);
    }

    if (body.audio_stream_index == null) {
        return c.json({ error: 'audio_stream_index is required' }, 400);
    }

    const quality: Quality = body.quality ?? 'medium';
    const max_resolution = body.max_resolution ?? null;

    // Idempotent: return existing active/done job for the same settings.
    const existing = db.prepare(`
        SELECT * FROM transcode_jobs
        WHERE media_file_id = ?
          AND audio_stream_index = ?
          AND (
              (subtitle_stream_index IS NULL AND ? IS NULL)
              OR subtitle_stream_index = ?
          )
          AND quality = ?
          AND (
              (max_resolution IS NULL AND ? IS NULL)
              OR max_resolution = ?
          )
          AND status IN ('pending', 'running', 'done')
        ORDER BY created_at DESC
        LIMIT 1
    `).get(
        id,
        body.audio_stream_index,
        body.subtitle_stream_index ?? null,
        body.subtitle_stream_index ?? null,
        quality,
        max_resolution,
        max_resolution,
    ) as JobRow | undefined;

    if (existing) return c.json(existing, 200);

    const maxPos = (db.prepare(`SELECT MAX(position) AS m FROM transcode_jobs`).get() as { m: number | null }).m ?? 0;

    const inserted = db.prepare(`
        INSERT INTO transcode_jobs
            (media_file_id, audio_stream_index, subtitle_stream_index, subtitle_type_index, quality, max_resolution, status, position)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
        id,
        body.audio_stream_index,
        body.subtitle_stream_index ?? null,
        body.subtitle_type_index ?? null,
        quality,
        max_resolution,
        maxPos + 1,
    );

    const job = db.prepare('SELECT * FROM transcode_jobs WHERE id = ?').get(Number(inserted.lastInsertRowid)) as JobRow;
    runNext();
    return c.json(job, 201);
});

// ─── GET /transcode-jobs ──────────────────────────────────────────────────────

transcodeJobsRouter.get('/', (c: Context) => {
    const rows = db.prepare(`
        SELECT tj.*, mf.title AS media_title, mf.path AS media_path
        FROM transcode_jobs tj
        JOIN media_files mf ON mf.id = tj.media_file_id
        WHERE tj.status IN ('pending', 'running')
        ORDER BY tj.position ASC
    `).all();
    return c.json(rows);
});

// ─── PUT /transcode-jobs/reorder ─────────────────────────────────────────────

transcodeJobsRouter.put('/reorder', async (c: Context) => {
    const body = await c.req.json<{ ordered_ids: number[] }>();
    if (!Array.isArray(body.ordered_ids)) return c.json({ error: 'ordered_ids required' }, 400);

    const updatePos = db.prepare(`UPDATE transcode_jobs SET position = ? WHERE id = ? AND status = 'pending'`);
    db.transaction(() => {
        body.ordered_ids.forEach((id, index) => updatePos.run(index + 1, id));
    })();

    return new Response(null, { status: 204 });
});

// ─── POST /transcode-jobs/:jobId/prioritize ───────────────────────────────────

transcodeJobsRouter.post('/:jobId/prioritize', (c: Context) => {
    const jobId = Number(c.req.param('jobId'));

    const job = db.prepare(`SELECT status, position FROM transcode_jobs WHERE id = ?`).get(jobId) as { status: string; position: number } | undefined;
    if (!job) return c.json({ error: 'Not found' }, 404);
    if (job.status !== 'pending') return c.json({ error: 'Only pending jobs can be prioritised' }, 409);

    const minPos = (db.prepare(`SELECT MIN(position) AS m FROM transcode_jobs WHERE status = 'pending'`).get() as { m: number | null }).m ?? 1;
    db.prepare(`UPDATE transcode_jobs SET position = ? WHERE id = ?`).run(minPos - 1, jobId);

    return new Response(null, { status: 204 });
});

// ─── GET /transcode-jobs/:jobId ───────────────────────────────────────────────

transcodeJobsRouter.get('/:jobId', (c: Context) => {
    const jobId = Number(c.req.param('jobId'));
    const job = db.prepare('SELECT * FROM transcode_jobs WHERE id = ?').get(jobId) as JobRow | undefined;
    if (!job) return c.json({ error: 'Not found' }, 404);
    return c.json(job);
});

// ─── DELETE /transcode-jobs/:jobId ────────────────────────────────────────────

transcodeJobsRouter.delete('/:jobId', (c: Context) => {
    const jobId = Number(c.req.param('jobId'));
    const job = db.prepare('SELECT * FROM transcode_jobs WHERE id = ?').get(jobId) as JobRow | undefined;
    if (!job) return c.json({ error: 'Not found' }, 404);

    const wasRunning = killJob(jobId);

    if (job.output_path) {
        try { unlinkSync(job.output_path); } catch { /* already gone */ }
    }

    db.prepare('DELETE FROM transcode_jobs WHERE id = ?').run(jobId);
    if (wasRunning) runNext();

    return new Response(null, { status: 204 });
});

// ─── GET /transcoded/:jobId ───────────────────────────────────────────────────

transcodedRouter.get('/:jobId', (c: Context) => {
    const jobId = Number(c.req.param('jobId'));
    const job = db.prepare('SELECT * FROM transcode_jobs WHERE id = ?').get(jobId) as JobRow | undefined;

    if (!job) return c.json({ error: 'Not found' }, 404);
    if (job.status !== 'done') return c.json({ error: 'Transcode not complete' }, 409);
    if (!job.output_path || !existsSync(job.output_path)) {
        return c.json({ error: 'Output file missing' }, 410);
    }

    return serveFile(c, job.output_path, 'video/mp4');
});
