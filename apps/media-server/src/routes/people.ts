import { Hono } from 'hono';
import type { Context } from 'hono';
import { db } from '../db/index.js';
import { buildUpdateSQL } from '../db/helpers.js';
import type { PersonRow, MediaPersonRow } from './types.js';

type IdParam = { id: string };
type MediaIdParam = { mediaId: string };

export const people = new Hono();

// ─── People CRUD ─────────────────────────────────────────────────────────────

people.get('/', (c: Context) => {
    const rows = db.prepare('SELECT * FROM people ORDER BY display_name').all() as PersonRow[];
    return c.json(rows);
});

people.get('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const row = db.prepare('SELECT * FROM people WHERE id = ?').get(id) as PersonRow | undefined;
    if (!row) return c.json({ error: 'Not found' }, 404);
    return c.json(row);
});

people.post('/', async (c: Context) => {
    let body: Partial<PersonRow>;
    try {
        body = await c.req.json();
    } catch {
        return c.json({ error: 'Invalid JSON' }, 400);
    }

    const display_name = (body.display_name ?? '').trim();
    if (!display_name) return c.json({ error: 'display_name is required' }, 400);

    const result = db.prepare(`
        INSERT INTO people (display_name, prefix, first_name, middle_name, last_name, suffix, pronouns)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        display_name,
        body.prefix ?? null,
        body.first_name ?? null,
        body.middle_name ?? null,
        body.last_name ?? null,
        body.suffix ?? null,
        body.pronouns ?? null,
    );

    const row = db.prepare('SELECT * FROM people WHERE id = ?').get(result.lastInsertRowid) as PersonRow;
    return c.json(row, 201);
});

people.patch('/:id', async (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    let body: Partial<PersonRow>;
    try { body = await c.req.json<Partial<PersonRow>>(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const update = buildUpdateSQL(
        ['display_name', 'prefix', 'first_name', 'middle_name', 'last_name', 'suffix', 'pronouns'],
        body as Record<string, unknown>
    );
    if (!update) return c.json({ error: 'No fields to update' }, 400);

    update.values.push(id);
    const result = db.prepare(`UPDATE people SET ${update.setClauses} WHERE id = ?`).run(...update.values);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);

    const row = db.prepare('SELECT * FROM people WHERE id = ?').get(id) as PersonRow;
    return c.json(row);
});

people.delete('/:id', (c: Context<any, string, { in: { param: IdParam } }>) => {
    const id = Number(c.req.param('id'));
    const result = db.prepare('DELETE FROM people WHERE id = ?').run(id);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});

// ─── Media–people associations ───────────────────────────────────────────────

// GET /people/for-media/:mediaId — all people attached to a media item
people.get('/for-media/:mediaId', (c: Context<any, string, { in: { param: MediaIdParam } }>) => {
    const mediaId = Number(c.req.param('mediaId'));
    const rows = db.prepare(`
        SELECT mp.id AS entry_id, mp.role, p.*
        FROM media_people mp
        JOIN people p ON p.id = mp.person_id
        WHERE mp.media_file_id = ?
        ORDER BY mp.role, p.display_name
    `).all(mediaId) as (PersonRow & { entry_id: number; role: string })[];
    return c.json(rows);
});

// POST /people/for-media/:mediaId — attach a person (by id) with a role
people.post('/for-media/:mediaId', async (c: Context<any, string, { in: { param: MediaIdParam } }>) => {
    const mediaId = Number(c.req.param('mediaId'));
    let body: { person_id: number; role: string };
    try {
        body = await c.req.json();
    } catch {
        return c.json({ error: 'Invalid JSON' }, 400);
    }

    if (!body.person_id || !body.role?.trim()) {
        return c.json({ error: 'person_id and role are required' }, 400);
    }

    const media = db.prepare('SELECT id FROM media_files WHERE id = ?').get(mediaId);
    if (!media) return c.json({ error: 'Media item not found' }, 404);

    const person = db.prepare('SELECT id FROM people WHERE id = ?').get(body.person_id);
    if (!person) return c.json({ error: 'Person not found' }, 404);

    try {
        const result = db.prepare(`
            INSERT INTO media_people (media_file_id, person_id, role) VALUES (?, ?, ?)
        `).run(mediaId, body.person_id, body.role.trim());

        const row = db.prepare(`
            SELECT mp.id AS entry_id, mp.role, p.*
            FROM media_people mp
            JOIN people p ON p.id = mp.person_id
            WHERE mp.id = ?
        `).get(result.lastInsertRowid) as PersonRow & { entry_id: number; role: string };
        return c.json(row, 201);
    } catch {
        return c.json({ error: 'This person already has this role on this item' }, 409);
    }
});

// DELETE /people/for-media/:mediaId/:entryId — remove a media_people row
people.delete('/for-media/:mediaId/:entryId', (c: Context) => {
    const entryId = Number(c.req.param('entryId'));
    const mediaId = Number(c.req.param('mediaId'));
    const result = db.prepare(
        'DELETE FROM media_people WHERE id = ? AND media_file_id = ?'
    ).run(entryId, mediaId);
    if (result.changes === 0) return c.json({ error: 'Not found' }, 404);
    return new Response(null, { status: 204 });
});
