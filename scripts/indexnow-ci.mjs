#!/usr/bin/env node
// Tell IndexNow search engines (Bing, Yandex, Naver, Seznam and others share
// submissions) which pages a GitHub Pages deployment added, changed or removed.
//
//   node scripts/indexnow-ci.mjs plan <built-site-dir> <site-url> <plan.json>
//       Before deploying: compare the new build with the live site. Never submits.
//   node scripts/indexnow-ci.mjs submit <plan.json>
//       After deploying: send the planned URLs, if there are any.
//
// IndexNow asks sites to send only real changes, so styling, asset file names,
// data attributes (such as a build's commit), prefilled new-issue links and
// whitespace are ignored. Pages marked noindex, redirects, 404 pages and pages
// the site keeps out of its own sitemap are never announced as new content.
// The key is the one <key>.txt file at the site root whose content is its name.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const KEY = /^[A-Za-z0-9-]{8,128}$/;
const MAX_URLS_PER_REQUEST = 10_000;
const CONCURRENT_READS = 8;
const TIMEOUT_MS = 30_000;
const MAX_WAIT_MS = 60_000;
const SITEMAPS = ['sitemap-index.xml', 'sitemap.xml'];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeBase(value) {
  const base = new URL(value);
  if (base.protocol !== 'https:') throw new Error(`IndexNow needs an https site address, got ${base.href}`);
  return new URL(base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`, base.origin);
}

export function findKey(root) {
  const keys = readdirSync(root)
    .filter((name) => name.endsWith('.txt') && KEY.test(name.slice(0, -4)))
    .filter((name) => readFileSync(join(root, name), 'utf8').trim() === name.slice(0, -4))
    .map((name) => name.slice(0, -4));
  if (keys.length !== 1) throw new Error(`Expected exactly one IndexNow key file at the site root, found ${keys.length}`);
  return keys[0];
}

function attribute(tag, name) {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? (match[1] ?? match[2] ?? match[3]).trim() : null;
}

export function readPage(html) {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  const noindex = metas.some((tag) => ['robots', 'bingbot'].includes(attribute(tag, 'name')?.toLowerCase())
    && /\b(?:noindex|none)\b/i.test(attribute(tag, 'content') ?? ''));
  const redirect = metas.some((tag) => attribute(tag, 'http-equiv')?.toLowerCase() === 'refresh');
  const canonical = links.find((tag) => attribute(tag, 'rel')?.toLowerCase().split(/\s+/).includes('canonical'));
  return { noindex, redirect, canonical: canonical ? attribute(canonical, 'href') : null };
}

/** Reduce a page to what a reader or search engine would notice changing. */
// A correction link is a reader tool, not part of the text. Its two forms (the full form
// address printed on every passage, and the short link that replaced it) must read alike,
// or changing one into the other would announce every reader page as changed.
const CORRECTION_LINK = /<a\b(?=[^>]*\shref="(?:#suggest-correction|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/new\?template=translation-correction\.yml[^"]*)")[^>]*>[\s\S]*?<\/a>/gi;

export function meaningfulContent(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*\ssrc\s*=[^>]*>\s*<\/script>/gi, '')
    .replace(/<link\b[^>]*>/gi, (tag) => (/\brel\s*=\s*["']?(?:canonical|alternate)\b/i.test(tag) ? tag : ''))
    .replace(/<meta\b[^>]*\bname\s*=\s*["']?generator\b[^>]*>/gi, '')
    .replace(CORRECTION_LINK, '')
    .replace(/\s(?:class|style|data-[\w-]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?(?=[\s/>])/gi, '')
    .replace(/\shref="https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/new\?[^"]*"/gi, '')
    .replace(/\/_astro\/[^"'\s)<]+/g, '/_astro/asset')
    .replace(/\s+/g, ' ')
    .trim();
}

const isUnder = (url, base) => url.origin === base.origin && url.pathname.startsWith(base.pathname);

/** Every page URL in a site's own sitemap, or null when it has no sitemap. */
export async function sitemapUrls(readFile, base) {
  const pages = new Set();
  const seen = new Set();
  const visit = async (file) => {
    if (seen.has(file)) return true;
    seen.add(file);
    const xml = await readFile(file);
    if (xml === null) return false;
    for (const [, loc] of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
      const url = new URL(loc.replaceAll('&amp;', '&'));
      if (!isUnder(url, base)) continue;
      if (!url.pathname.endsWith('.xml')) pages.add(url.href);
      else if (!(await visit(decodeURIComponent(url.pathname.slice(base.pathname.length))))) {
        throw new Error(`The sitemap lists ${url.href}, which does not exist`);
      }
    }
    return true;
  };
  for (const file of SITEMAPS) if (await visit(file)) return pages;
  return null;
}

/** Map each announceable URL in a build to its meaningful content. */
export async function readBuild(root, base) {
  const listed = await sitemapUrls((file) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null), base);
  const pages = new Map();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const file = join(entry.parentPath, entry.name);
    const path = relative(root, file).split(sep).join('/');
    const html = readFileSync(file, 'utf8');
    const page = readPage(html);
    if (path === '404.html' || page.noindex || page.redirect) continue;
    const own = new URL(path.split('/').map(encodeURIComponent).join('/').replace(/(^|\/)index\.html$/, '$1'), base);
    if (page.canonical && new URL(page.canonical, own).href !== own.href) continue;
    if (!listed || listed.has(own.href)) pages.set(own.href, meaningfulContent(html));
  }
  return pages;
}

/** Fetch text, returning null when it is gone. Retries passing failures. */
export async function readLive(url, { fetchImpl = fetch, attempts = 3, delayMs = 2_000 } = {}) {
  let problem;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 404 || response.status === 410) return null;
      if (response.ok) return await response.text();
      problem = `HTTP ${response.status}`;
    } catch (error) {
      problem = error.message;
    }
    if (attempt < attempts) await pause(delayMs * attempt);
  }
  throw new Error(`Could not read ${url} (${problem})`);
}

async function mapConcurrently(items, limit, work) {
  const queue = items.entries();
  const results = new Array(items.length);
  await Promise.all(Array.from({ length: limit }, async () => {
    for (const [index, item] of queue) results[index] = await work(item);
  }));
  return results;
}

export async function makePlan(root, siteUrl, options = {}) {
  const base = normalizeBase(siteUrl);
  const key = findKey(root);
  const build = await readBuild(root, base);
  const urls = [...build.keys()].sort();
  const states = await mapConcurrently(urls, CONCURRENT_READS, async (url) => {
    const live = await readLive(url, options);
    if (live === null) return 'added';
    return meaningfulContent(live) === build.get(url) ? 'same' : 'changed';
  });
  const previous = await sitemapUrls((file) => readLive(new URL(file, base).href, options), base);
  const pick = (state) => urls.filter((_, index) => states[index] === state);
  return {
    base: base.href,
    key,
    checked: urls.length,
    added: pick('added'),
    changed: pick('changed'),
    removed: [...(previous ?? [])].filter((url) => !build.has(url)).sort(),
  };
}

export async function confirmKeyIsLive(key, base, { fetchImpl = fetch, attempts = 6, delayMs = 10_000 } = {}) {
  const location = new URL(`${key}.txt`, base).href;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const body = await readLive(location, { fetchImpl, attempts: 1 }).catch(() => null);
    if (body?.trim() === key) return location;
    if (attempt < attempts) await pause(delayMs);
  }
  throw new Error(`The IndexNow key file is not live at ${location}`);
}

async function post(body, { fetchImpl = fetch, attempts = 4, delayMs = 10_000 } = {}) {
  let problem;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let wait = delayMs * attempt;
    try {
      const response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status === 200 || response.status === 202) return response.status;
      problem = `HTTP ${response.status} ${(await response.text()).slice(0, 300)}`.trim();
      if (response.status !== 429 && response.status < 500) break;
      wait = Math.max(wait, Number(response.headers.get('retry-after')) * 1000 || 0);
    } catch (error) {
      problem = error.message;
    }
    if (attempt < attempts) await pause(Math.min(wait, MAX_WAIT_MS));
  }
  throw new Error(`IndexNow did not accept the submission: ${problem}`);
}

export async function submitPlan(plan, options = {}) {
  const base = normalizeBase(plan.base);
  if (!KEY.test(plan.key ?? '')) throw new Error('The plan has no valid IndexNow key');
  const urls = [...new Set([...plan.added, ...plan.changed, ...plan.removed])];
  const outside = urls.find((url) => !isUnder(new URL(url), base));
  if (outside) throw new Error(`The plan contains a URL outside the site: ${outside}`);
  if (urls.length === 0) return [];
  const keyLocation = await confirmKeyIsLive(plan.key, base, options);
  const results = [];
  for (let start = 0; start < urls.length; start += MAX_URLS_PER_REQUEST) {
    const urlList = urls.slice(start, start + MAX_URLS_PER_REQUEST);
    const status = await post({ host: base.host, key: plan.key, keyLocation, urlList }, options);
    results.push({ status, count: urlList.length });
  }
  return results;
}

async function main([command, ...args]) {
  if (command === 'plan' && args.length === 3) {
    const [root, siteUrl, output] = args;
    const plan = await makePlan(root, siteUrl);
    writeFileSync(output, `${JSON.stringify(plan, null, 2)}\n`);
    console.log(`Checked ${plan.checked} indexable page(s): ${plan.added.length} added, ${plan.changed.length} changed, ${plan.removed.length} removed.`);
    for (const url of [...plan.added, ...plan.changed, ...plan.removed]) console.log(`  ${url}`);
  } else if (command === 'submit' && args.length === 1) {
    const results = await submitPlan(JSON.parse(readFileSync(args[0], 'utf8')));
    if (results.length === 0) console.log('No page content changed; nothing sent to IndexNow.');
    for (const { status, count } of results) console.log(`IndexNow received ${count} URL(s) (HTTP ${status}). This does not guarantee indexing.`);
  } else {
    throw new Error('Usage: indexnow.mjs plan <built-site-dir> <site-url> <plan.json> | submit <plan.json>');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
