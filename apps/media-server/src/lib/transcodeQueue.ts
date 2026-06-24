import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { db } from '../db/index.js';
import { config } from '../config.js';

export type Quality = 'high' | 'medium' | 'low';

export type JobRow = {
    id: number;
    media_file_id: number;
    audio_stream_index: number;
    subtitle_stream_index: number | null;
    subtitle_type_index: number | null;
    quality: Quality;
    max_resolution: number | null;
    status: 'pending' | 'running' | 'done' | 'error';
    progress: number;
    output_path: string | null;
    error_message: string | null;
    created_at: string;
    position: number;
};

const QUALITY_CRF: Record<Quality, number> = { high: 18, medium: 23, low: 28 };

const runningProcs = new Map<number, ChildProcess>();

function buildFFmpegArgs(
    mediaPath: string,
    job: Pick<JobRow, 'audio_stream_index' | 'subtitle_type_index' | 'quality' | 'max_resolution'>,
    outputPath: string,
): string[] {
    const args: string[] = [
        '-y',
        '-i', mediaPath,
        '-map', '0:v:0',
        '-map', `0:${job.audio_stream_index}`,
    ];

    const vfParts: string[] = [];

    if (job.max_resolution != null) {
        vfParts.push(`scale=-2:min(${job.max_resolution}\\,ih)`);
    }

    if (job.subtitle_type_index != null) {
        const escapedPath = mediaPath.replace(/\\/g, '/').replace(/'/g, "'\\''");
        vfParts.push(`subtitles='${escapedPath}':si=${job.subtitle_type_index}`);
    }

    if (vfParts.length > 0) {
        args.push('-vf', vfParts.join(','));
    }

    args.push(
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', String(QUALITY_CRF[job.quality ?? 'medium']),
        '-profile:v', 'high',
        '-level', '4.1',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outputPath,
    );

    return args;
}

function startFFmpeg(job: JobRow, media: { path: string; duration: number }): void {
    const outputPath = path.join(config.transcodeDir, `${job.id}.mp4`);
    db.prepare(`UPDATE transcode_jobs SET output_path = ? WHERE id = ?`).run(outputPath, job.id);

    const args = buildFFmpegArgs(media.path, job, outputPath);
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    runningProcs.set(job.id, proc);

    let lastPct = -1;
    let stderrBuf = '';

    proc.stderr?.setEncoding('utf8');
    proc.stderr?.on('data', (chunk: string) => {
        stderrBuf += chunk;
        const match = /time=(\d+):(\d+):(\d+\.\d+)/.exec(chunk);
        if (match && media.duration > 0) {
            const secs = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
            const progress = Math.min(secs / media.duration, 1);
            const pct = Math.round(progress * 200);
            if (pct !== lastPct) {
                lastPct = pct;
                db.prepare(`UPDATE transcode_jobs SET progress = ? WHERE id = ?`).run(progress, job.id);
            }
        }
    });

    proc.on('close', (code) => {
        runningProcs.delete(job.id);
        if (code === 0) {
            db.prepare(`UPDATE transcode_jobs SET status = 'done', progress = 1 WHERE id = ?`).run(job.id);
        } else {
            try { unlinkSync(outputPath); } catch { /* already gone */ }
            const tail = stderrBuf.slice(-500);
            db.prepare(`UPDATE transcode_jobs SET status = 'error', error_message = ? WHERE id = ?`)
                .run(`FFmpeg exited ${code}: ${tail}`, job.id);
        }
        runNext();
    });
}

export function runNext(): void {
    const running = db.prepare(`SELECT id FROM transcode_jobs WHERE status = 'running' LIMIT 1`).get();
    if (running) return;

    db.prepare(`
        UPDATE transcode_jobs SET status = 'running'
        WHERE id = (SELECT id FROM transcode_jobs WHERE status = 'pending' ORDER BY position ASC LIMIT 1)
    `).run();

    const job = db.prepare(`SELECT * FROM transcode_jobs WHERE status = 'running' LIMIT 1`).get() as JobRow | undefined;
    if (!job) return;

    const media = db.prepare(`SELECT path, duration FROM media_files WHERE id = ?`).get(job.media_file_id) as { path: string; duration: number } | undefined;
    if (!media) {
        db.prepare(`UPDATE transcode_jobs SET status = 'error', error_message = 'Media file not found' WHERE id = ?`).run(job.id);
        runNext();
        return;
    }

    mkdirSync(config.transcodeDir, { recursive: true });
    startFFmpeg(job, media);
}

/** Kills the ffmpeg process for a job if it is currently running. Returns true if a process was killed. */
export function killJob(jobId: number): boolean {
    const proc = runningProcs.get(jobId);
    if (!proc) return false;
    proc.kill('SIGKILL');
    runningProcs.delete(jobId);
    return true;
}

export function initTranscode(): void {
    const wasRunning = db.prepare(
        `SELECT output_path FROM transcode_jobs WHERE status = 'running'`
    ).all() as { output_path: string | null }[];

    for (const job of wasRunning) {
        if (job.output_path) {
            try { unlinkSync(job.output_path); } catch { /* already gone */ }
        }
    }

    db.prepare(
        `UPDATE transcode_jobs SET status = 'pending', output_path = NULL, progress = 0
         WHERE status = 'running'`
    ).run();

    runNext();
}
