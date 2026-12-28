// The card chat apps show for an invite link (api/card.js): which links get one, what it says,
// and that the game's own page comes back with only those tags changed.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { barePage, cardText, linkOf, withCard } from '../api/card.js';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const routes = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).routes as
  { src: string; dest: string; has: { type: string; key: string; value?: string }[] }[];
const q = (s: string) => new URLSearchParams(s);
const meta = (html: string, attr: string, name: string) => new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`).exec(html)?.[1];

describe('which links get a card', () => {
  it('a table, a night, a tournament', () => {
    expect(linkOf(q('sala=ksnp'))).toEqual({ kind: 'table', key: 'sala', code: 'KSNP' });
    expect(linkOf(q('noche=qwerty'))).toEqual({ kind: 'night', key: 'noche', code: 'QWERTY' });
    expect(linkOf(q('torneo=parej'))).toEqual({ kind: 'tournament', key: 'torneo', code: 'PAREJ' });
  });

  it('nothing malformed', () => {
    for (const bad of ['', 'sala=', 'sala=ABC', 'sala=<b>x', 'noche=ABC1EF', 'noche=ABCDEFG', 'torneo=A', 'tab=tables', 'sala=AB"D']) {
      expect(linkOf(q(bad))).toBeNull();
    }
  });
});

describe('what the card says', () => {
  it('a free table, by its host', () => {
    expect(cardText('table', { host: 'Yokasta', mode: '2v2', stake: 0, target: 200, ruleset: 'traditional' })).toEqual({
      title: 'Yokasta te invita a jugar dominó',
      description: '2 vs 2 · Gratis · a 200 puntos. Toca para sentarte en la mesa.',
    });
  });

  it('a chip table, an Arcade table', () => {
    expect(cardText('table', { host: 'Robert', mode: '1v1', stake: 25000, target: 100 }).description)
      .toBe('1 vs 1 · 25,000 fichas · a 100 puntos. Toca para sentarte en la mesa.');
    expect(cardText('table', { host: 'Robert', mode: '2v2', stake: 0, target: 100, ruleset: 'arcade' }).description)
      .toBe('Arcade · Gratis. Toca para sentarte en la mesa.');
  });

  it('a night: its name, never its hour (the reader may be in another time zone)', () => {
    const card = cardText('night', { host: 'Yokasta', name: 'Viernes de dominó', mode: '2v2', startsAt: 1_800_000_000_000 });
    expect(card).toEqual({ title: 'Yokasta te invita a una noche de dominó', description: 'Viernes de dominó · 2 vs 2 · Gratis. Toca para apuntarte.' });
    expect(card.description).not.toMatch(/\d{1,2}:\d{2}/);
  });

  it('still a card when the server could not say', () => {
    expect(cardText('table', null)).toEqual({ title: 'Te invitan a jugar dominó', description: 'Toca para sentarte en la mesa.' });
    expect(cardText('night', null).title).toBe('Te invitan a una noche de dominó');
    expect(cardText('tournament', null).title).toBe('Te invitan a un torneo de dominó');
  });

  it('a long or broken-up name is trimmed to one line', () => {
    const card = cardText('table', { host: `  Maxi\n\tmiliano ${'x'.repeat(80)}`, mode: '2v2', stake: 0 });
    expect(card.title).not.toMatch(/[\n\t]/);
    expect(card.title.length).toBeLessThan(70);
  });
});

describe("the game's page with the card in it", () => {
  const card = { title: 'Yokasta te invita a jugar dominó', description: '2 vs 2 · Gratis. Toca para sentarte en la mesa.' };
  const out = withCard(page, card, 'https://capicua.fun/?sala=KSNP');

  it('the page carries the tags the card swaps', () => {
    for (const [attr, name] of [['property', 'og:title'], ['property', 'og:description'], ['property', 'og:url'], ['property', 'og:image'], ['name', 'twitter:card'], ['name', 'twitter:title'], ['name', 'description']]) {
      expect(meta(page, attr, name), name).toBeTruthy();
    }
    expect(meta(page, 'property', 'og:image')).toBe('https://capicua.fun/og.jpg');
  });

  it('title, description and address change', () => {
    expect(meta(out, 'property', 'og:title')).toBe(card.title);
    expect(meta(out, 'name', 'twitter:title')).toBe(card.title);
    expect(meta(out, 'property', 'og:description')).toBe(card.description);
    expect(meta(out, 'name', 'description')).toBe(card.description);
    expect(meta(out, 'property', 'og:url')).toBe('https://capicua.fun/?sala=KSNP');
    expect(out).toContain('<title>Yokasta te invita a jugar dominó · Capicúa</title>');
  });

  it('nothing else does: it is still the game', () => {
    expect(out).toContain('<div id="root"></div>');
    expect(out).toContain('<script type="module"');
    expect(meta(out, 'property', 'og:image')).toBe('https://capicua.fun/og.jpg');
    expect(out.split('\n').length).toBe(page.split('\n').length);
    expect((out.match(/property="og:title"/g) ?? []).length).toBe(1);
  });

  it('a name cannot break out of its tag', () => {
    const nasty = withCard(page, cardText('table', { host: '"><script>alert(1)</script>', mode: '2v2', stake: 0 }), 'https://capicua.fun/?sala=KSNP');
    expect(nasty).not.toContain('<script>alert(1)');
    expect(nasty).toContain('&quot;&gt;&lt;script&gt;');
    const dollars = withCard(page, { title: 'Gana $1 y $& más', description: 'x' }, 'https://capicua.fun/?sala=KSNP');
    expect(meta(dollars, 'property', 'og:title')).toBe('Gana $1 y $&amp; más');
  });

  it('a page without the tags gets them added', () => {
    const plain = '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>';
    const added = withCard(plain, card, 'https://capicua.fun/?sala=KSNP');
    expect(meta(added, 'property', 'og:title')).toBe(card.title);
    expect(added.indexOf('og:title')).toBeLessThan(added.indexOf('</head>'));
  });

  it('without the page: the card alone, and a way in that is not sent back here', () => {
    const bare = barePage(card, 'https://capicua.fun/?sala=KSNP', 'https://capicua.fun');
    expect(meta(bare, 'property', 'og:title')).toBe(card.title);
    expect(meta(bare, 'property', 'og:image')).toBe('https://capicua.fun/og.jpg');
    expect(bare).toContain('href="https://capicua.fun/index.html?sala=KSNP"');
  });
});

describe('who is sent to the card', () => {
  const robots = new RegExp(`^${routes[0].has.find((h) => h.type === 'header')!.value}$`);

  it('only the home page, with an invite in the address, asked by a link robot', () => {
    expect(routes.map((r) => r.has.find((h) => h.type === 'query')!.key).sort()).toEqual(['noche', 'sala', 'torneo']);
    for (const r of routes) {
      expect(r.src).toBe('^/$');
      expect(r.dest).toBe('/api/card');
      expect(r.has.find((h) => h.type === 'header')).toEqual({ type: 'header', key: 'user-agent', value: routes[0].has[1].value });
    }
  });

  it('chat apps and search robots, by the names they give', () => {
    for (const ua of ['WhatsApp/2.23.20.0 A', 'WhatsApp/2.24.1 i', 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'facebookexternalhit/1.1 Facebot Twitterbot/1.0', 'TelegramBot (like TwitterBot)', 'Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0', 'Mozilla/5.0 (compatible; Discordbot/2.0)']) {
      expect(robots.test(ua), ua).toBe(true);
    }
  });

  it('never a person with a browser', () => {
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0',
      '',
    ]) {
      expect(robots.test(ua), ua).toBe(false);
    }
  });
});

describe('answering a link robot', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const ask = (path: string) => handler.fetch(new Request(`https://capicua.fun${path}`, { headers: { host: 'capicua.fun', 'user-agent': 'WhatsApp/2.23.20.0 A' } }));

  it("the game's page, with what the server says about the table", async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    const calls: { url: string; body?: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body as string | undefined });
      if (String(url).endsWith('/index.html')) return new Response(page);
      return Response.json({ code: 'KSNP', host: 'Yokasta', mode: '2v2', stake: 0, target: 200, ruleset: 'traditional', state: 'open' });
    });
    const res = await ask('/api/card?sala=ksnp');
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(meta(html, 'property', 'og:title')).toBe('Yokasta te invita a jugar dominó');
    expect(meta(html, 'property', 'og:url')).toBe('https://capicua.fun/?sala=KSNP');
    expect(html).toContain('<div id="root"></div>');
    expect(calls.find((c) => c.url === 'https://db.example/functions/v1/game')?.body).toBe(JSON.stringify({ action: 'invite_peek', code: 'KSNP' }));
  });

  it('a night asks the server about the night', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    let asked = '';
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/index.html')) return new Response(page);
      asked = init?.body as string;
      return Response.json({ code: 'QWERTY', name: 'Viernes de dominó', host: 'Yokasta', mode: '2v2', going: 5, cancelled: false, state: 'upcoming' });
    });
    const html = await (await ask('/api/card?noche=QWERTY')).text();
    expect(asked).toBe(JSON.stringify({ action: 'night_look', code: 'QWERTY' }));
    expect(meta(html, 'property', 'og:title')).toBe('Yokasta te invita a una noche de dominó');
  });

  it('everything down: still a card, never an error', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('fetch', async () => { throw new Error('down'); });
    const res = await ask('/api/card?torneo=PAREJ');
    expect(res.status).toBe(200);
    expect(meta(await res.text(), 'property', 'og:title')).toBe('Te invitan a un torneo de dominó');
  });

  it('the server says no such table: the plain invitation', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    vi.stubGlobal('fetch', async (url: string) => (String(url).endsWith('/index.html') ? new Response(page) : Response.json({ error: 'room_not_found' }, { status: 404 })));
    expect(meta(await (await ask('/api/card?sala=ZZZZ')).text(), 'property', 'og:title')).toBe('Te invitan a jugar dominó');
  });

  it('not an invite: off to the game', async () => {
    const res = await ask('/api/card');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://capicua.fun/');
  });
});
