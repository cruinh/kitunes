import { Hono } from 'hono';
import type { Context } from 'hono';
import { db } from '../db/index.js';
import { readAudioMetadata } from '../lib/metadata.js';

type CoverArtRow = {
    id: number;
    media_file_id: number;
    mime: string;
    data: Buffer;
};

type IdParam = { id: string };

export const artwork = new Hono();

artwork.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const row = db.prepare('SELECT * FROM cover_art WHERE media_file_id = ?').get(id) as CoverArtRow | undefined;
    if (!row) {
        return c.json({ error: 'Not found' }, 404);
    }

    return new Response(row.data, {
        status: 200,
        headers: {
            'Content-Type': row.mime,
            'Content-Length': String(row.data.length),
            'Cache-Control': 'max-age=86400',
        },
    });
});

// ─── PUT /artwork/:id — upload new cover art ──────────────────────────────────

artwork.put('/:id', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const media = db.prepare('SELECT id FROM media_files WHERE id = ?').get(id);
    if (!media) return c.json({ error: 'Not found' }, 404);

    const body = await c.req.parseBody();
    const file = body['image'];
    if (!file || typeof file === 'string') {
        return c.json({ error: 'Expected multipart field "image"' }, 400);
    }

    const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    const MAX_SIZE = 10 * 1024 * 1024; // 10 MB

    const mime = (file as File).type;
    if (!ALLOWED_MIMES.has(mime)) {
        return c.json({ error: 'Image must be JPEG, PNG, WebP, or GIF' }, 415);
    }

    if ((file as File).size > MAX_SIZE) {
        return c.json({ error: 'Image must be 10 MB or smaller' }, 413);
    }

    const buffer = Buffer.from(await (file as File).arrayBuffer());

    db.prepare(`
        INSERT INTO cover_art (media_file_id, mime, data) VALUES (?, ?, ?)
        ON CONFLICT(media_file_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
    `).run(id, mime, buffer);

    return new Response(null, { status: 204 });
});

// ─── POST /artwork/:id/revert — restore embedded art from file ────────────────

artwork.post('/:id/revert', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const media = db.prepare('SELECT id, path, type FROM media_files WHERE id = ?').get(id) as
        | { id: number; path: string; type: string }
        | undefined;
    if (!media) return c.json({ error: 'Not found' }, 404);

    if (media.type !== 'audio') {
        // Video files have no embedded cover art in this system.
        db.prepare('DELETE FROM cover_art WHERE media_file_id = ?').run(id);
        return new Response(null, { status: 204 });
    }

    const meta = await readAudioMetadata(media.path);
    if (meta.coverArt) {
        db.prepare(`
            INSERT INTO cover_art (media_file_id, mime, data) VALUES (?, ?, ?)
            ON CONFLICT(media_file_id) DO UPDATE SET mime = excluded.mime, data = excluded.data
        `).run(id, meta.coverArt.mime, meta.coverArt.data);
    } else {
        db.prepare('DELETE FROM cover_art WHERE media_file_id = ?').run(id);
    }

    return new Response(null, { status: 204 });
});
