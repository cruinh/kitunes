import { describe, it, expect } from 'vitest';
import { createTestDb } from './helpers/db.js';

describe('test infrastructure', () => {
  it('arithmetic works', () => {
    expect(1 + 1).toBe(2);
  });

  it('createTestDb returns a working in-memory database', () => {
    const db = createTestDb();
    const row = db.prepare('SELECT COUNT(*) AS count FROM media_files').get() as { count: number };
    expect(row.count).toBe(0);
    db.close();
  });
});
