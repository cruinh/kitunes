import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { db } from '../db/index.js';
import { config } from '../config.js';
import { readChapters } from '../lib/metadata.js';

type IdParam = { id: string };

type ChapterRow = {
    id: number;
    media_file_id: number;
    chapter_index: number;
    title: string | null;
    start_ms: number;
};

function thumbnailPath(mediaId: number, chapterIndex: number): string {
    return path.join(config.chapterThumbnailsDir, String(mediaId), `${chapterIndex}.jpg`);
}

function generateThumbnail(filePath: string, startMs: number, outputPath: string): Promise<boolean> {
    return new Promise((resolve) => {
        const ff = spawn('ffmpeg', [
            '-y',
            '-ss', (startMs / 1000).toFixed(3),
            '-i', filePath,
            '-vframes', '1',
            '-q:v', '3',
            '-vf', 'scale=320:-1',
            outputPath,
        ]);
        ff.on('close', (code) => resolve(code === 0));
        ff.on('error', () => resolve(false));
    });
}

export const chaptersRouter = new Hono();

// ─── GET /chapters/:id ────────────────────────────────────────────────────────

chaptersRouter.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const rows = db.prepare(
        'SELECT * FROM chapters WHERE media_file_id = ? ORDER BY chapter_index ASC'
    ).all(id) as ChapterRow[];

    return c.json(rows.map((r) => ({
        ...r,
        has_thumbnail: existsSync(thumbnailPath(id, r.chapter_index)),
    })));
});

// ─── POST /chapters/:id/generate ─────────────────────────────────────────────

chaptersRouter.post('/:id/generate', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const media = db.prepare(
        'SELECT id, path FROM media_files WHERE id = ? AND type = ?'
    ).get(id, 'video') as { id: number; path: string } | undefined;
    if (!media) return c.json({ error: 'Not found' }, 404);

    const chapters = await readChapters(media.path);

    db.transaction(() => {
        db.prepare('DELETE FROM chapters WHERE media_file_id = ?').run(id);
        const insert = db.prepare(
            'INSERT INTO chapters (media_file_id, chapter_index, title, start_ms) VALUES (?, ?, ?, ?)'
        );
        for (const ch of chapters) {
            insert.run(id, ch.chapter_index, ch.title, ch.start_ms);
        }
    })();

    if (chapters.length === 0) {
        return c.json({ chapters_found: 0, thumbnails_generated: 0 });
    }

    const dir = path.join(config.chapterThumbnailsDir, String(id));
    mkdirSync(dir, { recursive: true });

    let thumbnailsGenerated = 0;
    for (const ch of chapters) {
        const ok = await generateThumbnail(media.path, ch.start_ms, thumbnailPath(id, ch.chapter_index));
        if (ok) thumbnailsGenerated++;
    }

    return c.json({ chapters_found: chapters.length, thumbnails_generated: thumbnailsGenerated });
});

// ─── GET /chapters/:id/:index/thumbnail ──────────────────────────────────────

chaptersRouter.get('/:id/:index/thumbnail', async (c: Context) => {
    const id = Number(c.req.param('id'));
    const index = Number(c.req.param('index'));
    const thumbPath = thumbnailPath(id, index);

    if (!existsSync(thumbPath)) return c.json({ error: 'Not found' }, 404);

    const data = await readFile(thumbPath);
    return new Response(data, {
        headers: {
            'Content-Type': 'image/jpeg',
            'Content-Length': String(data.length),
            'Cache-Control': 'max-age=86400',
        },
    });
});
