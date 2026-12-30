/**
 * Does the public site show the published data? Read only.
 *
 * 1. The aggregate of WordPress must hold the published data, both past the page cache and as a visitor gets it.
 * 2. Every checked page, as a visitor gets it, must show the same catalog content as a freshly rendered copy
 *    (an unused query string is not in the page cache).
 * 3. A wallet with register data must carry the warning exactly when the published data says it is out of date.
 *
 * Result: confirmed, stale (the site shows other data) or unverifiable (the check could not be made).
 */
import { curlRequest, diagnose, isChallenge, parseJson } from './curl-request.mjs';

const MAX_DETAIL_PAGES = 12;

/** PHP returns empty objects as empty lists; treat both as absent. */
function normalise(value) {
  if (Array.isArray(value)) return value.length ? value.map(normalise) : undefined;
  if (value && typeof value === 'object') {
    const entries = Object.keys(value).sort().map((key) => [key, normalise(value[key])]).filter(([, item]) => item !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value;
}

export const sameData = (a, b) => JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));

/** The whole element that starts at `from`, following nested elements of the same name. */
function element(html, from) {
  const name = /^<([a-z]+)/.exec(html.slice(from))?.[1];
  if (!name) return '';
  const tags = new RegExp(`<(/?)${name}\\b[^>]*>`, 'g');
  tags.lastIndex = from;
  let depth = 0;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) return html.slice(from, tags.lastIndex);
  }
  return html.slice(from);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (value) => value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
  if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
  return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
});
/** WordPress typography turns straight quotes and hyphens into curly quotes and dashes. */
const plain = (value) => value.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
const text = (html) => plain(decode(html.replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')));
const classes = (html) => [...html.matchAll(/fides-cx-eudireg[a-z_-]*--[a-z_-]+/g)].map((m) => m[0]).join(' ');

/** The catalog content of a page: its cards (without like counts) and its register section. */
export function fingerprint(html) {
  const cards = [...html.matchAll(/<article class="fides-cx-card"[^>]*?data-wallet-id="([^"]+)"/g)].map((match) => {
    const card = element(html, match.index).replace(/<p class="fides-cx-card__likes"[\s\S]*?<\/p>/g, '');
    return { id: match[1], content: `${text(card)} ${classes(card)}` };
  });
  const section = html.search(/<div class="fides-cx-eudireg"/);
  const register = section >= 0 ? element(html, section) : '';
  // The record heading of the plugin; a theme can print its own h1 above it.
  const title = text((/<h1\b[^>]*fides-(?:cx-hero__title|ssr-detail__name)[\s\S]*?<\/h1>/.exec(html) ?? /<h1\b[\s\S]*?<\/h1>/.exec(html))?.[0] ?? '');
  return {
    cards: [...new Set(cards.map((card) => `${card.id}: ${card.content}`))].sort(),
    cardIds: [...new Set(cards.map((card) => card.id))],
    title,
    register: `${text(register)} ${classes(register)}`.trim(),
    staleWarning: register.includes('fides-cx-eudireg__warn--stale'),
  };
}

/** The same rule as the plugin: not marked current, past NextUpdate, or not verified for 48 hours. */
export function registerIsStale(data, now = Date.now()) {
  if (data.freshness !== 'current') return true;
  if ((data.sources ?? []).some((s) => s.nextUpdate && Date.parse(s.nextUpdate) < now)) return true;
  const verified = Date.parse(data.lastVerifiedAt ?? '');
  return !verified || verified < now - 48 * 3600 * 1000;
}

/** Changed wallets first, then wallets with register data. */
export function detailWallets(published, previous) {
  const before = new Map((previous?.wallets ?? []).map((w) => [w.id, w]));
  const changed = published.wallets.filter((w) => previous && !sameData(before.get(w.id), w));
  const linked = published.wallets.filter((w) => w.eudiRegistry);
  return [...new Map([...changed, ...linked].map((w) => [w.id, w])).values()].slice(0, MAX_DETAIL_PAGES);
}

