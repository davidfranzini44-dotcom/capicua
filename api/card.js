// The card chat apps show for an invite link (WhatsApp, iMessage, Telegram…):
//   …/?sala=KSNP     → «Yokasta te invita a jugar dominó»
//   …/?noche=QWERTY  → «Yokasta te invita a una noche de dominó»
//   …/?torneo=PAREJ  → «Te invitan a un torneo de dominó»
// Only those apps' link robots are sent here (see vercel.json): people who open the link get the
// game itself, straight from the static site, exactly as before. The answer is the game's own page
// with the card's tags swapped in — so even a person who somehow lands here still gets the game.
//
// Plain JavaScript on purpose: nothing to compile, nothing imported, nothing that can fail a build.

export const SITE = 'https://capicua.fun';

const MODES = { '1v1': '1 vs 1', '2v2': '2 vs 2', ffa: 'Todos contra todos' };

/** Which link this is, with its code in the shape the game uses — or null when it isn't an invite at all. */
export function linkOf(params) {
  const sala = (params.get('sala') ?? '').trim().toUpperCase();
  if (/^[A-Z0-9]{4}$/.test(sala)) return { kind: 'table', key: 'sala', code: sala };
  const noche = (params.get('noche') ?? '').trim().toUpperCase();
  if (/^[A-Z]{6}$/.test(noche)) return { kind: 'night', key: 'noche', code: noche };
  const torneo = (params.get('torneo') ?? '').trim().toUpperCase();
  if (/^[A-Z0-9]{4,8}$/.test(torneo)) return { kind: 'tournament', key: 'torneo', code: torneo };
  return null;
}

/** A name as it may be shown: no line breaks, no runaway length. */
const clean = (s, max = 40) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The card's two lines. `peek`: what the server says the link leads to, or null when it couldn't say. */
export function cardText(kind, peek) {
  if (kind === 'night') {
    const host = clean(peek?.host);
    const name = clean(peek?.name);
    const mode = MODES[peek?.mode];
    return {
      title: host ? `${host} te invita a una noche de dominó` : 'Te invitan a una noche de dominó',
      description: `${[name, mode, 'Gratis'].filter(Boolean).join(' · ')}. Toca para apuntarte.`,
    };
  }
  if (kind === 'tournament') {
    return { title: 'Te invitan a un torneo de dominó', description: 'Eliminación directa en Capicúa. Toca para inscribirte.' };
  }
  const host = clean(peek?.host);
  const stake = Number(peek?.stake ?? 0);
  const facts = [
    peek?.ruleset === 'arcade' ? 'Arcade' : MODES[peek?.mode],
    peek ? (stake > 0 ? `${stake.toLocaleString('en-US')} fichas` : 'Gratis') : null,
    peek?.target && peek?.ruleset !== 'arcade' ? `a ${Number(peek.target)} puntos` : null,
  ].filter(Boolean);
  return {
    title: host ? `${host} te invita a jugar dominó` : 'Te invitan a jugar dominó',
    description: `${facts.length ? `${facts.join(' · ')}. ` : ''}Toca para sentarte en la mesa.`,
  };
}

/** Text → safe inside an HTML attribute or element. */
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One tag of the page's head with a new value; when the page doesn't carry it, it's added before </head>. */
function setTag(html, attr, name, content) {
  const tag = `<meta ${attr}="${name}" content="${esc(content)}" />`;
  const found = new RegExp(`<meta\\s+${attr}="${name}"\\s+content="[^"]*"\\s*/?>`, 'i');
  if (found.test(html)) return html.replace(found, () => tag);
  return html.replace(/<\/head>/i, () => `    ${tag}\n  </head>`);
}

/** The game's page with this card in its head. */
export function withCard(html, card, url) {
  let out = html;
  out = setTag(out, 'property', 'og:title', card.title);
  out = setTag(out, 'property', 'og:description', card.description);
  out = setTag(out, 'property', 'og:url', url);
  out = setTag(out, 'name', 'twitter:title', card.title);
  out = setTag(out, 'name', 'twitter:description', card.description);
  out = setTag(out, 'name', 'description', card.description);
  return out.replace(/<title>[^<]*<\/title>/i, () => `<title>${esc(card.title)} · Capicúa</title>`);
}

/** When the game's page can't be had: the card alone, and a way in for a person. */
export function barePage(card, url, origin) {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(card.title)} · Capicúa</title>
    <meta name="description" content="${esc(card.description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Capicúa" />
    <meta property="og:title" content="${esc(card.title)}" />
    <meta property="og:description" content="${esc(card.description)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:image" content="${origin}/og.jpg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body style="font-family: system-ui, sans-serif; text-align: center; padding: 48px 16px;">
    <h1>${esc(card.title)}</h1>
    <p>${esc(card.description)}</p>
    <p><a href="${esc(url.replace(/\/\?/, '/index.html?'))}">Abrir Capicúa</a></p>
  </body>
</html>
`;
}

const within = (ms) => AbortSignal.timeout(ms);

/** What the server says the link leads to (the one question it answers without an account). */
async function peek(link) {
  const base = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!base || !key || link.kind === 'tournament') return null;
  try {
    const res = await fetch(`${base}/functions/v1/game`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${key}` },
      body: JSON.stringify({ action: link.kind === 'night' ? 'night_look' : 'invite_peek', code: link.code }),
      signal: within(3500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' && !data.error ? data : null;
  } catch {
    return null;
  }
}

/** The game's page, as this deployment serves it (kept for as long as this copy of the function lives). */
let page = null;
async function gamePage(origin) {
  if (page) return page;
  try {
    const res = await fetch(`${origin}/index.html`, { headers: { 'user-agent': 'capicua-card' }, signal: within(4000) });
    const html = res.ok ? await res.text() : '';
    if (html.includes('id="root"')) page = html;
  } catch { /* the bare card, then */ }
  return page;
}

export default {
  async fetch(request) {
    const asked = new URL(request.url);
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? asked.host;
    const origin = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}` : SITE;
    const link = linkOf(asked.searchParams);
    // Not an invite (someone typed /api/card): the game.
    if (!link) return Response.redirect(`${origin}/`, 302);
    const url = `${origin}/?${link.key}=${link.code}`;
    let body;
    try {
      const [seen, html] = await Promise.all([peek(link), gamePage(origin)]);
      const card = cardText(link.kind, seen);
      body = html ? withCard(html, card, url) : barePage(card, url, origin);
    } catch {
      body = barePage(cardText(link.kind, null), url, origin);
    }
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
  },
};
