-- Keep watched timestamps separate so the clips table remains compatible with Life OS.
CREATE TABLE clip_watch_state (
  clip_id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  watched_at TEXT NOT NULL
);
CREATE INDEX clip_watch_state_week ON clip_watch_state(user_email, watched_at);
