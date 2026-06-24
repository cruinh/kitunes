import { Hono } from 'hono';
import type { Context } from 'hono';
import { readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { getMimeType } from '../lib/mime.js';
import { db } from '../db/index.js';

export const fs = new Hono();

fs.get('/', (c: Context) => {
    const dirPath = c.req.query('path') ?? '/';

    if (!existsSync(dirPath)) {
        return c.json({ error: 'Path does not exist' }, 400);
    }

    let stat: ReturnType<typeof statSync>;
    try {
        stat = statSync(dirPath);
    } catch {
        return c.json({ error: 'Could not stat path' }, 400);
    }

    if (!stat.isDirectory()) {
        return c.json({ error: 'Path is not a directory' }, 400);
    }

    let dirents: import('node:fs').Dirent<string>[];
    try {
        dirents = readdirSync(dirPath, { withFileTypes: true, encoding: 'utf8' });
    } catch {
        return c.json({ error: 'Could not read directory' }, 400);
    }

    const dirs = dirents
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => ({
            name: d.name,
            type: 'dir' as const,
            path: path.join(dirPath, d.name),
            mime: null,
            is_media: false,
            in_library: false,
        }));

    const libraryPaths = new Set<string>(
        (db.prepare('SELECT path FROM media_files').all() as { path: string }[]).map((r) => r.path)
    );

    const files = dirents
        .filter((d) => d.isFile() && !d.name.startsWith('.'))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => {
            const filePath = path.join(dirPath, d.name);
            const mime = getMimeType(d.name);
            return {
                name: d.name,
                type: 'file' as const,
                path: filePath,
                mime,
                is_media: mime !== null,
                in_library: libraryPaths.has(filePath),
            };
        });

    const parent = dirPath === '/' ? null : path.dirname(dirPath);

    return c.json({
        path: dirPath,
        parent,
        entries: [...dirs, ...files],
    });
});

fs.post('/mkdir', async (c: Context) => {
    const body = await c.req.json<{ path: string; name: string }>();
    const { path: parentPath, name } = body;

    if (!name || name.includes('/') || name.includes('\0') || name === '.' || name === '..') {
        return c.json({ error: 'Invalid directory name' }, 400);
    }
    if (!existsSync(parentPath)) {
        return c.json({ error: 'Parent directory does not exist' }, 400);
    }

    const newPath = path.join(parentPath, name);
    if (existsSync(newPath)) {
        return c.json({ error: 'Already exists' }, 409);
    }

    try {
        mkdirSync(newPath);
        return c.json({ path: newPath });
    } catch {
        return c.json({ error: 'Could not create directory' }, 500);
    }
});
