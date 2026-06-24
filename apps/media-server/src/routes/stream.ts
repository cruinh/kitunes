import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync } from 'node:fs';
import { db } from '../db/index.js';
import { getMimeType } from '../lib/mime.js';
import { serveFile } from '../lib/range.js';
import type { MediaRow } from './types.js';

type IdParam = { id: string };

export const stream = new Hono();

stream.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));

    const row = db.prepare('SELECT * FROM media_files WHERE id = ?').get(id) as MediaRow | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    if (!existsSync(row.path)) return c.json({ error: 'File no longer exists on disk' }, 410);

    const mime = getMimeType(row.path);
    if (!mime) return c.json({ error: 'Unsupported file type' }, 422);

    return serveFile(c, row.path, mime);
});
