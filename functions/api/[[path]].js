// Anatole Studio · Salle de projection : API
// Cloudflare Pages Functions, base D1 (liaison DB) et stockage R2 (liaison MEDIA).
// Secrets : ADMIN_PASSWORD (mot de passe du back-office) et SESSION_SECRET (longue chaîne aléatoire).

const PART_SIZE = 20 * 1024 * 1024; // taille d'un morceau d'envoi (20 Mo)
const MAX_VIDEO_SIZE = 20 * 1024 * 1024 * 1024; // 20 Go
const MAX_POSTER_SIZE = 8 * 1024 * 1024;
const SESSION_COOKIE = 'ap_session';
const SESSION_DAYS = 30;
const DEFAULT_SETTINGS = {
  contact_email: '',
  website: 'https://www.studio-anatole.com',
  signature: "L'équipe Anatole Studio",
};
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 signes, sans l, o, 0, 1

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    project TEXT,
    description TEXT,
    file_key TEXT NOT NULL,
    file_name TEXT,
    file_size INTEGER NOT NULL DEFAULT 0,
    content_type TEXT,
    duration REAL,
    width INTEGER,
    height INTEGER,
    poster_key TEXT,
    status TEXT NOT NULL DEFAULT 'uploading',
    upload_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    video_id TEXT NOT NULL,
    client TEXT NOT NULL,
    recipient TEXT,
    message TEXT,
    expires_at INTEGER,
    allow_download INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    first_open_at INTEGER,
    last_open_at INTEGER,
    open_count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS views (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    watched REAL NOT NULL DEFAULT 0,
    coverage REAL NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    device TEXT,
    country TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_links_video ON links(video_id)`,
  `CREATE INDEX IF NOT EXISTS idx_views_link ON views(link_id)`,
  `CREATE INDEX IF NOT EXISTS idx_views_last ON views(last_at)`,
];

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  schemaReady = true;
}

// ---------------------------------------------------------------- outils

const now = () => Date.now();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function fail(status, message, extra = {}) {
  return json({ error: message, ...extra }, status);
}

function randomString(len) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

function cleanText(value, max = 500) {
  if (value === undefined || value === null) return null;
  const s = String(value).replace(/\u0000/g, '').trim();
  return s ? s.slice(0, max) : null;
}

function safeFileName(name) {
  const base = String(name || 'video.mp4')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return (base || 'video.mp4').slice(-120);
}

async function readJson(request) {
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

function b64url(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}

function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getCookie(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// La clé de session dépend aussi du mot de passe : le changer déconnecte tout le monde.
const sessionKey = (env) => `${env.SESSION_SECRET}::${env.ADMIN_PASSWORD}`;

// « Secure » partout, sauf en développement local (http://localhost)
const secureFlag = (request) => (new URL(request.url).protocol === 'https:' ? '; Secure' : '');

async function makeSessionCookie(request, env) {
  const exp = now() + SESSION_DAYS * 864e5;
  const payload = `admin.${exp}`;
  const value = `${payload}.${await hmac(sessionKey(env), payload)}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secureFlag(request)}`;
}

async function isAdmin(request, env) {
  if (!env.SESSION_SECRET || !env.ADMIN_PASSWORD) return false;
  const value = getCookie(request, SESSION_COOKIE);
  if (!value) return false;
  const i = value.lastIndexOf('.');
  if (i < 0) return false;
  const payload = value.slice(0, i);
  const [who, exp] = payload.split('.');
  if (who !== 'admin' || !(Number(exp) > now())) return false;
  return sameString(value.slice(i + 1), await hmac(sessionKey(env), payload));
}

function deviceOf(request) {
  const ua = request.headers.get('user-agent') || '';
  if (/iPad|Tablet/i.test(ua)) return 'Tablette';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'Mobile';
  return 'Ordinateur';
}

async function getSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of results || []) if (r.key in s) s[r.key] = r.value ?? '';
  return s;
}

function publicSettings(s) {
  return { contactEmail: s.contact_email || '', website: s.website || '', signature: s.signature || '' };
}

// ------------------------------------------------------- lecture vidéo (range)

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (!suffix) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

async function streamObject(request, env, key, size, contentType, opts = {}) {
  const headers = new Headers({
    'accept-ranges': 'bytes',
    'content-type': contentType || 'video/mp4',
    'cache-control': opts.cache || 'private, max-age=600',
    'x-content-type-options': 'nosniff',
  });
  if (opts.downloadName) {
    headers.set('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}`);
  }
  const range = parseRange(request.headers.get('range'), size);
  if (range === 'invalid') {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  if (request.method === 'HEAD') {
    headers.set('content-length', String(size));
    return new Response(null, { status: 200, headers });
  }
  if (range) {
    const length = range.end - range.start + 1;
    const obj = await env.MEDIA.get(key, { range: { offset: range.start, length } });
    if (!obj) return fail(404, 'Fichier introuvable.');
    headers.set('content-range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  const obj = await env.MEDIA.get(key);
  if (!obj) return fail(404, 'Fichier introuvable.');
  headers.set('content-length', String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}

async function serveImage(env, key, cache) {
  if (!key) return fail(404, 'Pas de vignette.');
  const obj = await env.MEDIA.get(key);
  if (!obj) return fail(404, 'Pas de vignette.');
  return new Response(obj.body, {
    headers: {
      'content-type': obj.httpMetadata?.contentType || 'image/jpeg',
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
    },
  });
}

// ------------------------------------------------------------ espace client

async function loadLink(env, token) {
  if (!/^[a-z0-9]{6,40}$/.test(token || '')) return { state: 'missing' };
  const row = await env.DB.prepare(
    `SELECT l.*, v.title, v.project, v.description, v.file_key, v.file_size, v.file_name, v.content_type,
            v.duration, v.width, v.height, v.poster_key, v.status AS video_status, v.updated_at AS video_updated
       FROM links l JOIN videos v ON v.id = l.video_id
      WHERE l.token = ?`,
  ).bind(token).first();
  if (!row) return { state: 'missing' };
  if (!row.active) return { state: 'disabled', row };
  if (row.expires_at && row.expires_at < now()) return { state: 'expired', row };
  if (row.video_status !== 'ready') return { state: 'unavailable', row };
  return { state: 'ok', row };
}

function downloadName(row) {
  const ext = (row.file_name || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '.mp4';
  const base = (row.title || 'video').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'video';
  return `${base} - Anatole Studio${ext}`;
}

async function handleViewer(request, env, token, action) {
  const { state, row } = await loadLink(env, token);
  const admin = await isAdmin(request, env);

  if (!action) {
    if (request.method !== 'GET') return fail(405, 'Méthode non autorisée.');
    const settings = publicSettings(await getSettings(env.DB));
    if (state !== 'ok') {
      const status = state === 'missing' ? 404 : 410;
      return json({ state, settings, client: row?.client || null }, status);
    }
    return json({
      state,
      preview: admin,
      client: row.client,
      recipient: row.recipient,
      message: row.message,
      allowDownload: !!row.allow_download,
      expiresAt: row.expires_at,
      video: {
        title: row.title,
        project: row.project,
        description: row.description,
        duration: row.duration,
        width: row.width,
        height: row.height,
        size: row.file_size,
        poster: row.poster_key ? `/api/v/${token}/poster?v=${row.video_updated}` : null,
        src: `/api/v/${token}/video`,
      },
      settings,
    });
  }

  if (state !== 'ok') return fail(state === 'missing' ? 404 : 410, 'Ce lien n’est plus actif.');

  if (action === 'video') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, 'Méthode non autorisée.');
    const url = new URL(request.url);
    const wantsDownload = url.searchParams.get('dl') === '1';
    if (wantsDownload && !row.allow_download && !admin) return fail(403, 'Téléchargement non autorisé.');
    return streamObject(request, env, row.file_key, row.file_size, row.content_type, {
      downloadName: wantsDownload ? downloadName(row) : null,
    });
  }

  if (action === 'poster') {
    return serveImage(env, row.poster_key, 'private, max-age=86400');
  }

  if (action === 'open') {
    if (request.method !== 'POST') return fail(405, 'Méthode non autorisée.');
    if (admin) return json({ viewId: null, preview: true });
    const id = randomString(16);
    const t = now();
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO views (id, link_id, started_at, last_at, device, country) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(id, row.id, t, t, deviceOf(request), request.cf?.country || null),
      env.DB.prepare(
        'UPDATE links SET open_count = open_count + 1, first_open_at = COALESCE(first_open_at, ?), last_open_at = ? WHERE id = ?',
      ).bind(t, t, row.id),
    ]);
    return json({ viewId: id });
  }

  if (action === 'ping') {
    if (request.method !== 'POST') return fail(405, 'Méthode non autorisée.');
    const body = await readJson(request);
    if (!body || typeof body.viewId !== 'string') return fail(400, 'Requête invalide.');
    const duration = Number(row.duration) || 3600;
    const watched = Math.min(Math.max(Number(body.watched) || 0, 0), duration * 20);
    const coverage = Math.min(Math.max(Number(body.coverage) || 0, 0), 1);
    const completed = body.completed ? 1 : 0;
    await env.DB.prepare(
      `UPDATE views SET last_at = ?, watched = MAX(watched, ?), coverage = MAX(coverage, ?), completed = MAX(completed, ?)
        WHERE id = ? AND link_id = ?`,
    ).bind(now(), watched, coverage, completed, body.viewId, row.id).run();
    return json({ ok: true });
  }

  return fail(404, 'Introuvable.');
}

