type SqliteValue = string | number | null | Buffer;

/**
 * Builds a `SET col = ?` clause from an allowlist of field names and a request body.
 * Returns null if no allowed fields are present in the body (caller should 400).
 */
export function buildUpdateSQL(
  allowed: readonly string[],
  body: Record<string, unknown>
): { setClauses: string; values: SqliteValue[] } | null {
  const fields: string[] = [];
  const values: SqliteValue[] = [];
  for (const key of allowed) {
    if (body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(body[key] as SqliteValue);
    }
  }
  if (fields.length === 0) return null;
  return { setClauses: fields.join(', '), values };
}
