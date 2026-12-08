// Lien personnel d'un client : sert la page de projection (public/watch.html).
// Ajoute aussi un aperçu (titre + vignette) pour les messageries qui affichent les liens
// (WhatsApp, iMessage, Slack, Teams…). Le code du lien est lu par la page dans l'adresse.

const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

async function linkPreview(env, token) {
  if (!env.DB || !/^[a-z0-9]{6,40}$/.test(token || '')) return null;
  try {
    const row = await env.DB.prepare(
      `SELECT l.client, l.active, l.expires_at, v.title, v.poster_key, v.status, v.updated_at
         FROM links l JOIN videos v ON v.id = l.video_id WHERE l.token = ?`,
    ).bind(token).first();
    if (!row || !row.active || row.status !== 'ready') return null;
    if (row.expires_at && row.expires_at < Date.now()) return null;
    return row;
  } catch {
    return null; // base pas encore initialisée : la page s'affiche quand même
  }
}

export async function onRequestGet({ request, env, params }) {
  const page = await env.ASSETS.fetch(new URL('/watch', request.url));
  let res = new Response(page.body, page);

  const info = await linkPreview(env, params.token);
  if (info) {
    const origin = new URL(request.url).origin;
    const title = `${info.title} · Anatole Studio`;
    const description = `Projection privée pour ${info.client}`;
    const tags = [
      `<meta property="og:type" content="video.other">`,
      `<meta property="og:site_name" content="Anatole Studio">`,
      `<meta property="og:title" content="${escAttr(title)}">`,
      `<meta property="og:description" content="${escAttr(description)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ];
    if (info.poster_key) {
      tags.push(`<meta property="og:image" content="${escAttr(`${origin}/api/v/${params.token}/poster?v=${info.updated_at}`)}">`);
    }
    res = new HTMLRewriter()
      .on('title', { element(el) { el.setInnerContent(title); } })
      .on('head', { element(el) { el.append(tags.join(''), { html: true }); } })
      .transform(res);
  }

  res.headers.set('cache-control', 'no-store');
  res.headers.set('x-robots-tag', 'noindex, nofollow');
  res.headers.set('referrer-policy', 'no-referrer');
  res.headers.set('x-frame-options', 'SAMEORIGIN');
  return res;
}
