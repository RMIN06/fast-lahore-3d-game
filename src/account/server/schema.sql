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
