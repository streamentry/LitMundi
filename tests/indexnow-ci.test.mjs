import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { ENDPOINT, findKey, makePlan, meaningfulContent, normalizeBase, readLive, readPage, submitPlan } from '../scripts/indexnow-ci.mjs';

const BASE = 'https://example.github.io/Site/';
const KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const page = (body = 'Text', head = '') => `<!doctype html><html><head><title>T</title>${head}</head><body>${body}</body></html>`;
const sitemap = (...paths) => `<urlset>${paths.map((path) => `<url><loc>${BASE}${path}</loc></url>`).join('')}</urlset>`;

function site(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'indexnow-'));
  t.after(() => rmSync(root, { recursive: true }));
  for (const [path, body] of Object.entries({ [`${KEY}.txt`]: `${KEY}\n`, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return root;
}

/** Serve a path-to-body map as the live site; anything else is a 404. */
const live = (files) => async (url) => {
  const body = files[String(url).slice(BASE.length)];
  return body === undefined ? new Response('', { status: 404 }) : new Response(body);
};

/** Serve the key and answer each POST with the next queued response. */
function engine(...responses) {
  const posts = [];
  const fetchImpl = async (url, init) => {
    if (url !== ENDPOINT) return new Response(KEY);
    posts.push(JSON.parse(init.body));
    const next = responses.length > 1 ? responses.shift() : responses[0];
    if (next instanceof Error) throw next;
    return new Response(next.body ?? '', next);
  };
  return { posts, fetchImpl, delayMs: 0 };
}

const plan = (overrides = {}) => ({ base: BASE, key: KEY, added: [`${BASE}new/`], changed: [], removed: [], ...overrides });

test('finds the one key file whose content matches its name', (t) => {
  assert.equal(findKey(site(t, { 'robots.txt': 'User-agent: *', 'notes-file.txt': 'other' })), KEY);
  assert.throws(() => findKey(site(t, { [`${KEY}.txt`]: 'wrong' })), /found 0/);
  assert.throws(() => findKey(site(t, { 'bbbbbbbbbbbb.txt': 'bbbbbbbbbbbb' })), /found 2/);
});

test('accepts only https site addresses and adds the final slash', () => {
  assert.equal(normalizeBase('https://example.github.io/Site?x=1#y').href, BASE);
  assert.throws(() => normalizeBase('http://example.test/'), /https/);
});

test('reads robots, refresh and canonical tags in any attribute order', () => {
  assert.equal(readPage('<meta content="noindex, follow" name="robots">').noindex, true);
  assert.equal(readPage("<meta name='robots' content='none'>").noindex, true);
  assert.equal(readPage('<meta name="robots" content="index, follow">').noindex, false);
  assert.equal(readPage('<meta http-equiv="refresh" content="0;url=/x/">').redirect, true);
  assert.equal(readPage('<link href="https://e.test/a/" rel="canonical">').canonical, 'https://e.test/a/');
});

test('ignores styling and asset names but notices text, metadata and structured data', () => {
  const before = page('<p class="a">Hello</p><img src="/Site/_astro/x.111.png">', '<link rel="stylesheet" href="/a.1.css"><style>p{}</style><script type="module" src="/a.1.js"></script><script type="application/ld+json">{"name":"A"}</script>');
  const restyled = page('<p class="b" style="color:red">Hello</p><img src="/Site/_astro/x.222.png">', '<link rel="stylesheet" href="/a.2.css"><style>p{margin:0}</style><script type="module" src="/a.2.js"></script><script type="application/ld+json">{"name":"A"}</script>');
  assert.equal(meaningfulContent(before), meaningfulContent(restyled));
  assert.equal(meaningfulContent('<div data-revision="abc" id="x">A</div>'), meaningfulContent('<div data-revision="def" id="x">A</div>'));
  const report = (query, repo = 'o/r/issues/new') => `<a href="https://github.com/${repo}?${query}">Report</a>`;
  assert.equal(meaningfulContent(report('title=a&#38;body=b')), meaningfulContent(report('template=form.yml')));
  assert.notEqual(meaningfulContent(report('q=a', 'o/r/issues')), meaningfulContent(report('q=b', 'o/r/issues')));
  // A passage's correction link is a tool, not text: its old prefilled form and its new short form read the same.
  const tools = (link) => `<p>Text</p><div class="passage-tools"> <a href="#w:1">§ 1</a> ${link} </div>`;
  const longLink = '<a href="https://github.com/o/r/issues/new?template=translation-correction.yml&work=w&edition=e&segment=w%3A1" aria-label="Suggest a correction to passage w:1">Suggest a correction<span aria-hidden="true"> ↗</span></a>';
  const shortLink = '<a href="#suggest-correction" data-correction>Suggest a correction</a>';
  assert.equal(meaningfulContent(tools(longLink)), meaningfulContent(tools(shortLink)));
  assert.notEqual(meaningfulContent(tools(shortLink)), meaningfulContent(tools(shortLink).replace('Text', 'Other text')));
  assert.notEqual(meaningfulContent(tools(shortLink)), meaningfulContent(tools('<a href="#elsewhere">Suggest a correction</a>')));
  assert.notEqual(meaningfulContent(before), meaningfulContent(before.replace('Hello', 'Goodbye')));
  assert.notEqual(meaningfulContent(before), meaningfulContent(before.replace('"A"', '"B"')));
  assert.notEqual(meaningfulContent(page('', '<link rel="canonical" href="/a/">')), meaningfulContent(page('', '<link rel="canonical" href="/b/">')));
  assert.notEqual(meaningfulContent(page('<script>lesson("1 + 1")</script>')), meaningfulContent(page('<script>lesson("1 + 2")</script>')));
});

test('plans only added, changed and removed pages', async (t) => {
  const root = site(t, {
    'index.html': page('Home'), 'new/index.html': page('New'), 'edit/index.html': page('After'),
    'sitemap-index.xml': `<sitemapindex><sitemap><loc>${BASE}sitemap-0.xml</loc></sitemap></sitemapindex>`,
    'sitemap-0.xml': sitemap('', 'new/', 'edit/'),
  });
  const fetchImpl = live({ '': page('Home'), 'edit/': page('Before'), 'sitemap.xml': sitemap('', 'edit/', 'gone/') });
  assert.deepEqual(await makePlan(root, BASE, { fetchImpl }), {
    base: BASE, key: KEY, checked: 3, added: [`${BASE}new/`], changed: [`${BASE}edit/`], removed: [`${BASE}gone/`],
  });
});

test('never announces noindex, redirect, 404, duplicate or unlisted pages', async (t) => {
  const root = site(t, {
    'index.html': page(), 'draft/index.html': page('', '<meta name="robots" content="noindex">'),
    'old/index.html': page('', '<meta http-equiv="refresh" content="0;url=../">'), '404.html': page(),
    'copy/index.html': page('', `<link rel="canonical" href="${BASE}">`), 'field/index.html': page(),
    'sitemap.xml': sitemap('', 'draft/', 'old/', 'copy/'),
  });
  assert.deepEqual((await makePlan(root, BASE, { fetchImpl: live({}) })).added, [BASE]);
});

test('plans every indexable page when a site has no sitemap, and none when all are noindex', async (t) => {
  const open = site(t, { 'index.html': page(), 'a b.html': page() });
  assert.deepEqual((await makePlan(open, BASE, { fetchImpl: live({}) })).added, [BASE, `${BASE}a%20b.html`]);
  const closed = site(t, { 'index.html': page('', '<meta name="robots" content="noindex">') });
  assert.equal((await makePlan(closed, BASE, { fetchImpl: live({}) })).checked, 0);
});

test('stops rather than guess when a sitemap is broken or the live site cannot be read', async (t) => {
  const broken = site(t, { 'index.html': page(), 'sitemap-index.xml': `<sitemapindex><loc>${BASE}missing.xml</loc></sitemapindex>` });
  await assert.rejects(makePlan(broken, BASE, { fetchImpl: live({}) }), /missing\.xml/);
  let calls = 0;
  const failing = async () => { calls += 1; return new Response('', { status: 503 }); };
  await assert.rejects(readLive(BASE, { fetchImpl: failing, delayMs: 0 }), /HTTP 503/);
  assert.equal(calls, 3);
});

test('submits nothing, and makes no request, for an empty plan', async () => {
  const fetchImpl = async () => assert.fail('unexpected request');
  assert.deepEqual(await submitPlan(plan({ added: [] }), { fetchImpl }), []);
});

test('sends one request naming the host, key and key location', async () => {
  const { posts, ...options } = engine({ status: 202 });
  assert.deepEqual(await submitPlan(plan({ removed: [`${BASE}gone/`] }), options), [{ status: 202, count: 2 }]);
  assert.deepEqual(posts, [{ host: 'example.github.io', key: KEY, keyLocation: `${BASE}${KEY}.txt`, urlList: [`${BASE}new/`, `${BASE}gone/`] }]);
});

test('splits submissions above the 10,000 URL limit', async () => {
  const added = Array.from({ length: 10_001 }, (_, index) => `${BASE}${index}/`);
  const { posts, ...options } = engine({ status: 200 });
  await submitPlan(plan({ added }), options);
  assert.deepEqual(posts.map(({ urlList }) => urlList.length), [10_000, 1]);
});

test('retries when IndexNow is busy, then fails visibly', async () => {
  const recovering = engine({ status: 429 }, new Error('reset'), { status: 200 });
  assert.deepEqual(await submitPlan(plan(), recovering), [{ status: 200, count: 1 }]);
  assert.equal(recovering.posts.length, 3);
  await assert.rejects(submitPlan(plan(), engine({ status: 503 })), /HTTP 503/);
});

test('does not retry a rejected submission', async () => {
  const rejecting = engine({ status: 403, body: 'Key not valid' });
  await assert.rejects(submitPlan(plan(), rejecting), /HTTP 403 Key not valid/);
  assert.equal(rejecting.posts.length, 1);
});

test('refuses to submit before the key is live, or a URL outside the site', async () => {
  const fetchImpl = async () => new Response('something else');
  await assert.rejects(submitPlan(plan(), { fetchImpl, attempts: 2, delayMs: 0 }), /not live/);
  await assert.rejects(submitPlan(plan({ added: ['https://other.test/'] }), { fetchImpl }), /outside the site/);
  await assert.rejects(submitPlan(plan({ key: undefined }), { fetchImpl }), /no valid IndexNow key/);
});
