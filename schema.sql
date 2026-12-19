-- Daily totals for the anonymous play counts (functions/api/count.js).
-- One row per day and event name. Nothing about any player is stored.
CREATE TABLE IF NOT EXISTS counts (
  day TEXT NOT NULL,            -- UTC date, YYYY-MM-DD
  event TEXT NOT NULL,          -- e.g. open_3d, play, ad_done, time_15
  n INTEGER NOT NULL DEFAULT 0, -- how many times it happened that day
  PRIMARY KEY (day, event)
) WITHOUT ROWID;
