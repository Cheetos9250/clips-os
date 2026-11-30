-- Clips OS schema: copied 1:1 from Life OS migration 0010_clips.sql so rows copy across unchanged. Do not rename columns.
CREATE TABLE clips (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  url TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('youtube','tiktok','instagram','facebook','other')),
  title TEXT,
  author TEXT,
  thumbnail_url TEXT,
  caption TEXT,
  note TEXT,
  summary TEXT,
  key_points TEXT,
  tags TEXT,
  topic TEXT,
  ai_status TEXT NOT NULL DEFAULT 'pending' CHECK (ai_status IN ('pending','ok','failed')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX clips_url ON clips(user_email, url) WHERE deleted_at IS NULL;
CREATE INDEX clips_recent ON clips(user_email, deleted_at, created_at);

-- Who changed what (same shape as Life OS activity_log). No clip text in detail.
CREATE TABLE activity_log (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  at TEXT NOT NULL,
  actor TEXT NOT NULL CHECK (actor IN ('user','ai','system')),
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  capture_id TEXT,
  detail_json TEXT
);
CREATE INDEX activity_log_at ON activity_log(user_email, at);
