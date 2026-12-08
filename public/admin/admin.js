// Anatole Studio · back-office de la salle de projection
(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const view = $('#view');
  const state = { videos: [], jobs: new Map(), settings: null, renderId: 0, current: null };
  const MAX_PARALLEL = 3;

  const ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6m-6 6 6-6 6 6"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  };
  const EQ = '<div class="eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>';

  // ---------------------------------------------------------------- formats
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  function clock(t) {
    t = Math.max(0, Math.floor(t || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    return h ? `${h}:${pad(m)}:${pad(t % 60)}` : `${m}:${pad(t % 60)}`;
  }
  function humanDuration(t) {
    t = Math.round(t || 0);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    if (h) return `${h} h ${pad(m)}`;
    if (m) return s ? `${m} min ${pad(s)}` : `${m} min`;
    return `${s} s`;
  }
  function bytes(b) {
    if (!b) return '0 Mo';
    if (b >= 1e9) return `${(b / 1e9).toFixed(2).replace('.', ',')} Go`;
    if (b >= 1e6) return `${Math.round(b / 1e6)} Mo`;
    return `${Math.max(1, Math.round(b / 1e3))} Ko`;
  }
  const shortDate = (ms) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ms));
  const longDate = (ms) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  function ago(ms) {
    const d = (Date.now() - ms) / 1000;
    if (d < 60) return 'à l’instant';
    if (d < 3600) return `il y a ${Math.floor(d / 60)} min`;
    if (d < 86400) return `il y a ${Math.floor(d / 3600)} h`;
    if (d < 172800) return 'hier';
    if (d < 7 * 86400) return `il y a ${Math.floor(d / 86400)} j`;
    return `le ${shortDate(ms)}`;
  }
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  let regionNames = null;
  function country(code) {
    if (!code || code === 'XX' || code === 'T1') return '';
    try { regionNames = regionNames || new Intl.DisplayNames(['fr'], { type: 'region' }); return regionNames.of(code); } catch { return code; }
  }
  const titleFromName = (name) => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Sans titre';
  const fullUrl = (path) => `${location.origin}${path}`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ----------------------------------------------------------------- réseau
  class AuthError extends Error {}
  async function api(path, opts = {}) {
    const init = { method: opts.method || 'GET', headers: {} };
    if (opts.json !== undefined) {
      init.body = JSON.stringify(opts.json);
      init.headers['content-type'] = 'application/json';
    } else if (opts.body !== undefined) {
      init.body = opts.body;
      if (opts.type) init.headers['content-type'] = opts.type;
    }
    const res = await fetch(`/api/admin/${path}`, init);
    let data = null;
    try { data = await res.json(); } catch {}
    if (res.status === 401 && path !== 'login') {
      showLogin('Votre session a expiré. Reconnectez-vous.');
      throw new AuthError('auth');
    }
    if (!res.ok) throw new Error(data?.error || `Erreur ${res.status}`);
    return data;
  }

  async function getSettings(force) {
    if (!state.settings || force) state.settings = (await api('settings')).settings;
    return state.settings;
  }

  // ------------------------------------------------------------ interface
  function toast(message, isError) {
    const t = document.createElement('div');
    t.className = `toast${isError ? ' err' : ''}`;
    t.innerHTML = `<i></i><span>${esc(message)}</span>`;
    $('#toasts').appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, isError ? 6000 : 3200);
  }

  function openModal(html, onClose) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true"><button class="modal-x" type="button" data-close aria-label="Fermer">×</button>${html}</div>`;
    m.hidden = false;
    m._onClose = onClose || null;
    const first = $('input:not([readonly]), textarea:not([readonly]), select', m);
    if (first) setTimeout(() => { if (!m.contains(document.activeElement)) first.focus(); }, 30);
    return $('.modal-card', m);
  }
  function closeModal() {
    const m = $('#modal');
    if (m.hidden) return;
    m.hidden = true;
    m.innerHTML = '';
    if (m._onClose) { const f = m._onClose; m._onClose = null; f(); }
  }
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function confirmBox({ eyebrow, title, text, ok = 'Confirmer', danger = false }) {
    return new Promise((resolve) => {
      let answered = false;
      const card = openModal(`
        <p class="eyebrow">${esc(eyebrow || 'Confirmation')}</p>
        <h2>${esc(title)}</h2>
        ${text ? `<p class="lead">${esc(text)}</p>` : ''}
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-close>Annuler</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-red'}" type="button" data-ok>${esc(ok)}</button>
        </div>`, () => { if (!answered) resolve(false); });
      $('[data-ok]', card).addEventListener('click', () => { answered = true; closeModal(); resolve(true); });
    });
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }

  function setTab(name) {
    $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name));
  }

  const loading = () => `<div style="min-height:50vh;display:grid;place-items:center">${EQ}</div>`;

  // ------------------------------------------------------------- connexion
  function showLogin(message) {
    $('#shell').hidden = true;
    $('#login').hidden = false;
    $('#loginError').textContent = message || '';
    setTimeout(() => $('#password').focus(), 30);
  }
  function showApp() {
    $('#login').hidden = true;
    $('#shell').hidden = false;
    route();
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', e.target);
    btn.disabled = true;
    $('#loginError').textContent = '';
    try {
      await api('login', { method: 'POST', json: { password: $('#password').value } });
      $('#password').value = '';
      showApp();
    } catch (err) {
      $('#loginError').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $('#logout').addEventListener('click', async () => {
    if (activeJobs() && !(await confirmBox({ title: 'Envoi en cours', text: 'Un envoi de vidéo est en cours. Se déconnecter l’interrompra.', ok: 'Se déconnecter', danger: true }))) return;
    await fetch('/api/admin/logout', { method: 'POST' });
    for (const job of state.jobs.values()) cancelJob(job, true);
    showLogin('');
  });

  // --------------------------------------------------------------- routeur
  async function route() {
    const id = ++state.renderId;
    const hash = location.hash || '#/';
    const m = hash.match(/^#\/video\/([a-z0-9]+)/);
    try {
      if (m) await renderVideo(m[1], id);
      else if (hash.startsWith('#/activite')) await renderActivity(id);
      else if (hash.startsWith('#/reglages')) await renderSettings(id);
      else await renderVideos(id);
    } catch (err) {
      if (err instanceof AuthError) return;
      if (id !== state.renderId) return;
      view.innerHTML = `<div class="empty-note"><p>${esc(err.message)}</p><p><a class="mini" href="#/">Retour aux vidéos</a></p></div>`;
    }
  }
  window.addEventListener('hashchange', () => { closeModal(); route(); window.scrollTo(0, 0); });
  const stale = (id) => id !== state.renderId;

  // ================================================================ VIDÉOS
  async function renderVideos(id) {
    setTab('videos');
    state.current = { page: 'videos' };
    if (!state.videos.length) view.innerHTML = loading();
    const [{ videos }, act] = await Promise.all([api('videos'), api('activity')]);
    if (stale(id)) return;
    state.videos = videos;
    const t = act.totals || {};
    const empty = !videos.length && !state.jobs.size;
    view.innerHTML = `
      <div class="page-head">
        <div><p class="eyebrow">Salle de projection</p><h1 class="display">Vos vidéos</h1></div>
        ${empty ? '' : `<button class="btn btn-red" type="button" data-act="pick">${ICON.plus} Ajouter une vidéo</button>`}
      </div>
      ${empty ? '' : `
      <div class="kpis">
        <div class="kpi"><b>${t.videos || 0}</b><span>Vidéos en ligne</span></div>
        <div class="kpi"><b>${t.active_links || 0}</b><span>Liens actifs</span></div>
        <div class="kpi"><b>${t.views || 0}</b><span>Visionnages</span></div>
        <div class="kpi"><b>${t.views_7d || 0}</b><span>Ces 7 derniers jours</span></div>
      </div>`}
      <div class="drop ${empty ? 'big' : ''}" data-act="pick" role="button" tabindex="0">
        <span class="drop-ic">${ICON.up}</span>
        <p><b>${empty ? 'Déposez votre première vidéo' : 'Glissez vos vidéos ici, ou cliquez pour les choisir'}</b>
        <small>MP4 (H.264) recommandé · plusieurs fichiers possibles · jusqu’à 20 Go par vidéo</small></p>
      </div>
      <div class="grid" id="grid"></div>`;
    paintGrid();
  }

  function paintGrid() {
    const grid = $('#grid');
    if (!grid) return;
    const cards = [];
    const listed = new Set(state.videos.map((v) => v.id));
    const jobByVideo = new Map();
    for (const job of state.jobs.values()) {
      if (job.videoId && listed.has(job.videoId)) jobByVideo.set(job.videoId, job);
      else cards.push(jobCard(job));
    }
    for (const v of state.videos) {
      if (v.status === 'uploading') cards.push(jobByVideo.has(v.id) ? jobCard(jobByVideo.get(v.id)) : brokenCard(v));
      else cards.push(videoCard(v));
    }
    grid.innerHTML = cards.join('');
  }

  function videoCard(v) {
    return `
      <a class="card" href="#/video/${v.id}">
        <div class="thumb ${v.poster ? '' : 'empty'}" ${v.poster ? `style="background-image:url('${esc(v.poster)}')"` : ''}>
          ${v.duration ? `<span class="chip">${clock(v.duration)}</span>` : ''}
        </div>
        <div class="card-body">
          <h3>${esc(v.title)}</h3>
          ${v.project ? `<p class="sub">${esc(v.project)}</p>` : ''}
          <p class="card-stats">
            <span><i class="${v.activeLinkCount ? 'on' : ''}"></i>${plural(v.activeLinkCount, 'lien actif', 'liens actifs')}</span>
            <span>${plural(v.openCount, 'ouverture', 'ouvertures')}</span>
            ${v.lastSeen ? `<span>vue ${ago(v.lastSeen)}</span>` : ''}
          </p>
        </div>
      </a>`;
  }

  function brokenCard(v) {
    return `
      <div class="card">
        <div class="thumb empty"><div class="up-overlay"><p>Envoi interrompu <small>· le fichier n’est pas complet</small></p></div></div>
        <div class="card-body">
          <h3>${esc(v.title)}</h3>
          <p class="sub">${esc(v.fileName || '')} · ${bytes(v.fileSize)}</p>
          <div class="card-actions"><button class="mini danger" type="button" data-act="delete-broken" data-id="${v.id}">Supprimer</button></div>
        </div>
      </div>`;
  }

  function jobCard(job) {
    return `
      <div class="card" data-job="${job.key}">
        <div class="thumb ${job.posterUrl ? '' : 'empty'}" ${job.posterUrl ? `style="background-image:url('${job.posterUrl}')"` : ''}>
          <div class="up-overlay">${job.state === 'error' ? '' : EQ}<p class="jt">${jobText(job)}</p><div class="bar"><i style="width:${jobPct(job)}%"></i></div></div>
        </div>
        <div class="card-body">
          <h3>${esc(job.title)}</h3>
          <p class="sub">${esc(job.file.name)} · ${bytes(job.file.size)}</p>
          <div class="card-actions">
            ${job.state === 'error'
              ? `<button class="mini red" type="button" data-act="retry" data-job="${job.key}">Réessayer</button><button class="mini" type="button" data-act="cancel" data-job="${job.key}">Retirer</button>`
              : `<button class="mini danger" type="button" data-act="cancel" data-job="${job.key}">Annuler l’envoi</button>`}
          </div>
        </div>
      </div>`;
  }
  const jobPct = (job) => (job.total ? Math.min(100, Math.round((job.loaded / job.total) * 100)) : 0);
  function jobText(job) {
    if (job.state === 'prep') return 'Préparation…';
    if (job.state === 'finishing') return 'Finalisation…';
    if (job.state === 'error') return `Échec de l’envoi <small>· ${esc(job.error || '')}</small>`;
    const pct = jobPct(job);
    const elapsed = (performance.now() - job.startedAt) / 1000;
    const speed = elapsed > 1 ? job.loaded / elapsed : 0;
    let extra = '';
    if (speed > 0) {
      const left = (job.total - job.loaded) / speed;
      extra = ` <small>· ${bytes(speed)}/s · ${left > 90 ? `${Math.ceil(left / 60)} min restantes` : `${Math.max(1, Math.round(left))} s restantes`}</small>`;
    }
    return `Envoi ${pct} %${extra}`;
  }
  function updateJob(job) {
    const el = $(`[data-job="${job.key}"].card`);
    if (!el) return;
    const now = performance.now();
    if (job.state === 'uploading' && now - (job.lastPaint || 0) < 200) return;
    job.lastPaint = now;
    $('.jt', el).innerHTML = jobText(job);
    $('.bar i', el).style.width = `${jobPct(job)}%`;
  }

  // ----------------------------------------------------------- envoi vidéo
  const activeJobs = () => [...state.jobs.values()].some((j) => j.state !== 'error');
  window.addEventListener('beforeunload', (e) => { if (activeJobs()) { e.preventDefault(); e.returnValue = ''; } });

  function readMeta(file) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      const url = URL.createObjectURL(file);
      const done = (r) => { clearTimeout(timer); v.removeAttribute('src'); v.load(); if (!r) URL.revokeObjectURL(url); resolve(r); };
      const timer = setTimeout(() => done(null), 25000);
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => done(v.videoWidth ? { duration: v.duration, width: v.videoWidth, height: v.videoHeight, url } : null);
      v.onerror = () => done(null);
      v.src = url;
    });
  }

  function drawFrame(video) {
    return new Promise((resolve) => {
      try {
        const w = Math.min(1280, video.videoWidth);
        const h = Math.round((w * video.videoHeight) / video.videoWidth);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(video, 0, 0, w, h);
        c.toBlob((b) => resolve(b), 'image/jpeg', 0.86);
      } catch {
        resolve(null);
      }
    });
  }

  function posterFrom(src, duration) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      const finish = (b) => { clearTimeout(timer); v.removeAttribute('src'); v.load(); resolve(b); };
      const timer = setTimeout(() => finish(null), 25000);
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.onloadedmetadata = () => {
        const d = v.duration || duration || 0;
        v.currentTime = d > 6 ? Math.min(d * 0.2, 45) : d / 2;
      };
      v.onseeked = async () => finish(await drawFrame(v));
      v.onerror = () => finish(null);
      v.src = src;
    });
  }

  function addFiles(list) {
    const files = [...list].filter(Boolean);
    if (!files.length) return;
    if (!/^#\/?$/.test(location.hash || '#/')) location.hash = '#/';
    for (const f of files) startUpload(f);
  }

  async function startUpload(file) {
    if (!/^video\//.test(file.type) && !/\.(mp4|m4v|mov|webm)$/i.test(file.name)) {
      toast(`« ${file.name} » n’est pas un fichier vidéo.`, true);
      return;
    }
    const job = {
      key: Math.random().toString(36).slice(2, 10),
      file,
      title: titleFromName(file.name),
      loaded: 0,
      total: file.size,
      state: 'prep',
      xhrs: new Set(),
      cancelled: false,
      failed: false,
      startedAt: performance.now(),
    };
    state.jobs.set(job.key, job);
    paintGrid();

    const meta = await readMeta(file);
    if (job.cancelled) return;
    if (!meta) {
      state.jobs.delete(job.key);
      paintGrid();
      toast(`« ${file.name} » ne peut pas être lu par un navigateur. Exportez-le en MP4 (H.264) puis réessayez.`, true);
      return;
    }
    job.meta = meta;
    job.posterBlob = await posterFrom(meta.url, meta.duration);
    URL.revokeObjectURL(meta.url);
    if (job.posterBlob) job.posterUrl = URL.createObjectURL(job.posterBlob);
    if (job.cancelled) return;
    paintGrid();

    try {
      const created = await api('videos', {
        method: 'POST',
        json: {
          title: job.title,
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type || 'video/mp4',
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
        },
      });
      job.videoId = created.id;
      job.state = 'uploading';
      job.startedAt = performance.now();
      updateJob(job);
      const parts = await uploadParts(job, created.partSize);
      if (job.cancelled) return;
      job.state = 'finishing';
      job.loaded = job.total;
      updateJob(job);
      await api(`videos/${job.videoId}/complete`, { method: 'POST', json: { parts } });
      if (job.posterBlob) {
        await api(`videos/${job.videoId}/poster`, { method: 'PUT', body: job.posterBlob, type: 'image/jpeg' }).catch(() => {});
      }
      state.jobs.delete(job.key);
      toast(`« ${job.title} » est en ligne. Vous pouvez créer des liens.`);
      if (state.current?.page === 'videos') route();
    } catch (err) {
      if (job.cancelled || err instanceof AuthError) return;
      job.state = 'error';
      job.error = err.message === 'cancelled' ? 'interrompu' : err.message;
      if (job.videoId) { api(`videos/${job.videoId}`, { method: 'DELETE' }).catch(() => {}); job.videoId = null; }
      paintGrid();
      toast(`L’envoi de « ${job.title} » a échoué : ${job.error}`, true);
    }
  }

  async function uploadParts(job, partSize) {
    const count = Math.max(1, Math.ceil(job.file.size / partSize));
    const queue = Array.from({ length: count }, (_, i) => i + 1);
    const progress = new Map();
    const results = [];
    const report = () => {
      let sum = 0;
      for (const v of progress.values()) sum += v;
      job.loaded = sum;
      updateJob(job);
    };
    const worker = async () => {
      while (queue.length) {
        if (job.cancelled || job.failed) return;
        const n = queue.shift();
        const start = (n - 1) * partSize;
        const blob = job.file.slice(start, Math.min(start + partSize, job.file.size));
        for (let attempt = 1; ; attempt++) {
          try {
            const r = await putPart(job, n, blob, (loaded) => { progress.set(n, loaded); report(); });
            progress.set(n, blob.size);
            report();
            results.push(r);
            break;
          } catch (err) {
            if (job.cancelled || err instanceof AuthError || attempt >= 4) { job.failed = true; throw err; }
            progress.set(n, 0);
            await sleep(1200 * attempt * attempt);
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, count) }, worker));
    return results.sort((a, b) => a.partNumber - b.partNumber);
  }

  function putPart(job, n, blob, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      job.xhrs.add(xhr);
      xhr.open('PUT', `/api/admin/videos/${job.videoId}/parts/${n}`);
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      xhr.upload.onprogress = (e) => onProgress(e.loaded);
      xhr.onload = () => {
        job.xhrs.delete(xhr);
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status === 200 && data?.etag) return resolve(data);
        if (xhr.status === 401) { showLogin('Votre session a expiré. Reconnectez-vous.'); return reject(new AuthError('auth')); }
        reject(new Error(data?.error || `erreur ${xhr.status}`));
      };
      xhr.onerror = () => { job.xhrs.delete(xhr); reject(new Error('connexion interrompue')); };
      xhr.onabort = () => { job.xhrs.delete(xhr); reject(new Error('cancelled')); };
      xhr.send(blob);
    });
  }

  function cancelJob(job, silent) {
    job.cancelled = true;
    for (const x of job.xhrs) x.abort();
    if (job.videoId) api(`videos/${job.videoId}`, { method: 'DELETE' }).catch(() => {});
    if (job.posterUrl) URL.revokeObjectURL(job.posterUrl);
    state.jobs.delete(job.key);
    state.videos = state.videos.filter((v) => v.id !== job.videoId);
    if (!silent) { paintGrid(); toast('Envoi annulé.'); }
  }

  // Glisser-déposer partout dans la page
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e) || $('#shell').hidden) return; e.preventDefault(); dragDepth++; $('#dropVeil').hidden = false; });
  window.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#dropVeil').hidden = true; });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    $('#dropVeil').hidden = true;
    if (!$('#shell').hidden) addFiles(e.dataTransfer.files);
  });
  $('#filePick').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });

  // =========================================================== FICHE VIDÉO
  async function renderVideo(vid, id) {
    setTab('videos');
    state.current = { page: 'video', id: vid };
    view.innerHTML = loading();
    const [{ video }, { links }] = await Promise.all([api(`videos/${vid}`), api(`videos/${vid}/links`)]);
    if (stale(id)) return;
    state.current.video = video;
    state.current.links = links;

    if (video.status !== 'ready') {
      view.innerHTML = `<a class="back" href="#/">← Toutes les vidéos</a><div class="empty-note">Cette vidéo est encore en cours d’envoi.</div>`;
      return;
    }

    const fmt = video.width ? `${video.width} × ${video.height}` : '—';
    view.innerHTML = `
      <a class="back" href="#/">← Toutes les vidéos</a>
      <div class="page-head">
        <div><p class="eyebrow">${esc(video.project || 'Vidéo')}</p><h1 class="display" id="vTitle">${esc(video.title)}</h1></div>
        <button class="btn btn-red" type="button" data-act="new-link">${ICON.plus} Nouveau lien client</button>
      </div>
      <div class="detail">
        <div class="media-box">
          <video id="adminVideo" controls preload="metadata" playsinline src="/api/admin/videos/${video.id}/file" ${video.poster ? `poster="${esc(video.poster)}"` : ''}></video>
          <div class="poster-tools">
            <span class="now-poster" id="nowPoster" ${video.poster ? `style="background-image:url('${esc(video.poster)}')"` : ''}></span>
            <p>Vignette</p>
            <button class="mini" type="button" data-act="use-frame">Utiliser l’image affichée</button>
            <button class="mini" type="button" data-act="pick-poster">Importer une image</button>
          </div>
          <dl class="meta">
            <div><dt>Durée</dt><dd>${video.duration ? humanDuration(video.duration) : '—'}</dd></div>
            <div><dt>Format</dt><dd>${fmt}</dd></div>
            <div><dt>Poids</dt><dd>${bytes(video.fileSize)}</dd></div>
            <div><dt>Ajoutée</dt><dd>${shortDate(video.createdAt)}</dd></div>
            <div style="grid-column:1/-1"><dt>Fichier</dt><dd>${esc(video.fileName || '—')}</dd></div>
          </dl>
        </div>
        <form class="panel form" id="videoForm">
          <h2>Informations</h2>
          <label class="field"><span>Titre</span><input type="text" name="title" required maxlength="200" value="${esc(video.title)}"></label>
          <label class="field"><span>Sur-titre <em>(projet, client, type de film…)</em></span><input type="text" name="project" maxlength="200" placeholder="Showreel · Doublage" value="${esc(video.project || '')}"></label>
          <label class="field"><span>Description <em>(affichée quand le lien n’a pas de message personnel)</em></span><textarea name="description" maxlength="4000" placeholder="Quelques mots sur le projet…">${esc(video.description || '')}</textarea></label>
          <div class="row"><button class="btn btn-light" type="submit">Enregistrer</button></div>
        </form>
      </div>
      <section class="section">
        <div class="section-head">
          <div><p class="eyebrow">Partage</p><h2>Liens clients</h2></div>
          ${links.length ? `<button class="mini" type="button" data-act="new-link">${ICON.plus} Nouveau lien</button>` : ''}
        </div>
        <div class="links" id="links"></div>
      </section>
      <section class="section">
        <div class="panel" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px">
          <div><b>Supprimer la vidéo</b><p class="muted" style="margin:4px 0 0;font-size:14px">Le fichier et tous ses liens seront supprimés. Les liens déjà envoyés cesseront de fonctionner.</p></div>
          <button class="btn btn-danger" type="button" data-act="delete-video">Supprimer</button>
        </div>
      </section>`;
    paintLinks();

    $('#videoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await api(`videos/${video.id}`, { method: 'PATCH', json: { title: f.get('title'), project: f.get('project'), description: f.get('description') } });
        video.title = String(f.get('title')).trim() || 'Sans titre';
        video.project = String(f.get('project')).trim();
        $('#vTitle').textContent = video.title;
        $('.page-head .eyebrow').textContent = video.project || 'Vidéo';
        toast('Informations enregistrées.');
      } catch (err) { if (!(err instanceof AuthError)) toast(err.message, true); }
    });
  }

  function linkStatus(l) {
    const expired = l.expiresAt && l.expiresAt < Date.now();
    if (!l.active) return '<span class="pill off"><i></i>Désactivé</span>';
    if (expired) return '<span class="pill off"><i></i>Expiré</span>';
    const pct = Math.round((l.bestCoverage || 0) * 100);
    if (pct >= 90) return '<span class="pill ok"><i></i>Regardée en entier</span>';
    if (pct > 0) return `<span class="pill mid"><i></i>Regardée à ${pct} %</span>`;
    if (l.openCount) return '<span class="pill warn"><i></i>Ouvert, pas lancé</span>';
    return '<span class="pill"><i></i>Pas encore ouvert</span>';
  }

  function paintLinks() {
    const box = $('#links');
    const cur = state.current;
    if (!box || !cur) return;
    if (!cur.links.length) {
      box.innerHTML = `
        <div class="panel" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px">
          <p class="muted" style="margin:0;max-width:60ch">Aucun lien pour l’instant. Créez-en un par client : chacun a son adresse personnelle, son message et ses statistiques de visionnage.</p>
          <button class="btn btn-red" type="button" data-act="new-link">${ICON.plus} Créer un lien</button>
        </div>`;
      return;
    }
    box.innerHTML = cur.links.map((l) => {
      const expired = l.expiresAt && l.expiresAt < Date.now();
      const pct = Math.round((l.bestCoverage || 0) * 100);
      const seen = l.lastSeen ? `vue ${ago(l.lastSeen)}` : l.lastOpenAt ? `ouvert ${ago(l.lastOpenAt)}` : '';
      return `
        <div class="link-row ${!l.active || expired ? 'off' : ''}">
          <div class="lr-main">
            <b>${esc(l.client)}</b>
            <span>${l.recipient ? `${esc(l.recipient)} · ` : ''}créé le ${shortDate(l.createdAt)}</span>
          </div>
          <div>
            ${linkStatus(l)}
            ${pct > 0 && pct < 90 && l.active && !expired ? `<div class="bar progress-mini"><i style="width:${pct}%"></i></div>` : ''}
          </div>
          <div class="lr-meta">
            ${plural(l.openCount, 'ouverture', 'ouvertures')}${seen ? ` · ${seen}` : ''}<br>
            ${l.expiresAt ? `${expired ? 'Expiré' : 'Expire'} le ${shortDate(l.expiresAt)}` : 'Sans expiration'}${l.allowDownload ? ' · téléchargement autorisé' : ''}
          </div>
          <div class="lr-actions">
            <button class="mini" type="button" data-act="copy-link" data-id="${l.id}">${ICON.copy} Copier</button>
            <a class="mini" href="${esc(l.url)}" target="_blank" rel="noopener">${ICON.eye} Aperçu</a>
            <button class="mini" type="button" data-act="edit-link" data-id="${l.id}">Modifier</button>
            <button class="mini" type="button" data-act="toggle-link" data-id="${l.id}">${l.active ? 'Désactiver' : 'Réactiver'}</button>
            <button class="mini danger" type="button" data-act="delete-link" data-id="${l.id}">Supprimer</button>
          </div>
        </div>`;
    }).join('');
  }

  function endOfDay(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59).getTime();
  }
  const toDateInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  function linkForm(video, link) {
    const card = openModal(`
      <p class="eyebrow">${link ? 'Modifier le lien' : 'Nouveau lien client'}</p>
      <h2>${esc(video.title)}</h2>
      <form class="form" id="linkForm">
        <div class="two">
          <label class="field"><span>Client *</span><input type="text" name="client" required maxlength="160" placeholder="Maison Martin" value="${esc(link?.client || '')}"></label>
          <label class="field"><span>Destinataire</span><input type="text" name="recipient" maxlength="160" placeholder="Claire Dupont" value="${esc(link?.recipient || '')}"></label>
        </div>
        <label class="field"><span>Message personnel <em>(facultatif)</em></span>
          <textarea name="message" maxlength="2000" placeholder="Voici le showreel dont nous avons parlé…">${esc(link?.message || '')}</textarea>
          <small>Affiché sous la vidéo, précédé de « Bonjour [destinataire], » et suivi de votre signature.</small>
        </label>
        <div class="two">
          <label class="field"><span>Expiration</span>
            <select name="expiry">
              <option value="">Jamais</option>
              <option value="7">Dans 7 jours</option>
              <option value="30">Dans 30 jours</option>
              <option value="90">Dans 90 jours</option>
              <option value="date">À une date précise</option>
            </select>
          </label>
          <label class="field" id="dateField" hidden><span>Date</span><input type="date" name="date"></label>
        </div>
        <label class="switch"><input type="checkbox" name="allowDownload" ${link?.allowDownload ? 'checked' : ''}><i></i><span>Autoriser le téléchargement<small>Le client pourra enregistrer le fichier original.</small></span></label>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-close>Annuler</button>
          <button class="btn btn-red" type="submit">${link ? 'Enregistrer' : 'Créer le lien'} <span class="arrow">→</span></button>
        </div>
      </form>`);
    const form = $('#linkForm', card);
    const sel = form.elements.expiry;
    const dateField = $('#dateField', card);
    const today = toDateInput(Date.now());
    form.elements.date.min = today;
    if (link?.expiresAt) { sel.value = 'date'; form.elements.date.value = toDateInput(link.expiresAt); dateField.hidden = false; }
    sel.addEventListener('change', () => {
      dateField.hidden = sel.value !== 'date';
      if (sel.value === 'date' && !form.elements.date.value) form.elements.date.value = toDateInput(Date.now() + 14 * 864e5);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      let expiresAt = null;
      if (sel.value === 'date') {
        if (!f.get('date')) return toast('Choisissez une date d’expiration.', true);
        expiresAt = endOfDay(f.get('date'));
      } else if (sel.value) expiresAt = Date.now() + Number(sel.value) * 864e5;
      const payload = {
        client: f.get('client'),
        recipient: f.get('recipient'),
        message: f.get('message'),
        expiresAt,
        allowDownload: !!f.get('allowDownload'),
      };
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      try {
        if (link) {
          const { link: updated } = await api(`links/${link.id}`, { method: 'PATCH', json: payload });
          state.current.links = state.current.links.map((x) => (x.id === updated.id ? updated : x));
          closeModal();
          paintLinks();
          toast('Lien mis à jour.');
        } else {
          const { link: created } = await api('links', { method: 'POST', json: { ...payload, videoId: video.id } });
          state.current.links.unshift(created);
          paintLinks();
          showLinkReady(video, created);
        }
      } catch (err) {
        btn.disabled = false;
        if (!(err instanceof AuthError)) toast(err.message, true);
      }
    });
  }

  async function mailText(video, link) {
    const s = await getSettings().catch(() => ({}));
    const lines = [
      link.recipient ? `Bonjour ${link.recipient},` : 'Bonjour,',
      '',
      `Voici le lien pour visionner « ${video.title} » :`,
      fullUrl(link.url),
      '',
      link.expiresAt ? `Ce lien vous est personnel et reste valable jusqu’au ${longDate(link.expiresAt)}.` : 'Ce lien vous est personnel.',
      '',
      'Bonne projection,',
      s.signature || 'L’équipe Anatole Studio',
    ];
    return lines.join('\n');
  }

  async function showLinkReady(video, link) {
    const text = await mailText(video, link);
    const card = openModal(`
      <p class="ready-badge">● Lien prêt</p>
      <h2>Pour ${esc(link.client)}</h2>
      <div class="copy-field">
        <input type="text" readonly value="${esc(fullUrl(link.url))}" aria-label="Adresse du lien">
        <button class="btn btn-red" type="button" data-copy="url">${ICON.copy} Copier</button>
      </div>
      <label class="field" style="margin-top:20px"><span>Message prêt à envoyer</span><textarea readonly rows="11" style="min-height:250px">${esc(text)}</textarea></label>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-copy="mail">Copier le message</button>
        <a class="btn btn-light" href="${esc(link.url)}" target="_blank" rel="noopener">Voir la page</a>
        <button class="btn btn-ghost" type="button" data-close>Fermer</button>
      </div>`);
    $('[data-copy="url"]', card).addEventListener('click', async () => toast((await copy(fullUrl(link.url))) ? 'Lien copié.' : 'Copie impossible : sélectionnez le lien à la main.', false));
    $('[data-copy="mail"]', card).addEventListener('click', async () => toast((await copy(text)) ? 'Message copié.' : 'Copie impossible.', false));
    $('input', card).addEventListener('focus', (e) => e.target.select());
  }

  async function setPoster(blob) {
    const cur = state.current;
    if (!blob || !cur?.video) return toast('Impossible de récupérer cette image.', true);
    try {
      const r = await api(`videos/${cur.video.id}/poster`, { method: 'PUT', body: blob, type: blob.type || 'image/jpeg' });
      cur.video.poster = r.poster;
      $('#nowPoster').style.backgroundImage = `url('${r.poster}')`;
      $('#adminVideo').poster = r.poster;
      toast('Vignette mise à jour.');
    } catch (err) { if (!(err instanceof AuthError)) toast(err.message, true); }
  }
  $('#posterPick').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) await setPoster(f);
  });

  // ============================================================= ACTIVITÉ
  async function renderActivity(id) {
    setTab('activity');
    state.current = { page: 'activity' };
    view.innerHTML = loading();
    const { totals: t = {}, views } = await api('activity');
    if (stale(id)) return;
    view.innerHTML = `
      <div class="page-head"><div><p class="eyebrow">Suivi</p><h1 class="display">Activité</h1></div></div>
      <div class="kpis">
        <div class="kpi"><b>${t.views || 0}</b><span>Visionnages</span></div>
        <div class="kpi"><b>${t.views_7d || 0}</b><span>Ces 7 derniers jours</span></div>
        <div class="kpi"><b>${t.active_links || 0}</b><span>Liens actifs</span></div>
        <div class="kpi"><b>${t.videos || 0}</b><span>Vidéos en ligne</span></div>
      </div>
      ${views.length ? `<div class="feed">${views.map((w) => {
        const pct = Math.round((w.coverage || 0) * 100);
        const place = [w.device, country(w.country)].filter(Boolean).join(' · ');
        return `
          <div class="feed-row">
            <span class="when">${ago(w.lastAt)}</span>
            <div><b>${esc(w.client)}</b><small>${esc(w.recipient || '')}</small></div>
            <div><a href="#/video/${w.videoId}">${esc(w.title)}</a><small>${w.watched >= 1 ? `${humanDuration(w.watched)} regardées` : 'page ouverte, vidéo non lancée'}</small></div>
            <div class="prog"><span class="pct">${pct} %</span><div class="bar" style="margin-top:6px"><i style="width:${pct}%"></i></div></div>
            <div class="dev">${esc(place)}</div>
          </div>`;
      }).join('')}</div>` : '<div class="panel muted">Aucun visionnage pour l’instant. Dès qu’un client ouvre son lien, sa visite apparaît ici.</div>'}`;
  }

  // ============================================================= RÉGLAGES
  async function renderSettings(id) {
    setTab('settings');
    state.current = { page: 'settings' };
    view.innerHTML = loading();
    const s = await getSettings(true);
    if (stale(id)) return;
    view.innerHTML = `
      <div class="page-head"><div><p class="eyebrow">Configuration</p><h1 class="display">Réglages</h1></div></div>
      <div class="settings">
        <form class="panel form" id="settingsForm">
          <h2>Pages clients</h2>
          <label class="field"><span>E-mail de contact</span><input type="email" name="contact_email" placeholder="projets@studio-anatole.com" value="${esc(s.contact_email || '')}"><small>Active le bouton « Nous écrire » sous chaque vidéo et sur l’écran de fin.</small></label>
          <label class="field"><span>Site web</span><input type="text" name="website" placeholder="https://www.studio-anatole.com" value="${esc(s.website || '')}"><small>Lien du logo, en haut des pages clients.</small></label>
          <label class="field"><span>Signature</span><input type="text" name="signature" placeholder="L’équipe Anatole Studio" value="${esc(s.signature || '')}"><small>Sous les messages personnels et dans le message prêt à envoyer.</small></label>
          <div class="row"><button class="btn btn-light" type="submit">Enregistrer</button></div>
        </form>
        <aside class="panel tips">
          <h3>Bien exporter vos vidéos</h3>
          <ul>
            <li>Format <code>MP4</code>, codec vidéo <code>H.264</code>, son <code>AAC</code> : lisible partout, y compris sur iPhone.</li>
            <li>1080p à 10–15 Mb/s donne une très belle image pour un poids raisonnable (environ 100 Mo par minute).</li>
            <li>Cochez « Optimiser pour le Web » (ou <em>Fast Start</em>) dans votre logiciel d’export : la lecture démarre plus vite.</li>
            <li>Les fichiers ProRes ou MOV non compressés ne sont pas lisibles dans un navigateur.</li>
            <li>La vignette est prise automatiquement à 20 % de la vidéo. Vous pouvez la changer dans la fiche de chaque vidéo.</li>
          </ul>
        </aside>
      </div>`;
    $('#settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const r = await api('settings', { method: 'PUT', json: Object.fromEntries(f.entries()) });
        state.settings = r.settings;
        e.target.elements.website.value = r.settings.website || '';
        toast('Réglages enregistrés.');
      } catch (err) { if (!(err instanceof AuthError)) toast(err.message, true); }
    });
  }

  // ============================================================== actions
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const cur = state.current || {};
    const linkOf = () => (cur.links || []).find((l) => l.id === el.dataset.id);
    try {
      if (act === 'pick') $('#filePick').click();
      else if (act === 'cancel') { const job = state.jobs.get(el.dataset.job); if (job) cancelJob(job); }
      else if (act === 'retry') {
        const job = state.jobs.get(el.dataset.job);
        if (job) { state.jobs.delete(job.key); startUpload(job.file); }
      } else if (act === 'delete-broken') {
        if (!(await confirmBox({ title: 'Supprimer cet envoi ?', text: 'Le fichier incomplet sera supprimé.', ok: 'Supprimer', danger: true }))) return;
        await api(`videos/${el.dataset.id}`, { method: 'DELETE' });
        route();
      } else if (act === 'new-link') linkForm(cur.video);
      else if (act === 'edit-link') linkForm(cur.video, linkOf());
      else if (act === 'copy-link') {
        const l = linkOf();
        toast((await copy(fullUrl(l.url))) ? `Lien de ${l.client} copié.` : 'Copie impossible.');
      } else if (act === 'toggle-link') {
        const l = linkOf();
        const { link } = await api(`links/${l.id}`, { method: 'PATCH', json: { active: !l.active } });
        cur.links = cur.links.map((x) => (x.id === link.id ? link : x));
        paintLinks();
        toast(link.active ? 'Lien réactivé.' : 'Lien désactivé : il ne fonctionne plus.');
      } else if (act === 'delete-link') {
        const l = linkOf();
        if (!(await confirmBox({ title: `Supprimer le lien de ${l.client} ?`, text: 'Le lien cessera de fonctionner et ses statistiques seront effacées.', ok: 'Supprimer', danger: true }))) return;
        await api(`links/${l.id}`, { method: 'DELETE' });
        cur.links = cur.links.filter((x) => x.id !== l.id);
        paintLinks();
        toast('Lien supprimé.');
      } else if (act === 'delete-video') {
        if (!(await confirmBox({ title: `Supprimer « ${cur.video.title} » ?`, text: 'La vidéo et tous ses liens seront supprimés définitivement. Cette action est irréversible.', ok: 'Supprimer définitivement', danger: true }))) return;
        await api(`videos/${cur.video.id}`, { method: 'DELETE' });
        state.videos = state.videos.filter((v) => v.id !== cur.video.id);
        toast('Vidéo supprimée.');
        location.hash = '#/';
      } else if (act === 'use-frame') {
        const v = $('#adminVideo');
        if (!v.videoWidth) return toast('Lancez ou avancez la vidéo jusqu’à l’image voulue.', true);
        await setPoster(await drawFrame(v));
      } else if (act === 'pick-poster') $('#posterPick').click();
    } catch (err) {
      if (!(err instanceof AuthError)) toast(err.message, true);
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.drop')) { e.preventDefault(); $('#filePick').click(); }
  });

  // ============================================================== départ
  (async () => {
    try {
      const r = await fetch('/api/admin/session');
      if (r.ok) return showApp();
      const j = await r.json().catch(() => ({}));
      showLogin(j.configured === false ? 'Configuration incomplète : ajoutez ADMIN_PASSWORD et SESSION_SECRET dans Cloudflare.' : '');
    } catch {
      showLogin('Connexion impossible. Rechargez la page.');
    }
  })();
})();
