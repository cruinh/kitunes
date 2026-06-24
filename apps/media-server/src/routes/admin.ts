import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync, statSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { db } from '../db/index.js';
import { config } from '../config.js';
import { getMimeType } from '../lib/mime.js';

function getAvailableBytes(): number | null {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('node:fs') as typeof import('node:fs');
        // @ts-expect-error — statfsSync not in all @types/node versions
        const stats = fs.statfsSync(config.transcodeDir);
        return stats.bavail * stats.bsize;
    } catch {
        return null;
    }
}

export const admin = new Hono();

// ─── Types ────────────────────────────────────────────────────────────────────

type DoneJobRow = {
    id: number;
    media_file_id: number;
    output_path: string | null;
    created_at: string;
    title: string | null;
    source_path: string;
    audio_stream_index: number;
    subtitle_stream_index: number | null;
    subtitle_type_index: number | null;
    quality: string;
    max_resolution: number | null;
};

type MediaFileRow = {
    id: number;
    path: string;
    title: string | null;
};

// ─── GET /admin/db-stats ──────────────────────────────────────────────────────

admin.get('/db-stats', (c: Context) => {
    const walPages   = (db.pragma('wal_pages',    { simple: true }) as number) ?? null;
    const pageSize   = (db.pragma('page_size',    { simple: true }) as number) ?? null;
    const pageCount  = (db.pragma('page_count',   { simple: true }) as number) ?? null;
    const cacheSize  = (db.pragma('cache_size',   { simple: true }) as number) ?? null;
    const mediaCount = (db.prepare('SELECT COUNT(*) AS n FROM media_files').get() as { n: number }).n;
    return c.json({ walPages, pageSize, pageCount, mediaCount, cacheSize });
});

// ─── POST /admin/wal-checkpoint ───────────────────────────────────────────────

admin.post('/wal-checkpoint', (c: Context) => {
    const result = db.pragma('wal_checkpoint(TRUNCATE)') as { busy: number; log: number; checkpointed: number }[];
    return c.json(result[0] ?? {});
});

// ─── GET /admin/storage ───────────────────────────────────────────────────────

admin.get('/storage', (c: Context) => {
    const jobs = db.prepare(`
        SELECT tj.id, tj.media_file_id, tj.output_path, tj.created_at,
               tj.audio_stream_index, tj.subtitle_stream_index, tj.subtitle_type_index,
               tj.quality, tj.max_resolution,
               mf.title, mf.path AS source_path
        FROM transcode_jobs tj
        JOIN media_files mf ON mf.id = tj.media_file_id
        WHERE tj.status = 'done'
        ORDER BY tj.created_at DESC
    `).all() as DoneJobRow[];

    const files = jobs.map(job => {
        let size_bytes = 0;
        const file_exists = job.output_path ? existsSync(job.output_path) : false;
        if (file_exists && job.output_path) {
            try { size_bytes = statSync(job.output_path).size; } catch { /* ignore */ }
        }
        return {
            job_id: job.id,
            media_file_id: job.media_file_id,
            source_path: job.source_path,
            output_path: job.output_path,
            created_at: job.created_at,
            title: job.title ?? job.source_path.split('/').pop() ?? '',
            size_bytes,
            file_exists,
            audio_stream_index: job.audio_stream_index,
            subtitle_stream_index: job.subtitle_stream_index,
            subtitle_type_index: job.subtitle_type_index,
            quality: job.quality,
            max_resolution: job.max_resolution,
        };
    });

    const total_bytes = files.reduce((acc, f) => acc + f.size_bytes, 0);

    const available_bytes = getAvailableBytes();

    return c.json({ files, total_bytes, available_bytes });
});

// ─── DELETE /admin/storage — remove all done jobs ─────────────────────────────

admin.delete('/storage', (c: Context) => {
    const jobs = db.prepare(
        `SELECT id, output_path FROM transcode_jobs WHERE status = 'done'`
    ).all() as { id: number; output_path: string | null }[];

    for (const job of jobs) {
        if (job.output_path) {
            try { unlinkSync(job.output_path); } catch { /* already gone */ }
        }
    }

    if (jobs.length > 0) {
        const placeholders = jobs.map(() => '?').join(',');
        db.prepare(`DELETE FROM transcode_jobs WHERE id IN (${placeholders})`).run(...jobs.map(j => j.id));
    }

    return new Response(null, { status: 204 });
});

// ─── DELETE /admin/storage/:jobId — remove a specific done job ────────────────

