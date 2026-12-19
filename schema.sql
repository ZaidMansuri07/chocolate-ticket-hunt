-- Daily totals for the anonymous play counts (functions/api/count.js).
-- One row per day and event name. Nothing about any player is stored.
CREATE TABLE IF NOT EXISTS counts (
  day TEXT NOT NULL,            -- UTC date, YYYY-MM-DD
  event TEXT NOT NULL,          -- e.g. open_3d, play, ad_done, time_15
  n INTEGER NOT NULL DEFAULT 0, -- how many times it happened that day
  PRIMARY KEY (day, event)
) WITHOUT ROWID;

-- "Move save" transfer codes (functions/api/save.js and js/cloudsave.js).
-- A row waits at most 24 hours and is deleted as soon as its code is used.
-- Only a hash of the code is kept, never the code itself. Nothing about the player is stored.
CREATE TABLE IF NOT EXISTS save_transfers (
  code_hash TEXT PRIMARY KEY,   -- hex SHA-256 of the code (10 characters, no dash)
  save TEXT NOT NULL,           -- the save JSON, at most 64 KB
  created INTEGER NOT NULL      -- when the code was made, Unix time in milliseconds
);
CREATE INDEX IF NOT EXISTS save_transfers_created ON save_transfers (created);

-- Automatic cloud backup (functions/api/cloud.js and js/cloudsave.js).
-- One row per secret player key. The key stays on the player's devices; only its hash is kept.
-- Rows not backed up for 180 days are deleted. Nothing about the player is stored.
-- "best" is the backup with the most progress so far: a reset (New game) never replaces it.
CREATE TABLE IF NOT EXISTS cloud_saves (
  key_hash TEXT PRIMARY KEY,    -- hex SHA-256 of the player key (28 characters, no dashes)
  save TEXT NOT NULL,           -- the newest save JSON, at most 64 KB
  rev INTEGER NOT NULL,         -- goes up by 1 with each backup
  updated INTEGER NOT NULL,     -- time of the last backup, Unix time in milliseconds
  best TEXT NOT NULL,           -- the save JSON with the most progress so far, at most 64 KB
  best_played REAL NOT NULL,    -- its time played in ms (more progress = longer played)
  best_earned REAL NOT NULL,    -- its total earned (breaks a tie)
  best_updated INTEGER NOT NULL -- when it was backed up, Unix time in milliseconds
);
CREATE INDEX IF NOT EXISTS cloud_saves_updated ON cloud_saves (updated);