export async function verifyPublic({ invalidateUrl, type = 'wallet', published, previous, pageUrls, get = curlRequest, sleep, attempts = 3, now = () => Date.now() }) {
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const site = new URL(invalidateUrl).origin;
  const aggregateUrl = invalidateUrl.replace(/invalidate\/?$/, `aggregated/${type}`);
  const defaults = ['personal-wallets', 'organizational-wallets'].map((slug) => `${site}/ecosystem-explorer/${slug}/`);
  const listings = (pageUrls?.length ? pageUrls : defaults)
    .filter((url) => new URL(url).origin === site && !url.includes('/wp-json/'));
  const details = detailWallets(published, previous);
  const known = new Set(published.wallets.map((w) => w.id));
  let checks = [];

  const fetchPage = async (url) => {
    const response = await get({ url, maxTimeSeconds: 45 });
    if (response.error || isChallenge(response)) return { problem: diagnose(response) };
    return { response };
  };

  // Once past the page cache (what WordPress holds) and once as a visitor gets it (what is public).
  const checkAggregate = async (page, url) => {
    const { response, problem } = await fetchPage(url);
    const data = response?.status === 200 ? parseJson(response.body) : undefined;
    if (!data) return { page, state: 'unverifiable', detail: problem ?? diagnose(response) };
    return sameData(data, published)
      ? { page, state: 'confirmed' }
      : { page, state: 'stale', detail: `shows data of ${data.lastUpdated}, published is ${published.lastUpdated}` };
  };

  const checkPage = async (url, wallet) => {
    const page = new URL(url).pathname;
    const result = (state, detail) => ({ page, state, ...(detail ? { detail } : {}) });
    const visitor = await fetchPage(url);
    if (visitor.problem) return result('unverifiable', visitor.problem);
    // A configured listing path can redirect or not exist on this site; a wallet page must exist.
    if (!wallet && [301, 302, 404].includes(visitor.response.status)) return result('skipped', `HTTP ${visitor.response.status}, no catalog page`);
    if (visitor.response.status !== 200) return result('unverifiable', diagnose(visitor.response));
    const bust = new URL(url);
    bust.searchParams.set('fides_verify', `${now()}`);
    const rendered = await fetchPage(bust.href);
    if (rendered.problem || rendered.response.status !== 200) return result('unverifiable', rendered.problem ?? diagnose(rendered.response));
    if (/^hit/i.test(rendered.response.headers['x-proxy-cache'] ?? '')) return result('unverifiable', 'no uncached copy could be requested');

    const seen = fingerprint(visitor.response.body);
    const fresh = fingerprint(rendered.response.body);
    if (JSON.stringify([seen.cards, seen.title, seen.register]) !== JSON.stringify([fresh.cards, fresh.title, fresh.register])) {
      return result('stale', 'the page cache still serves other catalog content than WordPress renders now');
    }
    const unknown = fresh.cardIds.filter((id) => !known.has(id));
    if (unknown.length) return result('stale', `shows wallets that are not in the publication: ${unknown.slice(0, 3).join(', ')}`);
    if (wallet) {
      if (!fresh.title.includes(plain(wallet.name))) return result('stale', 'the wallet name is not the published one');
      if (wallet.eudiRegistry) {
        if (!fresh.register) return result('stale', 'the register section is missing');
        if (fresh.staleWarning !== registerIsStale(wallet.eudiRegistry, now())) {
          return result('stale', fresh.staleWarning ? 'still shows the out-of-date warning' : 'the out-of-date warning is missing');
        }
      }
    } else if (!fresh.cards.length) {
      return result('skipped', 'no catalog cards in the HTML');
    }
    return result('confirmed');
  };

  let state = 'unverifiable';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (attempt > 1) await wait(15_000);
    checks = [
      await checkAggregate('aggregate from WordPress, past the page cache', `${aggregateUrl}?fides_verify=${now()}`),
      // The page cache keeps the address with and without the slash separately.
      await checkAggregate('public aggregate', aggregateUrl),
      await checkAggregate('public aggregate (trailing slash)', `${aggregateUrl}/`),
    ];
    for (const url of listings) checks.push(await checkPage(url));
    for (const wallet of details) checks.push(await checkPage(`${site}/wallet/${encodeURIComponent(wallet.id)}/`, wallet));
    const listed = checks.slice(3, 3 + listings.length).some((c) => c.state === 'confirmed');
    state = checks.some((c) => c.state === 'stale') ? 'stale'
      : checks.some((c) => c.state === 'unverifiable') || !listed ? 'unverifiable' : 'confirmed';
    if (state === 'confirmed') break;
  }
  return { state, checks };
}
