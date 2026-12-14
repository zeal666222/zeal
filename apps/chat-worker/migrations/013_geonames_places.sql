-- Offline worldwide birthplace gazetteer (GeoNames "cities" export, CC BY 4.0).
-- Schema only: rows are loaded separately with release/d1-013-geonames (import parts are
-- generated locally and never committed). The Worker falls back to the bundled gazetteer
-- until geo_dataset reports a complete import, so this migration is safe to apply first.

CREATE TABLE IF NOT EXISTS geo_place (
  id INTEGER PRIMARY KEY,            -- GeoNames geonameid
  name TEXT NOT NULL,
  admin1_code TEXT NOT NULL DEFAULT '',
  admin1_name TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL,
  country_name TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  timezone TEXT NOT NULL,            -- IANA zone from GeoNames, used for birth-time conversion
  population INTEGER NOT NULL DEFAULT 0
);

-- Normalized lookup keys (name, ASCII name, and a capped set of alternate names).
CREATE TABLE IF NOT EXISTS geo_place_name (
  key TEXT NOT NULL,
  place_id INTEGER NOT NULL,
  PRIMARY KEY (key, place_id)
) WITHOUT ROWID;

-- One row per completed import; the Worker only reads geo_place when status = 'complete'.
CREATE TABLE IF NOT EXISTS geo_dataset (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  license TEXT NOT NULL,
  attribution TEXT NOT NULL,
  place_rows INTEGER NOT NULL,
  name_rows INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('loading', 'complete')),
  imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);
