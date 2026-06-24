import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { db } from '../db/index.js';
import { getMimeType } from './mime.js';
import { readAudioMetadata, readVideoMetadata, type MediaStream } from './metadata.js';

export function collectMediaFiles(dirPath: string, out: string[]): void {
    let entries: { name: string; isDirectory(): boolean; isFile(): boolean }[];
    try {
        entries = readdirSync(dirPath, { withFileTypes: true }) as typeof entries;
    } catch {
        return;
    }
    for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            collectMediaFiles(fullPath, out);
        } else if (entry.isFile() && getMimeType(entry.name) !== null) {
            out.push(fullPath);
        }
    }
}

export async function addSingleFile(filePath: string): Promise<
    | { ok: true; id: number }
    | { ok: false; reason: string }
> {
    const mime = getMimeType(filePath);
    if (!mime) return { ok: false, reason: 'unsupported file type' };

    const type: 'audio' | 'video' = mime.startsWith('audio/') ? 'audio' : 'video';

    let title: string | null = null;
    let artist: string | null = null;
    let album: string | null = null;
    let duration: number | null = null;
    let coverArt: { data: Buffer; mime: string } | null = null;
    let genre: string | null = null;
    let track_number: number | null = null;
    let disc_number: number | null = null;
    let album_artist: string | null = null;
    let year: number | null = null;
    let resolution: string | null = null;
    let video_codec: string | null = null;
    let streams: MediaStream[] = [];

    if (type === 'audio') {
        const meta = await readAudioMetadata(filePath);
        title = meta.title;
        artist = meta.artist;
        album = meta.album;
        duration = meta.duration;
        coverArt = meta.coverArt;
        genre = meta.genre;
        track_number = meta.track_number;
        disc_number = meta.disc_number;
        album_artist = meta.album_artist;
        year = meta.year;
    } else {
        const meta = await readVideoMetadata(filePath);
        duration = meta.duration;
        resolution = meta.resolution;
        video_codec = meta.video_codec;
        streams = meta.streams;
        const basename = filePath.split('/').pop() ?? filePath;
        title = basename.replace(/\.[^.]+$/, '');
    }

    const id = db.transaction(() => {
        const result = db.prepare(`
            INSERT INTO media_files (path, type, mime_type, title, duration, parent_dir, year)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(filePath, type, mime, title, duration, path.dirname(filePath), year);
        const newId = result.lastInsertRowid;

        if (coverArt) {
            db.prepare('INSERT INTO cover_art (media_file_id, mime, data) VALUES (?, ?, ?)').run(newId, coverArt.mime, coverArt.data);
        }
        if (type === 'audio') {
            db.prepare(`
                INSERT INTO audio_metadata (media_file_id, genre, track_number, disc_number, album_artist, artist, album)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(newId, genre, track_number, disc_number, album_artist, artist, album);
        } else {
            db.prepare('INSERT INTO video_metadata (media_file_id, resolution, video_codec) VALUES (?, ?, ?)').run(newId, resolution, video_codec);
            const insertStream = db.prepare(
                'INSERT INTO media_streams (media_file_id, stream_index, codec_type, codec_name, language, title) VALUES (?, ?, ?, ?, ?, ?)'
            );
            for (const s of streams) {
                insertStream.run(newId, s.stream_index, s.codec_type, s.codec_name, s.language, s.title);
            }
        }
        return newId;
    })();

    return { ok: true, id: Number(id) };
}

export async function addBatch(inputPaths: string[]): Promise<{
    added: number[];
    skipped: { path: string; reason: string }[];
}> {
    const candidates: string[] = [];
    for (const inputPath of inputPaths) {
        if (!existsSync(inputPath)) continue;
        const stat = statSync(inputPath);
        if (stat.isDirectory()) collectMediaFiles(inputPath, candidates);
        else if (stat.isFile()) candidates.push(inputPath);
    }

    const existing = new Set(
        (db.prepare('SELECT path FROM media_files').all() as { path: string }[]).map((r) => r.path)
    );

    const added: number[] = [];
    const skipped: { path: string; reason: string }[] = [];

    console.log(`[addBatch] starting: ${candidates.length} candidate(s)`);

    for (let i = 0; i < candidates.length; i++) {
        const filePath = candidates[i];
        if (i > 0 && i % 50 === 0) {
            console.log(`[addBatch] progress: ${i}/${candidates.length} (added=${added.length} skipped=${skipped.length})`);
        }
        if (existing.has(filePath)) {
            skipped.push({ path: filePath, reason: 'already in library' });
            continue;
        }
        try {
            const result = await addSingleFile(filePath);
            if (result.ok) {
                added.push(result.id);
                existing.add(filePath);
            } else {
                skipped.push({ path: filePath, reason: result.reason });
            }
        } catch (err) {
            console.error(`[addBatch] unexpected error for "${filePath}":`, err);
            skipped.push({ path: filePath, reason: 'unexpected error during import' });
        }
    }

    console.log(`[addBatch] done: added=${added.length} skipped=${skipped.length}`);
    return { added, skipped };
}
