import { Hono } from 'hono';
import type { Context } from 'hono';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { startSession, getSession, touchSession, stopSession } from '../lib/hlsSession.js';
import { serveFile } from '../lib/range.js';

export const hlsRouter = new Hono();

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ─── POST /hls/start ─────────────────────────────────────────────────────────

hlsRouter.post('/start', async (c: Context) => {
    let body: { media_file_id: number; max_resolution?: number | null; audio_stream_index?: number | null; burn_subtitle_index?: number | null; start_time?: number | null };
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid JSON' }, 400); }

    const session = startSession(body.media_file_id, {
        maxResolution: body.max_resolution ?? null,
        audioStreamIndex: body.audio_stream_index ?? null,
        burnSubtitleIndex: body.burn_subtitle_index ?? null,
        startTime: body.start_time ?? null,
    });
    if (!session) return c.json({ error: 'Media file not found' }, 404);

    return c.json({
        session_id: session.id,
        has_subtitles: session.subtitleStreamIndices.length > 0,
        subtitle_stream_indices: session.subtitleStreamIndices,
    }, 201);
});

// ─── GET /hls/:sessionId/index.m3u8 ──────────────────────────────────────────

hlsRouter.get('/:sessionId/index.m3u8', async (c: Context) => {
    const id = c.req.param('sessionId');
    const session = getSession(id);
    if (!session) return c.json({ error: 'Session not found' }, 404);

    touchSession(id);

    const manifestPath = path.join(session.dir, 'index.m3u8');

    // Wait up to 30s for the first segment to appear in the manifest.
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        if (existsSync(manifestPath)) {
            const content = readFileSync(manifestPath, 'utf8');
            if (content.includes('.ts')) {
                return new Response(content, {
                    headers: {
                        'Content-Type': 'application/vnd.apple.mpegurl',
                        'Cache-Control': 'no-cache, no-store',
                    },
                });
            }
        }
        // Re-fetch session in case it was mutated by the close handler.
        const current = getSession(id);
        if (current?.ffmpegExited) {
            return c.json({ error: 'FFmpeg exited before producing any segments' }, 500);
        }
        await sleep(200);
    }

    return c.json({ error: 'Timed out waiting for stream to start' }, 504);
});

// ─── GET /hls/:sessionId/subs/:streamIndex ────────────────────────────────────

hlsRouter.get('/:sessionId/subs/:streamIndex', async (c: Context) => {
    const id = c.req.param('sessionId');
    const streamIndex = parseInt(c.req.param('streamIndex'), 10);
    const session = getSession(id);
    if (!session) {
        console.warn(`[hls] subs 404: session ${id} not found (expired or never started)`);
        return c.json({ error: 'Session not found' }, 404);
    }
    if (!session.subtitleStreamIndices.includes(streamIndex)) {
        console.warn(`[hls] subs 404: session ${id} requested stream index ${streamIndex} but available subtitle indices are [${session.subtitleStreamIndices.join(', ')}]`);
        return c.json({ error: 'No subtitle track for this stream index' }, 404);
    }

    touchSession(id);

    const vttPath = path.join(session.dir, `subs_${streamIndex}.vtt`);

    // Poll briefly — extraction runs concurrently with the main transcode.
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
        if (existsSync(vttPath)) {
            return new Response(readFileSync(vttPath, 'utf8'), {
                headers: {
                    'Content-Type': 'text/vtt',
                    'Cache-Control': 'no-cache, no-store',
                },
            });
        }
        await sleep(200);
    }

    console.warn(`[hls] subs 404: VTT file never appeared at ${vttPath} after 15s — FFmpeg subtitle extraction likely failed (check earlier logs for stream ${streamIndex})`);
    return c.json({ error: 'Subtitles not available' }, 404);
});

// ─── GET /hls/:sessionId/progress ────────────────────────────────────────────

hlsRouter.get('/:sessionId/progress', (c: Context) => {
    const id = c.req.param('sessionId');
    const session = getSession(id);
    if (!session) return c.json({ error: 'Session not found' }, 404);

    const manifestPath = path.join(session.dir, 'index.m3u8');

    if (!existsSync(manifestPath)) {
        return c.json({ transcoded_seconds: 0, finished: false });
    }

    const content = readFileSync(manifestPath, 'utf8');
    let transcoded = 0;
    for (const line of content.split('\n')) {
        if (line.startsWith('#EXTINF:')) {
            transcoded += parseFloat(line.slice(8).split(',')[0]);
        }
    }
    const finished = content.includes('#EXT-X-ENDLIST');

    return c.json({ transcoded_seconds: Math.round(transcoded * 10) / 10, finished });
});

// ─── GET /hls/:sessionId/:segment ────────────────────────────────────────────

hlsRouter.get('/:sessionId/:segment', async (c: Context) => {
    const id = c.req.param('sessionId');
    const segment = c.req.param('segment');
    if (segment.includes('..') || segment.includes('/') || segment.includes('\\'))
      return c.json({ error: 'Invalid segment name' }, 400);
    const session = getSession(id);
    if (!session) return c.json({ error: 'Session not found' }, 404);

    touchSession(id);

    const segPath = path.join(session.dir, segment);

    // Wait up to 30s for this segment to be written.
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
        if (existsSync(segPath)) return serveFile(c, segPath, 'video/mp2t');
        await sleep(100);
    }

    return c.json({ error: 'Segment not available' }, 404);
});

// ─── DELETE /hls/:sessionId ───────────────────────────────────────────────────

hlsRouter.delete('/:sessionId', (c: Context) => {
    stopSession(c.req.param('sessionId'));
    return new Response(null, { status: 204 });
});
