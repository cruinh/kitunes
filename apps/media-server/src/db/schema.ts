export const createGroups = `
    CREATE TABLE IF NOT EXISTS groups (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        name      TEXT    NOT NULL,
        parent_id INTEGER REFERENCES groups(id) ON DELETE CASCADE
    )
`;

export const createMediaFiles = `
    CREATE TABLE IF NOT EXISTS media_files (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        path      TEXT    NOT NULL UNIQUE,
        type      TEXT    NOT NULL CHECK(type IN ('audio', 'video')),
        mime_type TEXT    NOT NULL,
        title     TEXT,
        artist    TEXT,
        album     TEXT,
        duration  REAL,
        group_id  INTEGER REFERENCES groups(id) ON DELETE SET NULL,
        added_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    )
`;

export const createCoverArt = `
    CREATE TABLE IF NOT EXISTS cover_art (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        media_file_id INTEGER NOT NULL UNIQUE REFERENCES media_files(id) ON DELETE CASCADE,
        mime          TEXT    NOT NULL,
        data          BLOB    NOT NULL
    )
`;

export const createGroupCoverArt = `
    CREATE TABLE IF NOT EXISTS group_cover_art (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id INTEGER NOT NULL UNIQUE REFERENCES groups(id) ON DELETE CASCADE,
        mime     TEXT    NOT NULL,
        data     BLOB    NOT NULL
    )
`;

export const createPlaylists = `
    CREATE TABLE IF NOT EXISTS playlists (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL,
        description TEXT
    )
`;

export const createPlaylistItems = `
    CREATE TABLE IF NOT EXISTS playlist_items (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        media_id    INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        position    INTEGER NOT NULL,
        UNIQUE(playlist_id, media_id)
    )
`;

export const createAudioMetadata = `
    CREATE TABLE IF NOT EXISTS audio_metadata (
        media_file_id INTEGER PRIMARY KEY REFERENCES media_files(id) ON DELETE CASCADE,
        genre         TEXT,
        track_number  INTEGER,
        disc_number   INTEGER,
        album_artist  TEXT,
        artist        TEXT,
        album         TEXT
    )
`;

export const createVideoMetadata = `
    CREATE TABLE IF NOT EXISTS video_metadata (
        media_file_id   INTEGER PRIMARY KEY REFERENCES media_files(id) ON DELETE CASCADE,
        season          INTEGER,
        episode         INTEGER,
        air_date        TEXT,
        production_date TEXT,
        rating          TEXT,
        resolution      TEXT,
        video_type      TEXT,
        tmdb_id         INTEGER
    )
`;

export const createPeople = `
    CREATE TABLE IF NOT EXISTS people (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        display_name TEXT    NOT NULL,
        prefix       TEXT,
        first_name   TEXT,
        middle_name  TEXT,
        last_name    TEXT,
        suffix       TEXT,
        pronouns     TEXT
    )
`;

export const createMediaPeople = `
    CREATE TABLE IF NOT EXISTS media_people (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        media_file_id INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        person_id     INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        role          TEXT    NOT NULL,
        UNIQUE(media_file_id, person_id, role)
    )
`;

export const createTags = `
    CREATE TABLE IF NOT EXISTS tags (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT    NOT NULL UNIQUE
    )
`;

export const createMediaTags = `
    CREATE TABLE IF NOT EXISTS media_tags (
        media_file_id INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        tag_id        INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (media_file_id, tag_id)
    )
`;

export const createChapters = `
    CREATE TABLE IF NOT EXISTS chapters (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        media_file_id INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        chapter_index INTEGER NOT NULL,
        title         TEXT,
        start_ms      INTEGER NOT NULL,
        UNIQUE(media_file_id, chapter_index)
    )
`;

export const createMediaStreams = `
    CREATE TABLE IF NOT EXISTS media_streams (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        media_file_id INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        stream_index  INTEGER NOT NULL,
        codec_type    TEXT    NOT NULL CHECK(codec_type IN ('audio', 'subtitle')),
        codec_name    TEXT,
        language      TEXT,
        title         TEXT
    )
`;

export const createTranscodeJobs = `
    CREATE TABLE IF NOT EXISTS transcode_jobs (
        id                    INTEGER PRIMARY KEY AUTOINCREMENT,
        media_file_id         INTEGER NOT NULL REFERENCES media_files(id) ON DELETE CASCADE,
        audio_stream_index    INTEGER NOT NULL,
        subtitle_stream_index INTEGER,
        subtitle_type_index   INTEGER,
        status                TEXT NOT NULL DEFAULT 'pending'
                              CHECK(status IN ('pending', 'running', 'done', 'error')),
        progress              REAL NOT NULL DEFAULT 0,
        output_path           TEXT,
        error_message         TEXT,
        created_at            TEXT NOT NULL DEFAULT (datetime('now'))
    )
`;
