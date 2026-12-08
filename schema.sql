-- Anatole Studio · salle de projection : description des tables (documentation).
-- Inutile de l'exécuter : l'API crée les tables toute seule au premier appel.

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,                       -- identifiant aléatoire
  title TEXT NOT NULL,                       -- titre affiché
  project TEXT,                              -- sur-titre (projet, client, type de film)
  description TEXT,                          -- affichée quand le lien n'a pas de message
  file_key TEXT NOT NULL,                    -- emplacement du fichier dans R2
  file_name TEXT,                            -- nom du fichier d'origine
  file_size INTEGER NOT NULL DEFAULT 0,      -- en octets
  content_type TEXT,                         -- ex. video/mp4
  duration REAL, width INTEGER, height INTEGER,
  poster_key TEXT,                           -- vignette dans R2
  status TEXT NOT NULL DEFAULT 'uploading',  -- uploading | ready
  upload_id TEXT,                            -- envoi en plusieurs morceaux en cours
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,                -- code du lien : /v/<token>
  video_id TEXT NOT NULL,
  client TEXT NOT NULL,                      -- ex. Maison Martin
  recipient TEXT,                            -- ex. Claire Dupont
  message TEXT,                              -- mot personnel affiché sous la vidéo
  expires_at INTEGER,                        -- date limite (ms), vide = jamais
  allow_download INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  first_open_at INTEGER, last_open_at INTEGER,
  open_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS views (           -- une ligne par ouverture de page
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL,
  started_at INTEGER NOT NULL, last_at INTEGER NOT NULL,
  watched REAL NOT NULL DEFAULT 0,           -- secondes réellement lues
  coverage REAL NOT NULL DEFAULT 0,          -- part de la vidéo vue (0 à 1)
  completed INTEGER NOT NULL DEFAULT 0,      -- arrivé à la fin
  device TEXT, country TEXT
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
-- clés : contact_email, website, signature

CREATE INDEX IF NOT EXISTS idx_links_video ON links(video_id);
CREATE INDEX IF NOT EXISTS idx_views_link ON views(link_id);
CREATE INDEX IF NOT EXISTS idx_views_last ON views(last_at);
