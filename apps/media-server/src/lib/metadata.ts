import { parseFile } from 'music-metadata';
import { spawn } from 'node:child_process';

export type AudioMetadata = {
    title: string | null;
    artist: string | null;
    album: string | null;
    duration: number | null;
    coverArt: { data: Buffer; mime: string } | null;
    genre: string | null;
    track_number: number | null;
    disc_number: number | null;
    album_artist: string | null;
    composer: string | null;
    lyricist: string | null;
    year: number | null;
};

export type MediaStream = {
    stream_index: number;
    codec_type: 'audio' | 'subtitle';
    codec_name: string | null;
    language: string | null;
    title: string | null;
};

export type VideoMetadata = {
    duration: number | null;
    resolution: string | null;
    video_codec: string | null;
    streams: MediaStream[];
};

export type ChapterMeta = {
    chapter_index: number;
    title: string | null;
    start_ms: number;
};

const FFPROBE_TIMEOUT_MS = 30_000;

function spawnFfprobeWithTimeout(args: string[]): { proc: ReturnType<typeof spawn>; cancel: () => void } {
    const proc = spawn('ffprobe', args);
    const timer = setTimeout(() => {
        console.error(`[metadata] ffprobe timed out after ${FFPROBE_TIMEOUT_MS}ms, killing (args: ${args.slice(-1)[0]})`);
        proc.kill('SIGKILL');
    }, FFPROBE_TIMEOUT_MS);
    const cancel = () => clearTimeout(timer);
    proc.on('close', cancel);
    proc.on('error', cancel);
    return { proc, cancel };
}

export const readChapters = (filePath: string): Promise<ChapterMeta[]> => {
    return new Promise((resolve) => {
        const { proc: ffprobe } = spawnFfprobeWithTimeout([
            '-v', 'quiet',
            '-print_format', 'json',
            '-show_chapters',
            filePath,
        ]);

        let output = '';
        ffprobe.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });

        ffprobe.on('close', (code) => {
            if (code !== 0 || !output) { resolve([]); return; }
            try {
                const parsed = JSON.parse(output) as {
                    chapters?: { start_time?: string; tags?: { title?: string } }[];
                };
                const chapters: ChapterMeta[] = (parsed.chapters ?? []).map((ch, idx) => ({
                    chapter_index: idx,
                    title: ch.tags?.title ?? null,
                    start_ms: ch.start_time ? Math.round(parseFloat(ch.start_time) * 1000) : 0,
                }));
                resolve(chapters);
            } catch {
                resolve([]);
            }
        });

        ffprobe.on('error', () => resolve([]));
    });
};

export const readAudioMetadata = async (filePath: string): Promise<AudioMetadata> => {
    try {
        const metadata = await parseFile(filePath, { duration: true });
        const { common, format } = metadata;

        const picture = common.picture?.[0] ?? null;

        const result = {
            title: common.title ?? null,
            artist: common.artist ?? null,
            album: common.album ?? null,
            duration: format.duration ?? null,
            coverArt: picture ? { data: Buffer.from(picture.data), mime: picture.format } : null,
            genre: common.genre?.[0] ?? null,
            track_number: common.track?.no ?? null,
            disc_number: common.disk?.no ?? null,
            album_artist: common.albumartist ?? null,
            composer: common.composer?.join(', ') ?? null,
            lyricist: common.lyricist?.join(', ') ?? null,
            year: common.year ?? null,
        };
        console.log(`[metadata] "${filePath.split('/').pop()}" → track=${JSON.stringify(common.track)}, disk=${JSON.stringify(common.disk)}, parsed track_number=${result.track_number}, disc_number=${result.disc_number}`);
        return result;
    } catch (err) {
        console.error(`[metadata] Failed to read audio metadata for "${filePath}":`, err);
        throw err;
    }
};

export const readVideoMetadata = async (filePath: string): Promise<VideoMetadata> => {
    return new Promise((resolve) => {
        const { proc: ffprobe } = spawnFfprobeWithTimeout([
            '-v', 'quiet',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            filePath,
        ]);

        let output = '';
        ffprobe.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });

        ffprobe.on('close', (code) => {
            if (code !== 0 || !output) {
                console.error(`[metadata] ffprobe exited with code ${code} for "${filePath}" — metadata will be null`);
                resolve({ duration: null, resolution: null, video_codec: null, streams: [] });
                return;
            }
            try {
                const parsed = JSON.parse(output) as {
                    format?: { duration?: string };
                    streams?: {
                        index?: number;
                        codec_type?: string;
                        codec_name?: string;
                        width?: number;
                        height?: number;
                        tags?: { language?: string; title?: string };
                    }[];
                };
                const duration = parsed.format?.duration ? parseFloat(parsed.format.duration) : null;
                const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
                const resolution = videoStream?.width && videoStream?.height
                    ? `${videoStream.width}x${videoStream.height}`
                    : null;
                const video_codec = videoStream?.codec_name ?? null;
                const streams: MediaStream[] = (parsed.streams ?? [])
                    .filter((s) => s.codec_type === 'audio' || s.codec_type === 'subtitle')
                    .map((s) => ({
                        stream_index: s.index ?? 0,
                        codec_type: s.codec_type as 'audio' | 'subtitle',
                        codec_name: s.codec_name ?? null,
                        language: s.tags?.language ?? null,
                        title: s.tags?.title ?? null,
                    }));
                resolve({ duration, resolution, video_codec, streams });
            } catch (err) {
                console.error(`[metadata] Failed to parse ffprobe output for "${filePath}":`, err);
                resolve({ duration: null, resolution: null, video_codec: null, streams: [] });
            }
        });

        ffprobe.on('error', (err) => {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
                console.error('[metadata] ffprobe not found — install ffmpeg to enable video metadata extraction');
            } else {
                console.error(`[metadata] ffprobe error for "${filePath}":`, err);
            }
            resolve({ duration: null, resolution: null, video_codec: null, streams: [] });
        });
    });
};