// --------------------------------------------------------------- back-office

const VIDEO_LIST_SQL = `
  SELECT v.id, v.title, v.project, v.description, v.file_name, v.file_size, v.content_type, v.duration,
         v.width, v.height, v.poster_key, v.status, v.created_at, v.updated_at,
         (SELECT COUNT(*) FROM links l WHERE l.video_id = v.id) AS link_count,
         (SELECT COUNT(*) FROM links l WHERE l.video_id = v.id AND l.active = 1
             AND (l.expires_at IS NULL OR l.expires_at > ?1)) AS active_link_count,
         (SELECT COALESCE(SUM(l.open_count), 0) FROM links l WHERE l.video_id = v.id) AS open_count,
         (SELECT MAX(w.last_at) FROM views w JOIN links l ON l.id = w.link_id WHERE l.video_id = v.id) AS last_seen
    FROM videos v`;

function videoOut(v) {
  return {
    id: v.id,
    title: v.title,
    project: v.project,
    description: v.description,
    fileName: v.file_name,
    fileSize: v.file_size,
    contentType: v.content_type,
    duration: v.duration,
    width: v.width,
    height: v.height,
    status: v.status,
    poster: v.poster_key ? `/api/admin/videos/${v.id}/poster?v=${v.updated_at}` : null,
    createdAt: v.created_at,
    updatedAt: v.updated_at,
    linkCount: v.link_count ?? 0,
    activeLinkCount: v.active_link_count ?? 0,
    openCount: v.open_count ?? 0,
    lastSeen: v.last_seen ?? null,
  };
}

