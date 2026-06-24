import { createReadStream, statSync } from 'node:fs';
import type { Context } from 'hono';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const serveFile = (c: Context<any, any, any>, filePath: string, contentType: string): Response => {
    const { size } = statSync(filePath);
    const rangeHeader = c.req.header('Range');

    if (!rangeHeader) {
        const stream = createReadStream(filePath);
        return new Response(stream as unknown as ReadableStream, {
            status: 200,
            headers: {
                'Content-Type': contentType,
                'Content-Length': String(size),
                'Accept-Ranges': 'bytes',
            },
        });
    }

    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (!match) {
        return new Response('Invalid Range header', { status: 416 });
    }

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : size - 1;

    if (start > end || end >= size) {
        return new Response('Range Not Satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${size}` },
        });
    }

    const stream = createReadStream(filePath, { start, end });
    return new Response(stream as unknown as ReadableStream, {
        status: 206,
        headers: {
            'Content-Type': contentType,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes',
        },
    });
};
