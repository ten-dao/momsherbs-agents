-- Agent state. Every row belongs to one visitor's sandbox (visitor_id); the daily run uses 'scheduled'.
CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  question_day TEXT,
  questions_today INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  as_of TEXT NOT NULL,
  trigger TEXT NOT NULL,            -- visitor or schedule
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  type TEXT NOT NULL,               -- roas_drop, cac_rise, test_failed, data_late, data_missing
  severity TEXT NOT NULL,           -- critical, warning
  channel TEXT,
  as_of TEXT NOT NULL,
  summary TEXT NOT NULL,
  explanation TEXT,
  data TEXT NOT NULL,               -- JSON
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  finding_id TEXT,
  action TEXT NOT NULL,
  params TEXT NOT NULL,             -- JSON
  rule TEXT NOT NULL,               -- auto, approval, never, unknown
  status TEXT NOT NULL,             -- pending, done, rejected, refused
  result TEXT,                      -- JSON
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,             -- JSON
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  visitor_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  visitor_id TEXT NOT NULL,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,              -- watcher, analyst, operator, rules, visitor, schedule
  event TEXT NOT NULL,
  ref TEXT,
  detail TEXT NOT NULL              -- JSON
);
CREATE INDEX IF NOT EXISTS idx_findings_visitor ON findings (visitor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_proposals_visitor ON proposals (visitor_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_visitor ON audit (visitor_id, seq);
