import { describe, it, expect } from 'vitest';
import { getMimeType } from '../src/lib/mime.js';

describe('getMimeType', () => {
  it('returns correct MIME for audio extensions', () => {
    expect(getMimeType('/music/track.mp3')).toBe('audio/mpeg');
    expect(getMimeType('/music/track.flac')).toBe('audio/flac');
    expect(getMimeType('/music/track.aac')).toBe('audio/aac');
    expect(getMimeType('/music/track.ogg')).toBe('audio/ogg');
    expect(getMimeType('/music/track.wav')).toBe('audio/wav');
    expect(getMimeType('/music/track.m4a')).toBe('audio/mp4');
    expect(getMimeType('/music/track.opus')).toBe('audio/opus');
  });

  it('returns correct MIME for video extensions', () => {
    expect(getMimeType('/video/film.mp4')).toBe('video/mp4');
    expect(getMimeType('/video/film.mkv')).toBe('video/x-matroska');
    expect(getMimeType('/video/film.mov')).toBe('video/quicktime');
    expect(getMimeType('/video/film.avi')).toBe('video/x-msvideo');
    expect(getMimeType('/video/film.webm')).toBe('video/webm');
    expect(getMimeType('/video/film.m4v')).toBe('video/mp4');
    expect(getMimeType('/video/film.ogv')).toBe('video/ogg');
  });

  it('is case-insensitive', () => {
    expect(getMimeType('/music/track.MP3')).toBe('audio/mpeg');
    expect(getMimeType('/video/film.MKV')).toBe('video/x-matroska');
  });

  it('returns null for unknown extensions', () => {
    expect(getMimeType('/docs/readme.txt')).toBeNull();
    expect(getMimeType('/image/photo.jpg')).toBeNull();
    expect(getMimeType('/file.unknown')).toBeNull();
  });

  it('returns null for a path with no extension', () => {
    expect(getMimeType('/music/trackname')).toBeNull();
  });

  it('handles a bare filename with no directory', () => {
    expect(getMimeType('track.flac')).toBe('audio/flac');
  });
});
