import Database from 'better-sqlite3';
import {
  createGroups, createMediaFiles, createCoverArt, createGroupCoverArt,
  createPlaylists, createPlaylistItems, createAudioMetadata, createVideoMetadata,
  createPeople, createMediaPeople, createMediaStreams, createTranscodeJobs,
  createChapters, createTags, createMediaTags,
} from '../../src/db/schema.js';

export function createTestDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');

  db.exec(createGroups);
  db.exec(createGroupCoverArt);
  db.exec(createMediaFiles);
  db.exec(createCoverArt);
  db.exec(createPlaylists);
  db.exec(createPlaylistItems);
  db.exec(createAudioMetadata);
  db.exec(createVideoMetadata);
  db.exec(createPeople);
  db.exec(createMediaPeople);
  db.exec(createMediaStreams);
  db.exec(createTranscodeJobs);
  db.exec(createChapters);
  db.exec(createTags);
  db.exec(createMediaTags);

  // Non-destructive column additions that exist in production
  try { db.exec(`ALTER TABLE media_files ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { db.exec(`ALTER TABLE video_metadata ADD COLUMN video_codec TEXT`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN last_played_at TEXT`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { db.exec(`ALTER TABLE video_metadata ADD COLUMN series TEXT`); } catch {}
  try { db.exec(`ALTER TABLE video_metadata ADD COLUMN tmdb_id INTEGER`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN timed_lyrics TEXT`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN parent_dir TEXT`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN year INTEGER`); } catch {}
  try { db.exec(`ALTER TABLE media_files ADD COLUMN show_year INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { db.exec(`ALTER TABLE audio_metadata ADD COLUMN artist TEXT`); } catch {}
  try { db.exec(`ALTER TABLE audio_metadata ADD COLUMN album TEXT`); } catch {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS tv_seasons (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL,
      season  INTEGER NOT NULL,
      name    TEXT,
      UNIQUE(show_id, season)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS season_cover_art (
      season_id INTEGER NOT NULL UNIQUE REFERENCES tv_seasons(id) ON DELETE CASCADE,
      mime      TEXT NOT NULL,
      data      BLOB NOT NULL
    )
  `);

  return db;
}
