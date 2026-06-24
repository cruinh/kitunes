import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { db } from '../db/index.js';

export type HlsSession = {
    id: string;
    dir: string;
    process: ChildProcess;
    lastAccessed: number;
    subtitleStreamIndices: number[];
    ffmpegExited: boolean;
};

const sessions = new Map<string, HlsSession>();
const HLS_DIR = path.join(config.transcodeDir, 'hls');

type MediaRow = { path: string; video_codec: string | null };
type SubtitleRow = { stream_index: number; codec_name: string | null };

// Subtitle codecs that must be burned in — either image-based (FFmpeg cannot
// produce WebVTT from them) or richly styled (ass/ssa lose all styling when
// converted to plain WebVTT, so burn-in is the only faithful option).
const BURN_ONLY_SUBTITLE_CODECS = new Set([
    'hdmv_pgs_subtitle', 'dvdsub', 'dvb_subtitle', 'xsub', // image-based
    'ass', 'ssa',                                            // styled text
]);

export type HlsSessionOptions = {
    maxResolution?: number | null;
    audioStreamIndex?: number | null;
    /** Global stream index of an image-based subtitle to burn into the video. */
    burnSubtitleIndex?: number | null;
    /** Seek to this position (seconds) before starting — fast input seek, may be slightly inaccurate. */
    startTime?: number | null;
};

