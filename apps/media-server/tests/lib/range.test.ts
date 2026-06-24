import { describe, it, expect, vi } from 'vitest';

const FILE_SIZE = 1000;

vi.mock('node:fs', () => ({
  statSync: vi.fn(() => ({ size: FILE_SIZE })),
  createReadStream: vi.fn(() => null),
}));

const { serveFile } = await import('../../src/lib/range.js');

function makeCtx(range?: string) {
  return {
    req: { header: (name: string) => (name === 'Range' ? range : undefined) },
  } as Parameters<typeof serveFile>[0];
}

describe('serveFile — no Range header', () => {
  it('returns 200 with full content length', () => {
    const res = serveFile(makeCtx(), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Length')).toBe(String(FILE_SIZE));
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
  });
});

describe('serveFile — valid Range header', () => {
  it('returns 206 with correct Content-Range for a bounded range', () => {
    const res = serveFile(makeCtx('bytes=0-99'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe(`bytes 0-99/${FILE_SIZE}`);
    expect(res.headers.get('Content-Length')).toBe('100');
  });

  it('returns 206 through to the end of file for an open-ended range', () => {
    const res = serveFile(makeCtx('bytes=500-'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe(`bytes 500-999/${FILE_SIZE}`);
    expect(res.headers.get('Content-Length')).toBe('500');
  });

  it('returns 206 for a range covering the full file', () => {
    const res = serveFile(makeCtx('bytes=0-999'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Length')).toBe(String(FILE_SIZE));
  });

  it('sets the correct Content-Type on the response', () => {
    const res = serveFile(makeCtx('bytes=0-9'), '/fake/file.mp4', 'video/mp4');
    expect(res.headers.get('Content-Type')).toBe('video/mp4');
  });
});

describe('serveFile — invalid Range header', () => {
  it('returns 416 for a start beyond the file size', () => {
    const res = serveFile(makeCtx('bytes=1000-1099'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(416);
  });

  it('returns 416 for a range where start > end', () => {
    const res = serveFile(makeCtx('bytes=500-100'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(416);
  });

  it('returns 416 for a malformed Range header', () => {
    const res = serveFile(makeCtx('invalid'), '/fake/file.mp3', 'audio/mpeg');
    expect(res.status).toBe(416);
  });
});
