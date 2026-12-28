// Made-up news answers and pages all the way. Nothing here asks GDELT, Hacker News or Wikipedia anything.
import './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { backgroundSources, isAbout, mayRead, newsSources, newsWords, sameStory } from '../utils/news.js';
import { htmlToText, readPage } from '../utils/research.js';

const NOW = Date.parse('2026-12-28T18:00:00Z'); const open = { checkHost: async () => {} };
const story = (about, seed) => `<html><nav>menu</nav><script>evil()</script><p>${about}. ${Array.from({ length: 160 }, (_, i) => `${seed}${i % 23} went ${seed}${(i * 7) % 31} near ${i}`).join(' ')}</p></html>`;
const article = (url, title, seendate = '20261227T101500Z') => ({ url, title, seendate, domain: new URL(url).hostname, language: 'English' });
// answers: { gdelt: [..one for each question], hn: [...], pages: { url: html }, robots: { origin: text }, wiki: {...}, links: [...] }
function net({ gdelt = [{ articles: [] }], hn = [], pages = {}, robots = {}, wiki = [], links = [] }) {
  const calls = []; const html = (t, status = 200) => new Response(t, { status, headers: { 'content-type': 'text/html' } });
  const fetchImpl = async (url) => {
    const u = new URL(url); calls.push(u.href);
    if (u.host === 'api.gdeltproject.org') { const a = gdelt.length > 1 ? gdelt.shift() : gdelt[0]; if (a instanceof Error) throw a; return typeof a === 'string' ? new Response(a) : typeof a === 'number' ? new Response('busy', { status: a }) : Response.json(a); }
    if (u.host === 'hn.algolia.com') return hn === null ? new Response('down', { status: 503 }) : Response.json({ hits: hn });
    if (u.host.endsWith('.wikipedia.org')) return Response.json({ query: { pages: u.searchParams.get('prop') === 'extlinks' ? [{ extlinks: links.map((l) => ({ url: l })) }] : wiki.map((w, i) => ({ pageid: i + 1, index: i, title: w.title, fullurl: `https://en.wikipedia.org/wiki/${i}`, extract: w.text })) } });
    if (u.pathname === '/robots.txt') return u.origin in robots ? new Response(robots[u.origin], { headers: { 'content-type': 'text/plain' } }) : html('none', 404);
    const p = pages[u.href]; return p === undefined ? html('gone', 404) : p instanceof Response ? p : html(p);
  };
  return { calls, fetchImpl, asked: () => calls.filter((c) => c.includes('gdeltproject')).map((c) => new URL(c).searchParams.get('query')) };
}
const pause = async () => {}; const find = (n, subject = 'Mara Vell prophecy', more = {}) => newsSources(subject, { fetchImpl: n.fetchImpl, pause, now: NOW, ...open, ...more });