export function startSession(mediaFileId: number, options: HlsSessionOptions = {}): HlsSession | null {
    const media = db.prepare(`
        SELECT m.path, vm.video_codec
        FROM media_files m
        LEFT JOIN video_metadata vm ON vm.media_file_id = m.id
        WHERE m.id = ?
    `).get(mediaFileId) as MediaRow | undefined;

    if (!media) return null;

    const id = randomUUID();
    const dir = path.join(HLS_DIR, id);
    mkdirSync(dir, { recursive: true });

    const { maxResolution, audioStreamIndex, burnSubtitleIndex, startTime } = options;
    const burnSub = burnSubtitleIndex != null;
    // Remux (stream-copy) is only possible for h264 with no resolution cap and no subtitle burn-in.
    const canRemux = media.video_codec === 'h264' && !maxResolution && !burnSub;
    const seekArgs = startTime ? ['-ss', String(startTime)] : [];
    console.log(`[hls] starting session ${id} for ${media.path} (${canRemux ? 'remux' : 'transcode'}${maxResolution ? ` @${maxResolution}p` : ''}${audioStreamIndex != null ? ` audio:${audioStreamIndex}` : ''}${burnSub ? ` burn-sub:${burnSubtitleIndex}` : ''}${startTime ? ` from:${startTime}s` : ''})`);

    // Build video/map args — burn-in uses filter_complex to overlay the bitmap subtitle track.
    let mainArgs: string[];
    if (burnSub) {
        // [0:burnSubtitleIndex] references the subtitle track by its global stream index.
        // Scale (if requested) is handled inside the filter graph.
        const filterExpr = maxResolution
            ? `[0:v:0]scale=-2:${maxResolution}[sc];[sc][0:${burnSubtitleIndex}]overlay[v]`
            : `[0:v:0][0:${burnSubtitleIndex}]overlay[v]`;
        mainArgs = [
            '-filter_complex', filterExpr,
            '-map', '[v]',
            '-map', audioStreamIndex != null ? `0:${audioStreamIndex}` : '0:a:0',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
            '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p',
        ];
    } else {
        const scaleFilter = maxResolution ? ['-vf', `scale=-2:${maxResolution}`] : [];
        const mapArgs = audioStreamIndex != null
            ? ['-map', '0:v:0', '-map', `0:${audioStreamIndex}`]
            : [];
        mainArgs = [
            ...mapArgs,
            ...(canRemux
                ? ['-c:v', 'copy']
                : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
                   '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p',
                   ...scaleFilter]),
        ];
    }

    const tsOffsetArgs = startTime ? ['-output_ts_offset', String(startTime)] : [];
    const args = [
        '-y', ...seekArgs, '-i', media.path,
        ...mainArgs,
        '-c:a', 'aac', '-b:a', '192k',
        ...tsOffsetArgs,
        '-f', 'hls',
        '-hls_time', '4',
        '-hls_list_size', '0',
        '-hls_flags', 'append_list',
        '-hls_segment_filename', path.join(dir, 'seg%04d.ts'),
        path.join(dir, 'index.m3u8'),
    ];

    console.log(`[hls] ffmpeg args: ${['ffmpeg', ...args].join(' ')}`);
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });

    let stderrBuf = '';
    proc.stderr?.setEncoding('utf8');
    proc.stderr?.on('data', (d: string) => { stderrBuf += d; });

    proc.on('close', (code, signal) => {
        const session = sessions.get(id);
        if (session) session.ffmpegExited = true;
        const exitDesc = signal ? `signal ${signal}` : `code ${code}`;
        if (code !== 0) {
            console.error(`[hls] session ${id} ffmpeg exited with ${exitDesc}`);
            console.error(`[hls] ffmpeg stderr:\n${stderrBuf.slice(-2000)}`);
        } else {
            console.log(`[hls] session ${id} ffmpeg exited (${exitDesc})`);
        }
    });

    // Extract every text-based subtitle stream to its own VTT file concurrently.
    // Image-based codecs (PGS, DVDSUB, etc.) are skipped — FFmpeg cannot produce WebVTT from them.
    const subtitleRows = db.prepare(
        `SELECT stream_index, codec_name FROM media_streams WHERE media_file_id = ? AND codec_type != 'audio' AND codec_type != 'video' ORDER BY stream_index`
    ).all(mediaFileId) as SubtitleRow[];

    console.log(`[hls] session ${id}: subtitle streams in DB for media ${mediaFileId}: [${subtitleRows.map((r) => `${r.stream_index}(${r.codec_name ?? 'unknown'})`).join(', ') || 'none'}]`);

    const imageSubtitles = subtitleRows.filter((r) => BURN_ONLY_SUBTITLE_CODECS.has(r.codec_name ?? ''));
    if (imageSubtitles.length > 0) {
        console.log(`[hls] session ${id}: skipping burn-only subtitle streams (image-based or styled): [${imageSubtitles.map((r) => `${r.stream_index}(${r.codec_name})`).join(', ')}]`);
    }

    const textSubtitles = subtitleRows.filter((r) => !BURN_ONLY_SUBTITLE_CODECS.has(r.codec_name ?? ''));

    for (const { stream_index } of textSubtitles) {
        const vttPath = path.join(dir, `subs_${stream_index}.vtt`);
        const subProc = spawn('ffmpeg', [
            '-y', '-i', media.path,
            '-map', `0:${stream_index}`,
            '-c:s', 'webvtt',
            vttPath,
        ], { stdio: ['ignore', 'ignore', 'pipe'] });
        let stderrBuf = '';
        subProc.stderr?.setEncoding('utf8');
        subProc.stderr?.on('data', (d: string) => { stderrBuf += d; });
        subProc.on('close', (code) => {
            if (code !== 0) console.warn(`[hls] subtitle extraction for stream ${stream_index} failed (${code}):\n${stderrBuf.slice(-500)}`);
            else console.log(`[hls] subtitle extraction for stream ${stream_index} complete: ${vttPath}`);
        });
    }

    const subtitleStreamIndices = textSubtitles.map((r) => r.stream_index);
    const session: HlsSession = { id, dir, process: proc, lastAccessed: Date.now(), subtitleStreamIndices, ffmpegExited: false };
    sessions.set(id, session);
    return session;
}

export function getSession(id: string): HlsSession | null {
    return sessions.get(id) ?? null;
}

export function touchSession(id: string): void {
    const s = sessions.get(id);
    if (s) s.lastAccessed = Date.now();
}

export function stopSession(id: string): void {
    const s = sessions.get(id);
    if (!s) return;
    try { s.process.kill('SIGKILL'); } catch { /* already dead */ }
    try { rmSync(s.dir, { recursive: true, force: true }); } catch { /* ignore */ }
    sessions.delete(id);
    console.log(`[hls] stopped session ${id}`);
}

export function shutdownAllSessions(): void {
    clearInterval(idleTimer);
    for (const id of sessions.keys()) stopSession(id);
}

// Kill sessions idle for more than 5 minutes.
const IDLE_MS = 5 * 60_000;
const idleTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, s] of sessions) {
        if (now - s.lastAccessed > IDLE_MS) {
            console.log(`[hls] idle timeout for session ${id}`);
            stopSession(id);
        }
    }
}, 60_000);
idleTimer.unref();
