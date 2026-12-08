// Anatole Studio · page de projection client : lecteur sur mesure et suivi de visionnage
(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const app = $('#app');
  const token = (location.pathname.match(/^\/v\/([a-z0-9]+)/) || [])[1];

  const ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.6v14.8a1 1 0 0 0 1.52.85l12.1-7.4a1 1 0 0 0 0-1.7L8.52 3.75A1 1 0 0 0 7 4.6Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>',
    vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.4a8 8 0 0 1 0 11.2"/></svg>',
    muted: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5m0-5-5 5"/></svg>',
    fs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    fsExit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg>',
  };
  const EQ = '<div class="eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>';
  const ARROW = '<span class="arrow" aria-hidden="true">→</span>';

  // ------------------------------------------------------------ formats
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  function clock(t) {
    t = Math.max(0, Math.floor(t || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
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
  const longDate = (ms) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));
  const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.max(1, Math.round(b / 1e6))} Mo`);
  function quality(w, h) {
    if (!w || !h) return null;
    const p = Math.min(w, h);
    const label = p >= 2160 ? '4K UHD' : p >= 1440 ? 'QHD 1440p' : p >= 1080 ? 'Full HD' : p >= 720 ? 'HD 720p' : `${p}p`;
    return `${w} × ${h} · ${label}`;
  }
  const mailto = (email, subject) => `mailto:${email}?subject=${encodeURIComponent(subject)}`;

  // ------------------------------------------------------------ démarrage
  async function init() {
    if (!token) return renderState('missing', {});
    let data;
    try {
      const res = await fetch(`/api/v/${token}`, { cache: 'no-store' });
      data = await res.json();
    } catch {
      return renderState('network', {});
    }
    if (!data || data.state !== 'ok') return renderState(data?.state || 'missing', data || {});
    render(data);
  }

  const STATES = {
    missing: ['Lien introuvable', 'Ce lien n’existe pas ou a été mal copié. Vérifiez l’adresse reçue, ou écrivez-nous pour en recevoir un nouveau.'],
    expired: ['Ce lien a expiré', 'Pour des raisons de confidentialité, ce lien de projection était valable pour une durée limitée. Écrivez-nous et nous vous en renverrons un.'],
    disabled: ['Lien désactivé', 'Ce lien de projection n’est plus actif. Écrivez-nous pour y accéder à nouveau.'],
    unavailable: ['Bientôt disponible', 'La vidéo est en cours de mise en ligne. Réessayez dans quelques minutes.'],
    network: ['Connexion interrompue', 'Impossible de charger la projection. Vérifiez votre connexion, puis rechargez la page.'],
  };

  function renderState(state, data) {
    const [title, lead] = STATES[state] || STATES.missing;
    const s = data.settings || {};
    document.title = `${title} · Anatole Studio`;
    setBrandLink(s.website);
    const actions = [];
    if (state === 'network' || state === 'unavailable') actions.push(`<button class="btn btn-red" onclick="location.reload()">Recharger ${ARROW}</button>`);
    if (s.contactEmail) actions.push(`<a class="btn ${actions.length ? 'btn-ghost' : 'btn-red'}" href="${esc(mailto(s.contactEmail, 'Demande de lien de projection'))}">Nous écrire ${ARROW}</a>`);
    if (s.website) actions.push(`<a class="btn btn-ghost" href="${esc(s.website)}" target="_blank" rel="noopener">Découvrir le studio ${ARROW}</a>`);
    app.innerHTML = `
      <section class="state">
        <p class="eyebrow reveal">Projection privée</p>
        <h1 class="display reveal d1">${esc(title)}</h1>
        <p class="lead reveal d2">${esc(lead)}</p>
        ${actions.length ? `<div class="actions reveal d3">${actions.join('')}</div>` : ''}
      </section>`;
    $('#footNote').textContent = 'Anatole Studio · Salle de projection';
  }

  function setBrandLink(website) {
    const a = $('#brandLink');
    if (website) a.href = website;
    else a.removeAttribute('href');
  }

  // ------------------------------------------------------------ page
  function render(d) {
    const v = d.video;
    const s = d.settings || {};
    document.title = `${v.title} · Anatole Studio`;
    setBrandLink(s.website);

    $('#topMeta').innerHTML = `
      <p class="eyebrow">Projection privée</p>
      <p class="for"><span>Pour</span> ${esc(d.client)}</p>`;

    if (v.poster) {
      const amb = $('#ambient');
      const img = new Image();
      img.onload = () => { amb.style.backgroundImage = `url("${v.poster}")`; amb.classList.add('on'); };
      img.src = v.poster;
    }

    const facts = [];
    if (v.duration) facts.push(['Durée', humanDuration(v.duration)]);
    const q = quality(v.width, v.height);
    if (q) facts.push(['Format', q]);
    if (d.expiresAt) facts.push(['Lien valable', `jusqu’au ${longDate(d.expiresAt)}`]);
    if (d.allowDownload && v.size) facts.push(['Fichier', size(v.size)]);

    const actions = [];
    if (s.contactEmail) actions.push(`<a class="btn btn-red" href="${esc(mailto(s.contactEmail, `À propos de « ${v.title} »`))}">Nous écrire ${ARROW}</a>`);
    if (d.allowDownload) actions.push(`<a class="btn btn-light" href="${esc(v.src)}?dl=1" download>${ICON.down} Télécharger</a>`);

    let note = '';
    if (d.message) {
      note = `
        <article class="note reveal d3">
          <p class="eyebrow">Un mot du studio</p>
          ${d.recipient ? `<p class="hello">Bonjour ${esc(d.recipient)},</p>` : ''}
          <p class="body">${esc(d.message)}</p>
          ${s.signature ? `<p class="sig">${esc(s.signature)}</p>` : ''}
        </article>`;
    } else if (v.description) {
      note = `
        <article class="note reveal d3">
          <p class="eyebrow">À propos</p>
          <p class="body">${esc(v.description)}</p>
        </article>`;
    }

    app.innerHTML = `
      <section class="hero">
        <p class="eyebrow reveal">${esc(v.project || 'Projection privée')}</p>
        <h1 class="display reveal d1">${esc(v.title)}</h1>
      </section>
      <section class="stage reveal d2"><div class="player is-idle" id="player" tabindex="0" aria-label="Lecteur vidéo"></div></section>
      <section class="details ${note ? '' : 'single'}">
        ${note}
        ${(facts.length || actions.length) ? `
        <aside class="facts reveal d3">
          ${facts.length ? `<dl>${facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>` : ''}
          ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
        </aside>` : ''}
      </section>`;

    if (d.preview) {
      const pill = document.createElement('div');
      pill.className = 'preview-pill';
      pill.innerHTML = '<i></i> Aperçu studio : vos visites ne sont pas comptées';
      document.body.appendChild(pill);
    }

    const tracker = d.preview ? null : createTracker(v.duration);
    createPlayer($('#player'), {
      src: v.src,
      poster: v.poster,
      duration: v.duration,
      title: v.title,
      contact: s.contactEmail ? mailto(s.contactEmail, `À propos de « ${v.title} »`) : null,
      tracker,
    });
    if (tracker) tracker.open();
  }

  // ------------------------------------------------------------ suivi
  function createTracker(knownDuration) {
    const url = `/api/v/${token}/ping`;
    let viewId = null;
    let duration = knownDuration || 0;
    let buckets = null;
    let bucketSize = 1;
    let seen = 0;
    let watched = 0;
    let completed = false;
    let dirty = false;
    let lastT = null;

    function setup(dur) {
      if (buckets || !dur) return;
      duration = dur;
      bucketSize = Math.max(1, dur / 600);
      buckets = new Uint8Array(Math.ceil(dur / bucketSize));
    }
    function mark(from, to) {
      if (!buckets) return;
      const a = Math.max(0, Math.floor(from / bucketSize));
      const b = Math.min(buckets.length - 1, Math.floor(to / bucketSize));
      for (let i = a; i <= b; i++) if (!buckets[i]) { buckets[i] = 1; seen++; }
    }
    const coverage = () => (buckets ? Math.min(1, seen / buckets.length) : 0);

    function send(useBeacon) {
      if (!viewId || !dirty) return;
      dirty = false;
      const payload = JSON.stringify({ viewId, watched: Math.round(watched * 10) / 10, coverage: Math.round(coverage() * 1000) / 1000, completed });
      if (useBeacon && navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([payload], { type: 'text/plain' }));
      } else {
        fetch(url, { method: 'POST', body: payload, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => { dirty = true; });
      }
    }

    setInterval(() => send(false), 10000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(true); });
    window.addEventListener('pagehide', () => send(true));

    return {
      async open() {
        try {
          const r = await fetch(`/api/v/${token}/open`, { method: 'POST' });
          const j = await r.json();
          viewId = j.viewId || null;
          if (dirty) send(false);
        } catch {}
      },
      duration: setup,
      tick(t, playing) {
        if (!playing) { lastT = t; return; }
        if (lastT !== null && t > lastT && t - lastT < 2.5) {
          watched += t - lastT;
          mark(lastT, t);
          dirty = true;
        }
        lastT = t;
        if (!completed && coverage() >= 0.9) { completed = true; dirty = true; }
      },
      jump(t) { lastT = t; },
      ended() { completed = true; dirty = true; send(false); },
      flush() { send(false); },
    };
  }

  // ------------------------------------------------------------ lecteur
  function createPlayer(root, opts) {
    root.innerHTML = `
      <video playsinline webkit-playsinline preload="metadata" controlslist="nodownload noplaybackrate" disablepictureinpicture></video>
      <div class="p-shade"></div>
      <button class="p-big" type="button" aria-label="Lire la vidéo">${ICON.play}</button>
      <div class="p-badge">${opts.duration ? `<span class="chip">${clock(opts.duration)}</span>` : ''}</div>
      <div class="p-loader">${EQ}</div>
      <div class="p-end">
        <img src="/assets/icon.svg" alt="">
        <p class="eyebrow">Merci de votre attention</p>
        <h3 class="display">${esc(opts.title)}</h3>
        <div class="end-actions">
          <button class="btn btn-light p-replay" type="button">${ICON.replay} Revoir</button>
          ${opts.contact ? `<a class="btn btn-red" href="${esc(opts.contact)}">Nous écrire ${ARROW}</a>` : ''}
        </div>
      </div>
      <div class="p-controls">
        <div class="p-progress" role="slider" aria-label="Position dans la vidéo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="-1">
          <div class="p-rail"><div class="p-buf"></div><div class="p-hover"></div><div class="p-fill"></div><div class="p-knob"></div></div>
          <div class="p-tip">0:00</div>
        </div>
        <div class="p-row">
          <button class="p-btn p-play" type="button" aria-label="Lecture / pause"><span class="i-play">${ICON.play}</span><span class="i-pause">${ICON.pause}</span></button>
          <div class="p-vol">
            <button class="p-btn p-mute" type="button" aria-label="Couper / remettre le son"><span class="i-vol">${ICON.vol}</span><span class="i-muted">${ICON.muted}</span></button>
            <input class="p-volrange" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume">
          </div>
          <div class="p-time"><span class="cur">0:00</span><span class="sep">/</span><span class="dur">${clock(opts.duration)}</span></div>
          <div class="p-spacer"></div>
          <img class="p-mark" src="/assets/icon.svg" alt="">
          <button class="p-btn p-fs" type="button" aria-label="Plein écran"><span class="i-enter">${ICON.fs}</span><span class="i-exit">${ICON.fsExit}</span></button>
        </div>
      </div>`;

    const video = $('video', root);
    const progress = $('.p-progress', root);
    const fill = $('.p-fill', root);
    const buf = $('.p-buf', root);
    const knob = $('.p-knob', root);
    const hover = $('.p-hover', root);
    const tip = $('.p-tip', root);
    const cur = $('.cur', root);
    const durEl = $('.dur', root);
    const volRange = $('.p-volrange', root);
    const tracker = opts.tracker;

    if (opts.poster) video.poster = opts.poster;
    video.src = opts.src;

    const cls = (name, on) => root.classList.toggle(name, !!on);
    const duration = () => (Number.isFinite(video.duration) && video.duration > 0 ? video.duration : opts.duration || 0);
    let dragging = false;
    let uiTimer = null;
    let started = false;

    function showUI() {
      cls('ui', true);
      cls('hide-cursor', false);
      clearTimeout(uiTimer);
      if (!video.paused) {
        uiTimer = setTimeout(() => {
          if (!video.paused && !dragging) { cls('ui', false); if (isFs()) cls('hide-cursor', true); }
        }, 2600);
      }
    }

    function play() {
      if (!started) { started = true; cls('is-idle', false); cls('is-waiting', true); }
      // Le gros bouton disparaît : on rend le focus au lecteur pour que la barre d'espace marche
      if (document.activeElement && document.activeElement.closest('.p-big, .p-replay')) root.focus({ preventScroll: true });
      const p = video.play();
      if (p && p.catch) p.catch(() => { cls('is-waiting', false); cls('is-paused', true); });
    }
    const toggle = () => (video.paused || video.ended ? play() : video.pause());

    function paint(t) {
      const d = duration();
      const r = d ? Math.min(1, Math.max(0, t / d)) : 0;
      fill.style.width = `${r * 100}%`;
      knob.style.left = `${r * 100}%`;
      cur.textContent = clock(t);
      progress.setAttribute('aria-valuenow', String(Math.round(r * 100)));
    }
    function paintBuffer() {
      const d = duration();
      if (!d || !video.buffered.length) return;
      let end = 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime + 0.5) end = Math.max(end, video.buffered.end(i));
      }
      buf.style.width = `${Math.min(100, (end / d) * 100)}%`;
    }

    // Événements vidéo
    video.addEventListener('loadedmetadata', () => {
      durEl.textContent = clock(duration());
      if (tracker) tracker.duration(duration());
    });
    video.addEventListener('play', () => { cls('is-playing', true); cls('is-paused', false); cls('is-ended', false); showUI(); });
    video.addEventListener('pause', () => {
      cls('is-playing', false);
      if (!video.ended) cls('is-paused', true);
      showUI();
      if (tracker) tracker.flush();
    });
    video.addEventListener('waiting', () => cls('is-waiting', true));
    video.addEventListener('playing', () => cls('is-waiting', false));
    video.addEventListener('canplay', () => cls('is-waiting', false));
    video.addEventListener('seeking', () => { if (tracker) tracker.jump(null); });
    video.addEventListener('seeked', () => { if (tracker) tracker.jump(video.currentTime); });
    video.addEventListener('timeupdate', () => {
      if (!dragging) paint(video.currentTime);
      if (tracker) tracker.tick(video.currentTime, !video.paused && !video.seeking);
    });
    video.addEventListener('progress', paintBuffer);
    video.addEventListener('ended', () => {
      cls('is-ended', true);
      cls('is-playing', false);
      cls('is-paused', false);
      if (isFs()) exitFs();
      if (tracker) tracker.ended();
    });
    video.addEventListener('volumechange', () => {
      cls('is-muted', video.muted || video.volume === 0);
      const v = video.muted ? 0 : video.volume;
      volRange.value = String(v);
      volRange.style.setProperty('--v', `${v * 100}%`);
    });
    video.addEventListener('error', () => {
      cls('is-waiting', false);
      const box = document.createElement('div');
      box.className = 'p-end';
      box.style.opacity = '1';
      box.style.pointerEvents = 'auto';
      box.innerHTML = `<p class="eyebrow">Lecture impossible</p><h3 class="display">Un souci de connexion</h3><div class="end-actions"><button class="btn btn-light" type="button">Recharger la page</button></div>`;
      box.querySelector('button').onclick = () => location.reload();
      root.appendChild(box);
    });

    // Clic / toucher sur l'image
    let lastPointer = 'mouse';
    root.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; });
    root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showUI(); });
    root.addEventListener('click', (e) => {
      if (e.target.closest('.p-controls, .p-end, .p-big')) return;
      if (!started) return play();
      if (lastPointer !== 'mouse' && !root.classList.contains('ui')) return showUI();
      toggle();
      showUI();
    });
    root.addEventListener('dblclick', (e) => {
      if (e.target.closest('.p-controls, .p-end') || lastPointer !== 'mouse') return;
      toggleFs();
    });
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    $('.p-big', root).addEventListener('click', play);
    $('.p-play', root).addEventListener('click', toggle);
    $('.p-replay', root).addEventListener('click', () => { video.currentTime = 0; cls('is-ended', false); play(); });

    // Volume
    $('.p-mute', root).addEventListener('click', () => {
      if (video.muted || video.volume === 0) { video.muted = false; if (video.volume === 0) video.volume = 0.8; } else video.muted = true;
    });
    volRange.addEventListener('input', () => {
      const v = Number(volRange.value);
      video.volume = v;
      video.muted = v === 0;
    });

    // Barre de progression
    function ratioAt(clientX) {
      const r = progress.getBoundingClientRect();
      return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    }
    function preview(clientX) {
      const ratio = ratioAt(clientX);
      const w = progress.getBoundingClientRect().width;
      tip.textContent = clock(ratio * duration());
      tip.style.left = `${Math.min(w - 26, Math.max(26, ratio * w))}px`;
      hover.style.width = `${ratio * 100}%`;
      return ratio;
    }
    progress.addEventListener('pointerdown', (e) => {
      if (!duration()) return;
      dragging = true;
      progress.classList.add('dragging');
      progress.setPointerCapture(e.pointerId);
      paint(preview(e.clientX) * duration());
      e.preventDefault();
    });
    progress.addEventListener('pointermove', (e) => {
      const ratio = preview(e.clientX);
      if (dragging) paint(ratio * duration());
    });
    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      progress.classList.remove('dragging');
      const t = ratioAt(e.clientX) * duration();
      video.currentTime = t;
      if (video.ended || root.classList.contains('is-ended')) cls('is-ended', false);
      paint(t);
      showUI();
    };
    progress.addEventListener('pointerup', endDrag);
    progress.addEventListener('pointercancel', endDrag);

    // Plein écran
    const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    function exitFs() {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
    function toggleFs() {
      if (isFs()) return exitFs();
      if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
      else if (video.webkitEnterFullscreen) { if (!started) play(); video.webkitEnterFullscreen(); }
    }
    const onFs = () => { cls('is-fs', isFs()); if (!isFs()) cls('hide-cursor', false); };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    $('.p-fs', root).addEventListener('click', toggleFs);

    // Clavier
    document.addEventListener('keydown', (e) => {
      const k = e.key;
      if (e.target.closest('input, textarea, select, a') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest('button') && (k === ' ' || k === 'Enter')) return;
      const d = duration();
      if (k === ' ' || k === 'k' || k === 'K') { e.preventDefault(); if (!started) play(); else toggle(); }
      else if (k === 'ArrowRight' && d) { e.preventDefault(); video.currentTime = Math.min(d, video.currentTime + 5); }
      else if (k === 'ArrowLeft' && d) { e.preventDefault(); video.currentTime = Math.max(0, video.currentTime - 5); }
      else if (k === 'ArrowUp') { e.preventDefault(); video.muted = false; video.volume = Math.min(1, video.volume + 0.1); }
      else if (k === 'ArrowDown') { e.preventDefault(); video.volume = Math.max(0, video.volume - 0.1); }
      else if (k === 'f' || k === 'F') { e.preventDefault(); toggleFs(); }
      else if (k === 'm' || k === 'M') { e.preventDefault(); video.muted = !video.muted; }
      else return;
      if (started) showUI();
    });

    return video;
  }

  init();
})();
