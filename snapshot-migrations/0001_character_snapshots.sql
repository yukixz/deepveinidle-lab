CREATE TABLE character_snapshots (
  id INTEGER NOT NULL,
  name TEXT NOT NULL,
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  snapshot BLOB NOT NULL,
  PRIMARY KEY (id, name)
) WITHOUT ROWID;
