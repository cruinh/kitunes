import { describe, it, expect } from 'vitest';
import { buildUpdateSQL } from '../src/db/helpers.js';

describe('buildUpdateSQL', () => {
  it('returns null when no allowed fields are present in the body', () => {
    expect(buildUpdateSQL(['name', 'title'], { other: 'value' })).toBeNull();
  });

  it('returns null for an empty body', () => {
    expect(buildUpdateSQL(['name'], {})).toBeNull();
  });

  it('returns null when allowed list is empty', () => {
    expect(buildUpdateSQL([], { name: 'foo' })).toBeNull();
  });

  it('builds a single-field clause', () => {
    const result = buildUpdateSQL(['name'], { name: 'foo' });
    expect(result).not.toBeNull();
    expect(result!.setClauses).toBe('name = ?');
    expect(result!.values).toEqual(['foo']);
  });

  it('builds a multi-field clause in allowlist order', () => {
    const result = buildUpdateSQL(['title', 'year', 'genre'], { genre: 'Jazz', title: 'My Track' });
    expect(result!.setClauses).toBe('title = ?, genre = ?');
    expect(result!.values).toEqual(['My Track', 'Jazz']);
  });

  it('passes null values through', () => {
    const result = buildUpdateSQL(['parent_id'], { parent_id: null });
    expect(result!.setClauses).toBe('parent_id = ?');
    expect(result!.values).toEqual([null]);
  });

  it('passes numeric values through', () => {
    const result = buildUpdateSQL(['year'], { year: 2024 });
    expect(result!.values).toEqual([2024]);
  });

  it('ignores fields not in the allowlist', () => {
    const result = buildUpdateSQL(['title'], { title: 'Safe', injected: 'DROP TABLE' });
    expect(result!.setClauses).toBe('title = ?');
    expect(result!.values).toEqual(['Safe']);
  });

  it('ignores fields where the value is undefined', () => {
    const result = buildUpdateSQL(['title', 'year'], { title: 'Hello', year: undefined });
    expect(result!.setClauses).toBe('title = ?');
    expect(result!.values).toEqual(['Hello']);
  });
});
