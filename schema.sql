CREATE TABLE IF NOT EXISTS tournaments (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  game TEXT NOT NULL,
  mode TEXT NOT NULL,
  map_name TEXT NOT NULL,
  poster_url TEXT NOT NULL,
  max_teams INTEGER NOT NULL CHECK (max_teams >= 1),
  players_per_team INTEGER NOT NULL DEFAULT 2,
  entry_fee_amount INTEGER NOT NULL DEFAULT 10,
  entry_fee_label TEXT NOT NULL DEFAULT '₹10 per team',
  prize_pool_label TEXT NOT NULL DEFAULT '₹150',
  schedule_label TEXT NOT NULL DEFAULT 'Sun, 27 Dec 2026 | 11:00 AM – 3:00 PM IST',
  checkin_label TEXT NOT NULL DEFAULT 'Check-in: 10:45 AM IST',
  stream_label TEXT NOT NULL DEFAULT 'Live Stream from Semi-Finals',
  live_url TEXT NOT NULL DEFAULT '',
  winner_name TEXT NOT NULL DEFAULT '',
  runner_up_name TEXT NOT NULL DEFAULT '',
  rules_summary TEXT NOT NULL,
  waitlist_enabled INTEGER NOT NULL DEFAULT 1 CHECK (waitlist_enabled IN (0, 1)),
  max_waitlist INTEGER NOT NULL DEFAULT 12 CHECK (max_waitlist >= 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed', 'completed', 'hidden')),
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_slug TEXT NOT NULL,
  reg_code TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL COLLATE NOCASE,
  team_tag TEXT COLLATE NOCASE,
  igl_name TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  igl_ign TEXT,
  igl_uid TEXT,
  player2_ign TEXT,
  player2_uid TEXT,
  sub_ign TEXT,
  sub_uid TEXT,
  payment_utr TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'waitlist', 'rejected', 'cancelled', 'disqualified')),
  admin_note TEXT,
  terms_accepted INTEGER NOT NULL DEFAULT 1 CHECK (terms_accepted = 1),
  registered_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT,
  FOREIGN KEY (tournament_slug) REFERENCES tournaments(slug)
);

-- Partial unique indexes allow rejected/cancelled teams to re-register cleanly
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_team_name
  ON registrations(tournament_slug, team_name)
  WHERE status IN ('pending', 'confirmed', 'waitlist');

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_whatsapp
  ON registrations(tournament_slug, whatsapp_number)
  WHERE status IN ('pending', 'confirmed', 'waitlist');

CREATE INDEX IF NOT EXISTS idx_reg_tournament_status_id
  ON registrations(tournament_slug, status, id ASC);

CREATE TABLE IF NOT EXISTS payment_proofs (
  registration_id INTEGER PRIMARY KEY,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS media_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'video'
    CHECK (media_type IN ('video', 'highlight', 'image', 'stream')),
  url TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL DEFAULT '',
  tournament_slug TEXT,
  description TEXT NOT NULL DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tournament_screenshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_slug TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tournament_slug) REFERENCES tournaments(slug) ON DELETE CASCADE
);

-- Seed BGMI Winter Clash 2026
INSERT OR IGNORE INTO tournaments (
  slug, name, game, mode, map_name, poster_url,
  max_teams, players_per_team, entry_fee_amount, entry_fee_label,
  prize_pool_label, schedule_label, checkin_label, stream_label,
  rules_summary, waitlist_enabled, max_waitlist, status, sort_order
) VALUES (
  'bgmi-winter-clash-2026',
  'BGMI WINTER CLASH 2026',
  'BGMI',
  '2v2 Duo TDM (TPP)',
  'Warehouse',
  '/images/winter-clash-2026.png',
  24,
  2,
  10,
  '₹10 per team',
  '₹150',
  'Sun, 27 Dec 2026 | 11:00 AM – 3:00 PM IST',
  'Check-in: 10:45 AM IST',
  'Live Stream from Semi-Finals',
  'Single Elimination (Bo1) • M416 Only • Slide OFF • No grenades, pistols, shotguns, SMGs, or crate guns • First to 20 kills • 5-min walkover rule • Screen recording required from Quarter-Finals onwards • Full ₹10 refund if cancelled by KDY.',
  1,
  12,
  'open',
  1
);
