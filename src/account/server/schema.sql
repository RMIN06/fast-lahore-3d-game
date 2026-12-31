-- The database of the players (docs/ACCOUNTS.md).
CREATE TABLE IF NOT EXISTS players (
  roll TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  data TEXT,
  saved_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS logins (
  hash TEXT PRIMARY KEY,
  roll TEXT NOT NULL,
  until INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS logins_roll ON logins (roll);
-- Guests: a Google account of somewhere else, made unreadable, and the ID the game gave it.
-- Their progress stands in players under this ID.
CREATE TABLE IF NOT EXISTS guests (
  who TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  banned_at INTEGER
);
-- One of each student at most (by: his roll number, made unreadable).
CREATE TABLE IF NOT EXISTS reports (
  guest TEXT NOT NULL,
  by TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (guest, by)
);