function linkOut(l) {
  return {
    id: l.id,
    token: l.token,
    url: `/v/${l.token}`,
    videoId: l.video_id,
    client: l.client,
    recipient: l.recipient,
    message: l.message,
    expiresAt: l.expires_at,
    allowDownload: !!l.allow_download,
    active: !!l.active,
    createdAt: l.created_at,
    firstOpenAt: l.first_open_at,
    lastOpenAt: l.last_open_at,
    openCount: l.open_count || 0,
    viewCount: l.view_count ?? 0,
    bestCoverage: l.best_coverage ?? 0,
    totalWatched: l.total_watched ?? 0,
    completed: !!l.any_completed,
    lastSeen: l.last_seen ?? null,
  };
}

const LINK_STATS_SQL = `
  SELECT l.*, COUNT(w.id) AS view_count, MAX(w.coverage) AS best_coverage, SUM(w.watched) AS total_watched,
         MAX(w.completed) AS any_completed, MAX(w.last_at) AS last_seen
    FROM links l LEFT JOIN views w ON w.link_id = l.id`;

async function getVideo(env, id) {
  return env.DB.prepare('SELECT * FROM videos WHERE id = ?').bind(id).first();
}

function parseExpiry(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(n);
}

async function handleAdmin(request, env, seg) {
  const method = request.method;
  const [resource, id, sub, subId] = seg;

  // Connexion
  if (resource === 'login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
      return fail(500, 'Configuration incomplète : ajoutez les secrets ADMIN_PASSWORD et SESSION_SECRET dans Cloudflare.');
    }
    const body = await readJson(request);
    const ok = body && sameString(await sha256(String(body.password || '')), await sha256(env.ADMIN_PASSWORD));
    if (!ok) {
      await new Promise((r) => setTimeout(r, 600));
      return fail(401, 'Mot de passe incorrect.');
    }
    return json({ ok: true }, 200, { 'set-cookie': await makeSessionCookie(request, env) });
  }
  if (resource === 'logout' && method === 'POST') {
    return json({ ok: true }, 200, {
      'set-cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(request)}`,
    });
  }

  const admin = await isAdmin(request, env);
  if (resource === 'session') {
    return admin ? json({ ok: true }) : fail(401, 'Non connecté.', { configured: !!(env.ADMIN_PASSWORD && env.SESSION_SECRET) });
  }
  if (!admin) return fail(401, 'Session expirée, reconnectez-vous.');

  // ----- vidéos
  if (resource === 'videos') {
    if (!id) {
      if (method === 'GET') {
        const { results } = await env.DB.prepare(`${VIDEO_LIST_SQL} ORDER BY v.created_at DESC`).bind(now()).all();
        return json({ videos: (results || []).map(videoOut) });
      }
      if (method === 'POST') {
        const body = await readJson(request);
        if (!body) return fail(400, 'Requête invalide.');
        const size = Number(body.fileSize);
        if (!Number.isFinite(size) || size <= 0) return fail(400, 'Fichier vide.');
        if (size > MAX_VIDEO_SIZE) return fail(400, 'Fichier trop lourd (20 Go maximum).');
        const vid = randomString(12);
        const key = `videos/${vid}/${safeFileName(body.fileName)}`;
        const contentType = /^video\/[a-z0-9.+-]+$/i.test(body.contentType || '') ? body.contentType : 'video/mp4';
        const upload = await env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType } });
        const t = now();
        await env.DB.prepare(
          `INSERT INTO videos (id, title, project, description, file_key, file_name, file_size, content_type,
                               duration, width, height, status, upload_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?)`,
        ).bind(
          vid,
          cleanText(body.title, 200) || 'Sans titre',
          cleanText(body.project, 200),
          cleanText(body.description, 4000),
          key,
          cleanText(body.fileName, 300),
          size,
          contentType,
          Number(body.duration) || null,
          Number(body.width) || null,
          Number(body.height) || null,
          upload.uploadId,
          t,
          t,
        ).run();
        return json({ id: vid, partSize: PART_SIZE });
      }
      return fail(405, 'Méthode non autorisée.');
    }

    const video = await getVideo(env, id);
    if (!video) return fail(404, 'Vidéo introuvable.');

    if (!sub) {
      if (method === 'GET') {
        const v = await env.DB.prepare(`${VIDEO_LIST_SQL} WHERE v.id = ?2`).bind(now(), id).first();
        return json({ video: videoOut(v) });
      }
      if (method === 'PATCH') {
        const body = await readJson(request);
        if (!body) return fail(400, 'Requête invalide.');
        const title = 'title' in body ? cleanText(body.title, 200) || 'Sans titre' : video.title;
        const project = 'project' in body ? cleanText(body.project, 200) : video.project;
        const description = 'description' in body ? cleanText(body.description, 4000) : video.description;
        await env.DB.prepare('UPDATE videos SET title = ?, project = ?, description = ?, updated_at = ? WHERE id = ?')
          .bind(title, project, description, now(), id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE') {
        if (video.status === 'uploading' && video.upload_id) {
          try { await env.MEDIA.resumeMultipartUpload(video.file_key, video.upload_id).abort(); } catch {}
        }
        const keys = [video.file_key, video.poster_key].filter(Boolean);
        if (keys.length) await env.MEDIA.delete(keys);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM views WHERE link_id IN (SELECT id FROM links WHERE video_id = ?)').bind(id),
          env.DB.prepare('DELETE FROM links WHERE video_id = ?').bind(id),
          env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(id),
        ]);
        return json({ ok: true });
      }
      return fail(405, 'Méthode non autorisée.');
    }

    if (sub === 'parts' && method === 'PUT') {
      if (video.status !== 'uploading' || !video.upload_id) return fail(409, 'Cet envoi est déjà terminé.');
      const n = Number(subId);
      if (!Number.isInteger(n) || n < 1 || n > 10000) return fail(400, 'Numéro de morceau invalide.');
      const len = Number(request.headers.get('content-length'));
      if (!len || len > PART_SIZE) return fail(400, 'Morceau de taille invalide.');
      const upload = env.MEDIA.resumeMultipartUpload(video.file_key, video.upload_id);
      const part = await upload.uploadPart(n, request.body);
      return json({ partNumber: part.partNumber, etag: part.etag });
    }

    if (sub === 'complete' && method === 'POST') {
      if (video.status !== 'uploading' || !video.upload_id) return fail(409, 'Cet envoi est déjà terminé.');
      const body = await readJson(request);
      const parts = Array.isArray(body?.parts) ? body.parts : null;
      if (!parts || !parts.length) return fail(400, 'Liste des morceaux manquante.');
      const clean = parts
        .map((p) => ({ partNumber: Number(p.partNumber), etag: String(p.etag || '') }))
        .sort((a, b) => a.partNumber - b.partNumber);
      const upload = env.MEDIA.resumeMultipartUpload(video.file_key, video.upload_id);
      const obj = await upload.complete(clean);
      await env.DB.prepare("UPDATE videos SET status = 'ready', upload_id = NULL, file_size = ?, updated_at = ? WHERE id = ?")
        .bind(obj.size, now(), id).run();
      return json({ ok: true, size: obj.size });
    }

    if (sub === 'poster') {
      if (method === 'GET') return serveImage(env, video.poster_key, 'private, max-age=86400');
      if (method === 'PUT') {
        const type = request.headers.get('content-type') || 'image/jpeg';
        if (!/^image\/(jpeg|png|webp)$/.test(type)) return fail(400, 'Image JPEG, PNG ou WebP attendue.');
        const data = await request.arrayBuffer();
        if (!data.byteLength || data.byteLength > MAX_POSTER_SIZE) return fail(400, 'Image trop lourde (8 Mo maximum).');
        const ext = type.split('/')[1].replace('jpeg', 'jpg');
        const key = `videos/${id}/poster-${now()}.${ext}`;
        await env.MEDIA.put(key, data, { httpMetadata: { contentType: type } });
        if (video.poster_key) await env.MEDIA.delete(video.poster_key);
        await env.DB.prepare('UPDATE videos SET poster_key = ?, updated_at = ? WHERE id = ?').bind(key, now(), id).run();
        return json({ ok: true, poster: `/api/admin/videos/${id}/poster?v=${now()}` });
      }
      return fail(405, 'Méthode non autorisée.');
    }

    if (sub === 'file' && (method === 'GET' || method === 'HEAD')) {
      if (video.status !== 'ready') return fail(409, 'Vidéo en cours d’envoi.');
      return streamObject(request, env, video.file_key, video.file_size, video.content_type, { cache: 'private, max-age=600' });
    }

    if (sub === 'links' && method === 'GET') {
      const { results } = await env.DB.prepare(`${LINK_STATS_SQL} WHERE l.video_id = ? GROUP BY l.id ORDER BY l.created_at DESC`)
        .bind(id).all();
      return json({ links: (results || []).map(linkOut) });
    }

    return fail(404, 'Introuvable.');
  }

  // ----- liens
  if (resource === 'links') {
    if (!id && method === 'POST') {
      const body = await readJson(request);
      if (!body) return fail(400, 'Requête invalide.');
      const video = await getVideo(env, String(body.videoId || ''));
      if (!video) return fail(404, 'Vidéo introuvable.');
      if (video.status !== 'ready') return fail(409, 'La vidéo n’est pas encore entièrement envoyée.');
      const client = cleanText(body.client, 160);
      if (!client) return fail(400, 'Indiquez le nom du client.');
      const expiresAt = parseExpiry(body.expiresAt);
      if (expiresAt === undefined) return fail(400, 'Date d’expiration invalide.');
      const lid = randomString(12);
      const token = randomString(12);
      await env.DB.prepare(
        `INSERT INTO links (id, token, video_id, client, recipient, message, expires_at, allow_download, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      ).bind(
        lid, token, video.id, client, cleanText(body.recipient, 160), cleanText(body.message, 2000),
        expiresAt, body.allowDownload ? 1 : 0, now(),
      ).run();
      const link = await env.DB.prepare(`${LINK_STATS_SQL} WHERE l.id = ? GROUP BY l.id`).bind(lid).first();
      return json({ link: linkOut(link) });
    }
    if (!id) return fail(405, 'Méthode non autorisée.');
    const link = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
    if (!link) return fail(404, 'Lien introuvable.');
    if (method === 'PATCH') {
      const body = await readJson(request);
      if (!body) return fail(400, 'Requête invalide.');
      let expiresAt = link.expires_at;
      if ('expiresAt' in body) {
        expiresAt = parseExpiry(body.expiresAt);
        if (expiresAt === undefined) return fail(400, 'Date d’expiration invalide.');
      }
      const client = 'client' in body ? cleanText(body.client, 160) : link.client;
      if (!client) return fail(400, 'Indiquez le nom du client.');
      await env.DB.prepare(
        'UPDATE links SET client = ?, recipient = ?, message = ?, expires_at = ?, allow_download = ?, active = ? WHERE id = ?',
      ).bind(
        client,
        'recipient' in body ? cleanText(body.recipient, 160) : link.recipient,
        'message' in body ? cleanText(body.message, 2000) : link.message,
        expiresAt,
        'allowDownload' in body ? (body.allowDownload ? 1 : 0) : link.allow_download,
        'active' in body ? (body.active ? 1 : 0) : link.active,
        id,
      ).run();
      const updated = await env.DB.prepare(`${LINK_STATS_SQL} WHERE l.id = ? GROUP BY l.id`).bind(id).first();
      return json({ link: linkOut(updated) });
    }
    if (method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM views WHERE link_id = ?').bind(id),
        env.DB.prepare('DELETE FROM links WHERE id = ?').bind(id),
      ]);
      return json({ ok: true });
    }
    return fail(405, 'Méthode non autorisée.');
  }

  // ----- activité
  if (resource === 'activity' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT w.id, w.started_at, w.last_at, w.watched, w.coverage, w.completed, w.device, w.country,
              l.id AS link_id, l.client, l.recipient, v.id AS video_id, v.title, v.duration
         FROM views w JOIN links l ON l.id = w.link_id JOIN videos v ON v.id = l.video_id
        ORDER BY w.last_at DESC LIMIT 150`,
    ).all();
    const totals = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM videos WHERE status = 'ready') AS videos,
              (SELECT COUNT(*) FROM links WHERE active = 1 AND (expires_at IS NULL OR expires_at > ?1)) AS active_links,
              (SELECT COUNT(*) FROM views) AS views,
              (SELECT COUNT(*) FROM views WHERE started_at > ?2) AS views_7d`,
    ).bind(now(), now() - 7 * 864e5).first();
    return json({
      totals,
      views: (results || []).map((r) => ({
        id: r.id,
        startedAt: r.started_at,
        lastAt: r.last_at,
        watched: r.watched,
        coverage: r.coverage,
        completed: !!r.completed,
        device: r.device,
        country: r.country,
        linkId: r.link_id,
        client: r.client,
        recipient: r.recipient,
        videoId: r.video_id,
        title: r.title,
        duration: r.duration,
      })),
    });
  }

  // ----- réglages
  if (resource === 'settings') {
    if (method === 'GET') return json({ settings: await getSettings(env.DB) });
    if (method === 'PUT') {
      const body = await readJson(request);
      if (!body) return fail(400, 'Requête invalide.');
      const email = cleanText(body.contact_email, 200) || '';
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Adresse e-mail invalide.');
      let website = cleanText(body.website, 300) || '';
      if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
      const values = { contact_email: email, website, signature: cleanText(body.signature, 200) || '' };
      await env.DB.batch(
        Object.entries(values).map(([k, v]) =>
          env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v),
        ),
      );
      return json({ settings: await getSettings(env.DB) });
    }
    return fail(405, 'Méthode non autorisée.');
  }

  return fail(404, 'Introuvable.');
}

// ------------------------------------------------------------------ routeur

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env.DB || !env.MEDIA) {
    return fail(500, 'Configuration incomplète : ajoutez les liaisons DB (D1) et MEDIA (R2) dans Cloudflare.');
  }
  const seg = [].concat(params.path || []).map((s) => decodeURIComponent(s));
  try {
    await ensureSchema(env.DB);
    if (seg[0] === 'v') return await handleViewer(request, env, seg[1], seg[2]);
    if (seg[0] === 'admin') return await handleAdmin(request, env, seg.slice(1));
    return fail(404, 'Introuvable.');
  } catch (e) {
    console.error(e);
    return fail(500, 'Erreur du serveur. Réessayez dans un instant.');
  }
}
