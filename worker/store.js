// D1 access. Every query is scoped to one visitor's sandbox.
export const now = () => new Date().toISOString();
export const newId = (p) => `${p}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

export async function audit(db, visitor, actor, event, ref, detail = {}) {
  await db.prepare('INSERT INTO audit (visitor_id, at, actor, event, ref, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(visitor, now(), actor, event, ref ?? null, JSON.stringify(detail)).run();
}

export async function ensureVisitor(db, id) {
  await db.prepare('INSERT OR IGNORE INTO visitors (id, created_at, questions_today) VALUES (?, ?, 0)').bind(id, now()).run();
}

// Counts a question against the visitor's daily limit; returns false when the limit is reached.
export async function takeQuestion(db, id, limit) {
  const day = now().slice(0, 10);
  const v = await db.prepare('SELECT question_day, questions_today FROM visitors WHERE id = ?').bind(id).first();
  const used = v && v.question_day === day ? v.questions_today : 0;
  if (used >= limit) return false;
  await db.prepare('UPDATE visitors SET question_day = ?, questions_today = ? WHERE id = ?').bind(day, used + 1, id).run();
  return true;
}

export async function insert(db, table, row) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => (row[c] !== null && typeof row[c] === 'object' ? JSON.stringify(row[c]) : row[c]));
  await db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...vals).run();
}

export async function list(db, sql, ...args) {
  const r = await db.prepare(sql).bind(...args).all();
  return (r.results || []).map((row) => {
    for (const k of ['data', 'params', 'result', 'answer', 'detail']) if (typeof row[k] === 'string') { try { row[k] = JSON.parse(row[k]); } catch { /* keep text */ } }
    return row;
  });
}
