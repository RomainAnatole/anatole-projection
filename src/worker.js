// Point d'entrée Cloudflare Workers.
// Réutilise les mêmes fonctions que la version Pages (dossier functions/),
// et sert les fichiers du dossier public/ pour tout le reste.

import { onRequest as api } from '../functions/api/[[path]].js';
import { onRequestGet as viewerPage } from '../functions/v/[token].js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const path = url.pathname.slice('/api/'.length).split('/').filter(Boolean);
      return api({ request, env, params: { path }, waitUntil: (p) => ctx.waitUntil(p) });
    }

    const link = url.pathname.match(/^\/v\/([^/]+)\/?$/);
    if (link && (request.method === 'GET' || request.method === 'HEAD')) {
      return viewerPage({ request, env, params: { token: link[1] } });
    }

    return env.ASSETS.fetch(request);
  },
};
