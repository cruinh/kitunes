import { describe, it, expect } from 'vitest';
import { parseLrc } from '../src/lib/lrclib.js';

describe('parseLrc', () => {
  it('parses a basic LRC line', () => {
    const result = parseLrc('[00:12.34] Hello world');
    expect(result).toEqual([{ text: 'Hello world', start_ms: 12340 }]);
  });

  it('parses minutes correctly', () => {
    const result = parseLrc('[01:00.00] One minute');
    expect(result).toEqual([{ text: 'One minute', start_ms: 60000 }]);
  });

  it('parses a two-digit centisecond timestamp (multiplies by 10)', () => {
    const result = parseLrc('[00:01.50] Half second');
    expect(result).toEqual([{ text: 'Half second', start_ms: 1500 }]);
  });

  it('parses a three-digit millisecond timestamp', () => {
    const result = parseLrc('[00:01.500] Half second');
    expect(result).toEqual([{ text: 'Half second', start_ms: 1500 }]);
  });

  it('parses multiple lines', () => {
    const lrc = '[00:01.00] Line one\n[00:02.00] Line two\n[00:03.00] Line three';
    const result = parseLrc(lrc);
    expect(result).toHaveLength(3);
    expect(result[0]!.text).toBe('Line one');
    expect(result[1]!.text).toBe('Line two');
    expect(result[2]!.text).toBe('Line three');
  });

  it('sorts lines by timestamp', () => {
    const lrc = '[00:03.00] Third\n[00:01.00] First\n[00:02.00] Second';
    const result = parseLrc(lrc);
    expect(result.map((l) => l.text)).toEqual(['First', 'Second', 'Third']);
  });

  it('skips lines with no timestamp', () => {
    const lrc = '[ti:Song Title]\n[00:01.00] Actual lyric\n[ar:Artist]';
    const result = parseLrc(lrc);
    expect(result).toHaveLength(1);
    expect(result[0]!.text).toBe('Actual lyric');
  });

  it('skips lines with empty text after the timestamp', () => {
    const lrc = '[00:01.00]\n[00:02.00] Real line\n[00:03.00]   ';
    const result = parseLrc(lrc);
    expect(result).toHaveLength(1);
    expect(result[0]!.text).toBe('Real line');
  });

  it('trims whitespace from text', () => {
    const result = parseLrc('[00:01.00]   Padded text   ');
    expect(result[0]!.text).toBe('Padded text');
  });

  it('returns an empty array for an empty string', () => {
    expect(parseLrc('')).toEqual([]);
  });

  it('returns an empty array when no lines match', () => {
    expect(parseLrc('not a lyric file\njust plain text')).toEqual([]);
  });

  it('handles Windows line endings', () => {
    const lrc = '[00:01.00] First\r\n[00:02.00] Second';
    const result = parseLrc(lrc);
    expect(result).toHaveLength(2);
  });
});