admin.delete('/storage/:jobId', (c: Context) => {
    const jobId = Number(c.req.param('jobId'));
    const job = db.prepare(
        `SELECT id, output_path, status FROM transcode_jobs WHERE id = ?`
    ).get(jobId) as { id: number; output_path: string | null; status: string } | undefined;

    if (!job) return c.json({ error: 'Not found' }, 404);
    if (job.status !== 'done') return c.json({ error: 'Job is not in done state' }, 409);

    if (job.output_path) {
        try { unlinkSync(job.output_path); } catch { /* already gone */ }
    }

    db.prepare('DELETE FROM transcode_jobs WHERE id = ?').run(jobId);
    return new Response(null, { status: 204 });
});

// ─── GET /admin/disk-usage ────────────────────────────────────────────────────

admin.get('/disk-usage', (c: Context) => {
    let db_bytes = 0;
    try {
        db_bytes += statSync(config.dbPath).size;
        const walPath = config.dbPath + '-wal';
        if (existsSync(walPath)) db_bytes += statSync(walPath).size;
    } catch { /* ignore */ }

    const coverArtRow = db.prepare('SELECT SUM(LENGTH(data)) AS total FROM cover_art').get() as { total: number | null };
    const cover_art_bytes = coverArtRow.total ?? 0;

    const transcodeJobs = db.prepare(
        `SELECT output_path FROM transcode_jobs WHERE status = 'done' AND output_path IS NOT NULL`
    ).all() as { output_path: string }[];
    let transcode_bytes = 0;
    for (const job of transcodeJobs) {
        try {
            if (existsSync(job.output_path)) transcode_bytes += statSync(job.output_path).size;
        } catch { /* ignore */ }
    }

    const mediaFiles = db.prepare(
        `SELECT path, type FROM media_files`
    ).all() as { path: string; type: string | null }[];
    let audio_bytes = 0;
    let video_bytes = 0;
    for (const file of mediaFiles) {
        try {
            const size = statSync(file.path).size;
            if (file.type === 'video') video_bytes += size;
            else audio_bytes += size;
        } catch { /* file may have moved */ }
    }
    const media_bytes = audio_bytes + video_bytes;

    const total_bytes = db_bytes + cover_art_bytes + transcode_bytes + media_bytes;
    const available_bytes = getAvailableBytes();

    return c.json({ db_bytes, cover_art_bytes, transcode_bytes, media_bytes, audio_bytes, video_bytes, total_bytes, available_bytes });
});

// ─── GET /admin/integrity ─────────────────────────────────────────────────────

admin.get('/integrity', (c: Context) => {
    const rows = db.prepare(
        'SELECT id, path, title FROM media_files ORDER BY title, path'
    ).all() as MediaFileRow[];

    const invalid = rows.filter(r => !existsSync(r.path));

    return c.json({ count: invalid.length, items: invalid });
});

// ─── DELETE /admin/integrity — remove records pointing to missing files ────────

admin.delete('/integrity', (c: Context) => {
    const rows = db.prepare('SELECT id, path FROM media_files').all() as { id: number; path: string }[];
    const invalidIds = rows.filter(r => !existsSync(r.path)).map(r => r.id);

    if (invalidIds.length > 0) {
        const placeholders = invalidIds.map(() => '?').join(',');
        db.prepare(`DELETE FROM media_files WHERE id IN (${placeholders})`).run(...invalidIds);
    }

    return c.json({ removed: invalidIds.length });
});

// ─── PATCH /admin/integrity/:id — relink a record to a new file path ──────────

admin.patch('/integrity/:id', async (c: Context) => {
    const id = Number(c.req.param('id'));

    let body: { new_path: string };
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }
    const newPath = body.new_path?.trim();
    if (!newPath) return c.json({ error: 'new_path required' }, 400);

    const existing = db.prepare('SELECT id, path FROM media_files WHERE id = ?').get(id) as { id: number; path: string } | undefined;
    if (!existing) return c.json({ error: 'Not found' }, 404);
    if (existsSync(existing.path)) return c.json({ error: 'Original file still exists at its path' }, 422);
    if (!existsSync(newPath)) return c.json({ error: 'New file not found on disk' }, 422);

    const conflict = db.prepare('SELECT id FROM media_files WHERE path = ? AND id != ?').get(newPath, id);
    if (conflict) return c.json({ error: 'That file is already in the library' }, 409);

    const mime = getMimeType(newPath);
    if (!mime) return c.json({ error: 'Not a recognized media file type' }, 422);

    db.prepare('UPDATE media_files SET path = ?, parent_dir = ?, mime_type = ? WHERE id = ?')
        .run(newPath, dirname(newPath), mime, id);

    return c.json({ ok: true });
});