test('it reads news pages from different sites, names them with their date, and leaves the menus out', async () => {
  const n = net({ gdelt: [{ articles: [article('https://paper.example/a', 'Mara Vell prophecy draws a crowd'), article('https://www.paper.example/b', 'Mara Vell again'), article('https://daily.example/c', 'Who is Mara Vell? The prophecy explained'), article('https://www.youtube.com/watch?v=x', 'Mara Vell prophecy video'), article('https://www.prnewswire.com/x', 'Mara Vell prophecy release')] }], pages: { 'https://paper.example/a': story('Mara Vell made a prophecy', 'crowd'), 'https://daily.example/c': story('The Mara Vell prophecy', 'report') } });
  const got = await find(n); assert.deepEqual(got.map((s) => s.url), ['https://paper.example/a', 'https://daily.example/c']); assert.equal(got[0].name, 'Mara Vell prophecy draws a crowd (paper.example, December 27, 2026)'); assert.equal(got[0].at, Date.parse('2026-12-27T10:15:00Z')); assert.equal(got[0].from, 'GDELT'); assert.doesNotMatch(got[0].text, /menu|evil/); assert.match(n.asked()[0], /^Mara Vell prophecy sourcelang:english$/); assert.ok(!n.calls.some((c) => /youtube|prnewswire/.test(c)));
});
test('the row\'s own search words are used, in the language of the channel', async () => { const n = net({}); await find(n, 'a line nobody searches', { search: 'Roman coins field find', language: 'es' }); assert.deepEqual(n.asked(), ['Roman coins field find sourcelang:spanish', 'Roman coins field sourcelang:spanish', 'Roman coins sourcelang:spanish']); assert.deepEqual(newsWords('How to stop the FBI scam in 2026'), ['stop', 'FBI', 'scam']); });
test('GDELT\'s plain text errors, a busy answer and an outage don\'t stop the search', async () => {
  const pages = { 'https://tech.example/a': story('Mara Vell prophecy', 'tech') }; const hn = [{ url: 'https://tech.example/a', title: 'Mara Vell prophecy app', created_at_i: NOW / 1000 - 90000 }, { url: null }, null];
  for (const gdelt of [['Please limit requests to one every 5 seconds.'], [429], [500], ['<html>moved</html>'], [new TypeError('fetch failed')], [{ nothing: 1 }], ['[]'], ['null']]) { const n = net({ gdelt, hn, pages }); const got = await find(n); assert.deepEqual(got.map((s) => s.from), ['Hacker News'], String(gdelt)); }
  const twice = net({ gdelt: ['Please limit requests to one every 5 seconds.', { articles: [article('https://tech.example/a', 'Mara Vell prophecy')] }], pages }); assert.equal((await find(twice))[0].from, 'GDELT', 'asked a second time'); const none = net({ gdelt: [503], hn: null }); assert.deepEqual(await find(none), []); const short = net({ gdelt: ['The specified phrase is too short.', { articles: [article('https://tech.example/a', 'Mara Vell prophecy')] }], pages }); assert.equal((await find(short)).length, 1);
});
test('robots.txt decides, also when it can\'t be read, and a strange rule can\'t hang it', async () => {
  const pages = Object.fromEntries(['no', 'yes', 'down'].map((h) => [`https://${h}.example/news/a`, story('Mara Vell prophecy', h)])); const n = net({ gdelt: [{ articles: Object.keys(pages).map((u, i) => article(u, `Mara Vell prophecy ${i}`)) }], pages, robots: { 'https://no.example': 'User-agent: *\nDisallow: /news/', 'https://yes.example': 'User-agent: *\nDisallow: /private' } });
  const inner = n.fetchImpl; n.fetchImpl = async (u) => (String(u) === 'https://down.example/robots.txt' ? new Response('x', { status: 503 }) : inner(u)); assert.deepEqual((await find(n)).map((s) => new URL(s.url).host), ['yes.example']); assert.ok(!n.calls.includes('https://no.example/news/a')); assert.ok(!n.calls.includes('https://down.example/news/a'));
  assert.equal(mayRead('User-agent: *\nDisallow: /\nAllow: /news', '/news/a'), true); assert.equal(mayRead('User-agent: *\nDisallow: /*.pdf$', '/a.pdf'), false); assert.equal(mayRead('User-agent: *\nDisallow: /*.pdf$', '/a.pdf?x'), true); assert.equal(mayRead('User-agent: a\nUser-agent: *\nDisallow: /x*y # why', '/x1y2'), false); assert.equal(mayRead('User-agent: *\nDisallow:', '/a'), true); assert.equal(mayRead('User-agent: after-dark-video-bot\nDisallow: /\n\nUser-agent: *\nAllow: /', '/a'), false); assert.equal(mayRead('User-agent: other\nDisallow: /', '/a'), true);
  const from = Date.now(); mayRead(`User-agent: *\nDisallow: /${'*a'.repeat(200)}b\nDisallow: ${' '.repeat(400000)}x`, `/${'a'.repeat(3000)}`); assert.ok(Date.now() - from < 500);
});
test('a page on another subject, a short one, a copy of the same story and a private address are left out', async () => {
  const same = story('Mara Vell prophecy', 'wire'); const pages = { 'https://a.example/1': same, 'https://b.example/2': same.replace('</p>', ' More on our site.</p>'), 'https://c.example/3': story('Bread and butter', 'bake'), 'https://d.example/4': '<p>Mara Vell prophecy. Subscribe to read.</p>', 'https://e.example/5': story('Mara Vell prophecy', 'own') };
  const n = net({ gdelt: [{ articles: Object.keys(pages).map((u, i) => article(u, `Headline number ${i}`)) }], pages }); assert.deepEqual((await find(n)).map((s) => new URL(s.url).host), ['a.example', 'e.example']); assert.equal(sameStory('short', 'short'), false);
  const inside = ['http://127.0.0.1/a', 'http://[::ffff:127.0.0.1]/a', 'http://[::1]/a', 'http://192.168.1.1/a', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'http://0x7f000001/']; const p = net({ gdelt: [{ articles: inside.map((url, i) => ({ url, title: `Mara Vell prophecy ${i}`, seendate: '' })) }] }); const got = await newsSources('Mara Vell prophecy', { fetchImpl: p.fetchImpl, pause, now: NOW }); assert.deepEqual(got, []); assert.ok(p.calls.every((c) => /gdeltproject|algolia/.test(c)), p.calls.join());
  await assert.rejects(readPage('https://93.184.216.34/a', { fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'http://10.0.0.1/admin' } }) }), /private network/);
});
test('words are matched whole from their start, so a short word can\'t match everything', () => { assert.equal(isAbout('kind kids keep kites', ['king', 'ring']), false); assert.equal(isAbout('Moss and most', ['Moses', 'red']), false); assert.equal(isAbout('two scams and a bank', ['scam', 'banks']), true); });
test('Wikipedia only when the article is truly about it, and the pages it cites when news is thin', async () => {
  const text = `Mara Vell is a speaker known for a prophecy. ${'She has been written about in several papers over the years. '.repeat(12)}`; const wiki = [{ title: 'List of speakers', text: `Mara Vell prophecy. ${'x '.repeat(400)}` }, { title: 'Mara Vell', text }]; const links = ['//old.example/mara-vell', 'https://web.archive.org/x', 'https://doi.org/1', 'https://other.example/%ZZ%FF', 'https://paper.example/again']; const pages = { 'https://old.example/mara-vell': story('Mara Vell prophecy', 'old'), 'https://paper.example/again': story('Mara Vell prophecy', 'again') };
  const back = (n, more) => backgroundSources('Mara Vell prophecy', { fetchImpl: n.fetchImpl, ...open, ...more }); assert.deepEqual((await back(net({ wiki }))).map((s) => [s.name, s.kind]), [['Wikipedia: Mara Vell', 'background']]); const got = await back(net({ wiki, links, pages }), { cited: 3, good: [{ url: 'https://paper.example/first', text: '' }] }); assert.deepEqual(got.map((s) => [s.kind, s.url]), [['background', 'https://en.wikipedia.org/wiki/1'], ['cited', 'https://old.example/mara-vell']]);
  assert.deepEqual(await back(net({ wiki: wiki.slice(0, 1) })), []); assert.deepEqual(await back({ fetchImpl: async () => { throw new TypeError('fetch failed'); } }), []);
});
test('a huge or broken page is cut off and can\'t hold this PC up', async () => {
  let sent = 0; const endless = new ReadableStream({ pull(c) { sent += 1; c.enqueue(new Uint8Array(500000).fill(65)); } }); const text = await readPage('https://big.example/', { ...open, fetchImpl: async () => new Response(endless, { headers: { 'content-type': 'text/plain' } }) }); assert.ok(text.length < 4_000_000); assert.ok(sent < 12);
  const from = Date.now(); for (const piece of ['<script ', '<!--', '<', '\r', ' \n', '&#', '<svg></svg']) htmlToText(piece.repeat(200000)); assert.ok(Date.now() - from < 3000, `${Date.now() - from} ms`); assert.equal(htmlToText('<p>Hi <b>there</b> &amp; you</p><script>x</script><!-- a --> two'), 'Hi there & you\ntwo');
});
