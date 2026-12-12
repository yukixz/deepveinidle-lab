CREATE TABLE IF NOT EXISTS donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supporter_id TEXT,
  nickname TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 999999999 AND typeof(amount_cents) = 'integer'),
  donated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((supporter_id IS NULL AND nickname IS NULL) OR
         (supporter_id IS NOT NULL AND nickname IS NOT NULL AND length(nickname) BETWEEN 1 AND 48))
);
CREATE INDEX IF NOT EXISTS donations_supporter ON donations(supporter_id, donated_at);
