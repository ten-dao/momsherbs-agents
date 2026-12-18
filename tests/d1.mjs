// A small stand-in for Cloudflare D1 over node:sqlite, so the Worker can be tested without Cloudflare.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

export function makeD1(migrationsDir) {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(migrationsDir).sort()) db.exec(fs.readFileSync(`${migrationsDir}/${f}`, 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return { prepare: (sql) => stmt(sql), raw: db };
}
