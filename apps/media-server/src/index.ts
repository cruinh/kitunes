import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { db } from './db/index.js';
import { library } from './routes/library.js';
import { groups } from './routes/groups.js';
import { playlists } from './routes/playlists.js';
import { stream } from './routes/stream.js';
import { artwork } from './routes/artwork.js';
import { fs } from './routes/fs.js';
import { people } from './routes/people.js';
import { transcodeLibrary, transcodeJobsRouter, transcodedRouter, initTranscode } from './routes/transcode.js';
import { musicRouter } from './routes/music.js';
import { videoRouter } from './routes/video.js';
import { admin } from './routes/admin.js';
import { hlsRouter } from './routes/hls.js';
import { tmdbRouter } from './routes/tmdb.js';
import { chaptersRouter } from './routes/chapters.js';
import { shutdownAllSessions } from './lib/hlsSession.js';

try {
    initTranscode();
} catch (err) {
    console.error('Failed to initialise transcode queue:', err);
}

const app = new Hono();

app.use('*', logger());
app.use('*', cors({ origin: config.corsOrigin }));

app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path}`, err);
    return c.json({ error: 'Internal server error' }, 500);
});

// Read once at startup; returns { version, commit } from the monorepo root.
const _dir = dirname(fileURLToPath(import.meta.url));
let buildInfo: { version: string; commit: string } = { version: 'dev', commit: 'dev' };
try {
    buildInfo = JSON.parse(readFileSync(join(_dir, '../../../buildInfo.json'), 'utf8'));
} catch {}

app.get('/health', (c) => c.json({ ok: true, ts: Date.now() }));

app.get('/build-info', (c) => c.json(buildInfo));

app.route('/library/video', videoRouter);
app.route('/library/music', musicRouter);
app.route('/library', library);
app.route('/library', transcodeLibrary);   // /library/:id/streams, /library/:id/transcode-jobs, /library/:id/transcode
app.route('/library-groups', groups);
app.route('/playlists', playlists);
app.route('/stream', stream);
app.route('/artwork', artwork);
app.route('/fs', fs);
app.route('/people', people);
app.route('/transcode-jobs', transcodeJobsRouter);
app.route('/transcoded', transcodedRouter);
app.route('/admin', admin);
app.route('/hls', hlsRouter);
app.route('/tmdb', tmdbRouter);
app.route('/chapters', chaptersRouter);

const serverOptions = config.https
    ? {
          fetch: app.fetch,
          port: config.port,
          hostname: '0.0.0.0',
          createServer: (await import('node:https')).createServer,
          serverOptions: {
              key: readFileSync(config.keyPath!),
              cert: readFileSync(config.certPath!),
          },
      }
    : {
          fetch: app.fetch,
          port: config.port,
          hostname: '0.0.0.0',
      };

const server = serve(serverOptions, (info) => {
    const protocol = config.https ? 'https' : 'http';
    console.log(`Server running on ${protocol}://localhost:${info.port}/`);
});

let shuttingDown = false;

const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    shutdownAllSessions();
    clearInterval(walCheckpoint);
    server.close(() => {
        db.pragma('wal_checkpoint(TRUNCATE)');
        db.close();
        process.exit(0);
    });
};

// Periodically flush the WAL to the main DB file.
const walCheckpoint = setInterval(() => {
    try {
        db.pragma('wal_checkpoint(PASSIVE)');
    } catch (err) {
        console.error('WAL checkpoint failed:', err);
    }
}, 60 * 60 * 1000 // 1 hour
);

// Use `once` so re-registrations during --watch hot reloads don't stack up.
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
