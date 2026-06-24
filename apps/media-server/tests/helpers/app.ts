import { Hono } from 'hono';
import type Database from 'better-sqlite3';

/**
 * Builds a minimal Hono app with the given routes mounted, for use in
 * integration tests. Import route modules AFTER calling vi.mock on db/index.js.
 */
export function buildApp(mounts: { path: string; router: Hono }[]): Hono {
  const app = new Hono();
  for (const { path, router } of mounts) {
    app.route(path, router);
  }
  return app;
}

/** Seed a minimal audio media_file row and return its id. */
export function seedAudioFile(db: Database.Database, overrides: Record<string, unknown> = {}): number {
  const result = db.prepare(`
    INSERT INTO media_files (path, type, mime_type, title, parent_dir, group_id)
    VALUES (?, 'audio', 'audio/mpeg', ?, ?, ?)
  `).run(
    overrides['path'] ?? '/music/track.mp3',
    overrides['title'] ?? 'Test Track',
    overrides['parent_dir'] ?? '/music',
    overrides['group_id'] ?? null,
  );
  const id = Number(result.lastInsertRowid);
  db.prepare(`
    INSERT INTO audio_metadata (media_file_id, artist, album, album_artist, track_number, disc_number)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    overrides['artist'] ?? null,
    overrides['album'] ?? null,
    overrides['album_artist'] ?? null,
    overrides['track_number'] ?? null,
    overrides['disc_number'] ?? null,
  );
  return id;
}

/** Seed a minimal video media_file row and return its id. */
export function seedVideoFile(db: Database.Database, overrides: Record<string, unknown> = {}): number {
  const result = db.prepare(`
    INSERT INTO media_files (path, type, mime_type, title, parent_dir, group_id)
    VALUES (?, 'video', 'video/mp4', ?, ?, ?)
  `).run(
    overrides['path'] ?? '/video/film.mp4',
    overrides['title'] ?? 'Test Film',
    overrides['parent_dir'] ?? '/video',
    overrides['group_id'] ?? null,
  );
  const id = Number(result.lastInsertRowid);
  db.prepare(`
    INSERT INTO video_metadata (media_file_id, video_type, series, season, episode)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    id,
    overrides['video_type'] ?? null,
    overrides['series'] ?? null,
    overrides['season'] ?? null,
    overrides['episode'] ?? null,
  );
  return id;
}
