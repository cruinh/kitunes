import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from '../config.js';
import { createGroups, createMediaFiles, createCoverArt, createGroupCoverArt, createPlaylists, createPlaylistItems, createAudioMetadata, createVideoMetadata, createPeople, createMediaPeople, createMediaStreams, createTranscodeJobs, createChapters, createTags, createMediaTags } from './schema.js';

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db: Database.Database = new Database(config.dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(createGroups);
db.exec(createGroupCoverArt);
db.exec(createMediaFiles);

// Non-destructive column additions (ALTER TABLE throws if column already exists).
try { db.exec(`ALTER TABLE media_files ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0`); } catch {}

db.exec(createCoverArt);
db.exec(createPlaylists);
db.exec(createPlaylistItems);
db.exec(createAudioMetadata);
db.exec(createVideoMetadata);
try { db.exec(`ALTER TABLE video_metadata ADD COLUMN video_codec TEXT`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN last_played_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE video_metadata ADD COLUMN series TEXT`); } catch {}
try { db.exec(`ALTER TABLE video_metadata ADD COLUMN tmdb_id INTEGER`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN lyrics TEXT`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN timed_lyrics TEXT`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN parent_dir TEXT`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN year INTEGER`); } catch {}
{
  const rows = db.prepare(`SELECT id, path FROM media_files WHERE parent_dir IS NULL`).all() as { id: number; path: string }[];
  if (rows.length > 0) {
    const upd = db.prepare(`UPDATE media_files SET parent_dir = ? WHERE id = ?`);
    db.transaction(() => { for (const r of rows) upd.run(dirname(r.path), r.id); })();
  }
}
try { db.exec(`ALTER TABLE transcode_jobs ADD COLUMN position INTEGER NOT NULL DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE transcode_jobs ADD COLUMN quality TEXT NOT NULL DEFAULT 'medium'`); } catch {}
try { db.exec(`ALTER TABLE transcode_jobs ADD COLUMN max_resolution INTEGER`); } catch {}
try { db.exec(`ALTER TABLE media_files ADD COLUMN show_year INTEGER NOT NULL DEFAULT 0`); } catch {}

// Migrate artist/album from media_files → audio_metadata.
try { db.exec(`ALTER TABLE audio_metadata ADD COLUMN artist TEXT`); } catch {}
try { db.exec(`ALTER TABLE audio_metadata ADD COLUMN album TEXT`); } catch {}
db.exec(`
    UPDATE audio_metadata
    SET
        artist = COALESCE(artist, (SELECT artist FROM media_files WHERE id = audio_metadata.media_file_id)),
        album  = COALESCE(album,  (SELECT album  FROM media_files WHERE id = audio_metadata.media_file_id))
    WHERE artist IS NULL OR album IS NULL
`);
db.exec(`UPDATE media_files SET artist = NULL, album = NULL WHERE artist IS NOT NULL OR album IS NOT NULL`);

db.exec(`
    CREATE TABLE IF NOT EXISTS tv_seasons (
        id      INTEGER PRIMARY KEY,
        show_id INTEGER NOT NULL,
        season  INTEGER NOT NULL,
        name    TEXT,
        UNIQUE(show_id, season)
    )
`);
db.exec(`
    CREATE TABLE IF NOT EXISTS season_cover_art (
        season_id INTEGER PRIMARY KEY REFERENCES tv_seasons(id) ON DELETE CASCADE,
        mime      TEXT NOT NULL,
        data      BLOB NOT NULL
    )
`);

// Back-fill positions for existing rows so order is deterministic.
db.exec(`UPDATE transcode_jobs SET position = id WHERE position = 0`);

db.exec(createPeople);
db.exec(createMediaPeople);
db.exec(createMediaStreams);
db.exec(createTranscodeJobs);
db.exec(createChapters);
db.exec(createTags);
db.exec(createMediaTags);
