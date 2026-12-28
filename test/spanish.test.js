import { temp, SMALL, tone } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { Database } from '../database/db.js';
import { createApp, Jobs } from '../index.js';
import { makeVideo } from '../pipeline.js';
import { PublishingSchedulingAgent } from '../agents/publishing-scheduling-agent.js';
import { loadSettings, saveSettings } from '../utils/config.js';
import { checkLine, figures, names, tidy } from '../utils/spanish-check.js';
import { approvedSpanish, approveSpanish, cues, makeSpanish, NOTE, saveSpanish, viewSpanish } from '../utils/spanish.js';
import { getPcTranslator, pcReady, translateOnPc } from '../utils/spanish-pc.js';

const kinds = (en, es) => checkLine(en, es).map((n) => n.kind).join(' ');
test('figures are compared by what they are worth, not by how they look', () => {
  for (const [en, es] of [['They lost $6.9 billion.', 'Perdieron $6.9 mil millones.'], ['They lost $6.9 billion.', 'Perdieron 6,900 millones de dólares.'], ['$3 trillion in debt', '$3 billones de deuda'], ['105,000 victims', '105,000 víctimas'], ['nine years and twenty-five days', 'nueve años y veinticinco días'], ['three hundred thousand people', 'trescientas mil personas'], ['a million people', 'un millón de personas'], ['up 5.5%', 'subió 5.5%'], ['It is open 24/7.', 'Abre las 24 horas.'], ['About 1/2 of them', 'La mitad de ellos'], ['at 9:00 AM sharp', 'a las 9 en punto'], ['in the 1990s', 'en los años noventa'], ['the 21st of May', 'el 21 de mayo'], ['18 USC 1343', '18 USC 1343'], ['The first of two locks', 'La primera de dos cerraduras']]) assert.equal(kinds(en, es), '', `${en} | ${es}`);
  for (const [en, es] of [['They lost $6.9 billion.', 'Perdieron $6.9 billones.'], ['It fell 5%', 'Cayó un 7%'], ['971 reports', '917 informes'], ['nine years', 'seis años'], ['105,000 victims', '105 víctimas'], ['at 5:05 pm', 'a las 5:50 pm'], ['up 5%', 'subió 5'], ['more than 400 victims', 'muchas víctimas']]) assert.match(kinds(en, es), /figure/, `${en} | ${es}`);
  assert.match(kinds('It costs $20.', 'Cuesta 20.'), /money/); assert.match(checkLine('They lost $6.9 billion.', 'Perdieron $6.9 billones.')[0].text, /thousand times more.*mil millones/); assert.deepEqual(figures('$1.3 billion in 2026', 'en').map((f) => f.values[0]), [1.3e9, 2026]);
});
test('figures are put the way the English has them, and only when that is sure', () => {
  assert.equal(tidy('nearly 105,000 victims', 'casi 105.000 víctimas'), 'casi 105,000 víctimas'); assert.equal(tidy('up 5.5% in March', 'un 5,5% en marzo'), 'un 5.5% en marzo'); assert.equal(tidy('$1.3 billion in 2026', '$ 1.3 billones en 2026'), '$1.3 mil millones en 2026'); assert.equal(tidy('It took $1.2B.', 'Se llevó $1.2B.'), 'Se llevó $1.2 mil millones.');
  assert.equal(tidy('It fell 5%', 'Cayó un 7%'), 'Cayó un 7%'); assert.equal(tidy('$3 trillion', '$3 billones'), '$3 billones');
});
test('names, addresses and a lost "not" are caught, everyday words aren\'t', () => {
  assert.deepEqual(names('Then report it to the FTC, and call Ledger or LastPass in December.'), ['FTC', 'LastPass', 'Ledger']); assert.deepEqual(names('This Voice Is a Copy: How Fake Calls Work'), []); assert.deepEqual(names('NEVER send money. Lock your SIM.'), ['SIM']);
  for (const [en, es] of [['AI can copy a voice.', 'La IA puede copiar una voz.'], ['The U.S. government said so.', 'Lo dijo el gobierno de Estados Unidos.'], ['Ask the ATM operator.', 'Pregunta al operador del cajero.'], ['Sell your NFTs.', 'Vende tus NFT.'], ['Hang up and call back.', 'Cuelga y vuelve a llamar.'], ['Never share it.', 'Nunca la compartas.'], ['Nobody will ask.', 'Nadie va a preguntar.'], ['Go to ic3.gov now.', 'Ve a ic3.gov ahora.']]) assert.equal(kinds(en, es), '', `${en} | ${es}`);
  assert.equal(kinds('Call Ledger first.', 'Llama primero al libro mayor.'), 'name'); assert.equal(kinds('The FBI said yes.', 'El FMI dijo que sí.'), 'name'); assert.equal(kinds('Go to ic3.gov now.', 'Ve a ic3.gob ahora.'), 'address'); assert.equal(kinds('Call 1-800-555-0199.', 'Llama al 1-800-555-0190.'), 'address');
  assert.equal(kinds('Never share your PIN.', 'Comparte tu PIN.'), 'not'); assert.equal(kinds('Share your story.', 'No cuentes tu historia.'), 'not'); assert.equal(kinds('Say it.', ' '), 'empty'); assert.match(kinds('They want your money right now.', 'They want your money right now.'), /same/);
  for (const odd of ['', '$', '1/0', '9'.repeat(400), '$1-$2-$3', '(((((', 'a'.repeat(5000), '1.2.3.4', '105.000,5']) { const t0 = Date.now(); checkLine(odd, odd); checkLine('It is 5.', odd); tidy(odd, odd); assert.ok(Date.now() - t0 < 300, odd.slice(0, 20)); }
});
test('subtitles stay inside their line, never run into the next one, and break where people breathe', () => {
  const es = 'Si la persona que llama dice que es un secuestro, pide a alguien que llame a la policía desde otro teléfono, mientras tú intentas hablar con tu familiar.'; const list = cues([{ start: 1, end: 7, es }, { start: 7.3, end: 8, es: 'Luego cuelga.' }]);
  assert.equal(list.slice(0, -1).flatMap((c) => c.rows).join(' '), es); assert.equal(list[0].start, 1); assert.equal(list.at(-1).start, 7.3); for (const [i, c] of list.entries()) { assert.ok(c.rows.length <= 2, c.rows.join('|')); assert.ok(c.rows.every((r) => r.length <= 42), c.rows.join('|')); assert.ok(c.end > c.start && (!list[i + 1] || c.end <= list[i + 1].start + 1e-9)); }
  for (const n of [1, 5, 30, 90]) for (const word of ['de', 'casa', 'responsabilidades']) for (const c of cues([{ start: 0, end: 5, es: Array(n).fill(word).join(' ') }])) assert.ok(c.rows.length <= 3 && c.rows.every((r) => r.length <= 60));
  assert.ok(cues([{ start: 0, end: 2, es: 'x'.repeat(500) }]).length);
});

// A finished video, and a translator that knows it by heart.
const KNOWN = { 'Two locks beat one': 'Dos cerraduras valen más que una', 'A second lock slows a thief down.': 'Una segunda cerradura frena al ladrón.', 'Fit a deadbolt first.': 'Pon primero un cerrojo.', 'Then lock the back door too.': 'Después cierra también la puerta de atrás.', 'A short test script.': 'Un guion corto de prueba.', 'What to do': 'Qué hacer' };
const translate = async (l) => l.map((t) => KNOWN[t] ?? `¿${t}?`); const on = { ...loadSettings(), language: 'en', spanish: 'pc' };
const db = new Database(); const script = path.join(temp, 'locks.md'); fs.writeFileSync(script, SMALL.replace('source: Lock report | https://example.com/locks\n', ''));
const fresh = () => makeVideo({ db, scriptFile: script, speakWith: tone, format: 'short', sound: { music: 'off', effects: false, captions: 'off' }, footage: 'off' });
let v;
test('off as shipped: a new video has no Spanish and nothing asks for any', async () => {
  assert.equal(loadSettings().spanish, 'off'); v = await fresh(); assert.equal(fs.existsSync(path.join(v.folder, 'spanish.json')), false); assert.deepEqual([viewSpanish(v).way, viewSpanish(v).made], ['off', null]); await assert.rejects(makeSpanish(v), /are off/); assert.equal(approvedSpanish(v), null);
});
test('the Spanish keeps the times, the chapters and the credits, and says that a machine made it', async () => {
  await makeSpanish(v, { settings: on, translate }); const { made } = viewSpanish(v, on); assert.equal(made.toCheck, 0, JSON.stringify(made.lines.map((l) => l.notes))); assert.equal(made.title.es, KNOWN['Two locks beat one']); assert.match(made.description.es, /^Un guion corto de prueba\.\n/); assert.ok(made.description.es.endsWith(NOTE)); assert.match(made.description.es, /computadora|voz/);
  const srt = fs.readFileSync(path.join(v.folder, 'captions.es.srt'), 'utf8'); assert.match(srt, /^1\n00:00:00,450 --> /); assert.match(srt, /Pon primero un cerrojo\./); assert.equal(made.approved, null);
});
test('a change is saved and checked, and takes back the yes', () => {
  let { made } = viewSpanish(v, on); approveSpanish(v, { seen: made.seen }); assert.ok(approvedSpanish(v)); const all = made.lines.map((l) => l.es);
  saveSpanish(v, { seen: made.seen, lines: ['Una <b>segunda</b>  cerradura\nfrena 7 veces al ladrón. -->', ...all.slice(1)], title: made.title.es, description: made.description.es }); assert.equal(approvedSpanish(v), null); const old = made.seen; ({ made } = viewSpanish(v, on)); assert.equal(made.lines[0].es, 'Una bsegunda/b cerradura frena 7 veces al ladrón.'); assert.equal(made.toCheck, 1); assert.ok(made.edited);
  assert.throws(() => saveSpanish(v, { seen: old, lines: all, title: 'x', description: 'y' }), /changed after/); assert.throws(() => approveSpanish(v, { seen: made.seen }), /doesn't match/); approveSpanish(v, { seen: made.seen, anyway: true });
  saveSpanish(v, { seen: made.seen, lines: all, title: 't'.repeat(101), description: made.description.es }); ({ made } = viewSpanish(v, on)); assert.throws(() => approveSpanish(v, { seen: made.seen, anyway: true }), /101 letters/); saveSpanish(v, { seen: made.seen, lines: all, title: KNOWN['Two locks beat one'], description: 'Sin nota.' }); ({ made } = viewSpanish(v, on)); assert.throws(() => approveSpanish(v, { seen: made.seen, anyway: true }), /Leave this line/);
});
test('Gemini: numbered lines, a second try for wrong ones, and an odd answer never ends up as Spanish', async () => {
  const asked = []; const writer = async (prompt) => { asked.push(prompt); const again = /A first try had mistakes/.test(prompt); const lines = [...prompt.matchAll(/^\{"n":(\d+),"en":(".*")\}$/gm)].map((m) => ({ n: Number(m[1]), es: JSON.parse(m[2]) === 'Fit a deadbolt first.' && !again ? 'Pon 3 cerrojos.' : KNOWN[JSON.parse(m[2])] ?? 'x' })); return { text: JSON.stringify({ lines: [...lines, { n: 999, es: 'extra' }, { n: 0 }] }), by: 'Gemini (test)' }; };
  await makeSpanish(v, { settings: { ...on, spanish: 'gemini' }, writer }); const { made } = viewSpanish(v, on); assert.equal(asked.length, 2); assert.match(asked[1], /The Spanish says 3/); assert.equal(made.by, 'Gemini (test)'); assert.equal(made.lines[1].es, 'Pon primero un cerrojo.'); assert.equal(made.toCheck, 0);
  await assert.rejects(makeSpanish(v, { settings: { ...on, spanish: 'gemini' }, writer: async () => ({ text: '{"no":1}', by: 'x' }) }), /couldn't be read/); await assert.rejects(makeSpanish(v, { settings: { ...on, spanish: 'gemini' } }), /free key first/); await assert.rejects(makeSpanish(v, { settings: { ...on, spanish: 'gemini' }, writer: async () => { throw Object.assign(new Error('429'), { status: 429 }); } }), /requests are used up/); assert.equal(viewSpanish(v, on).made.by, 'Gemini (test)', 'the one before stays');
});

const YES = { madeForKids: false, paidPromotion: false, realisticAi: false }; const says = (status, reason, message) => Object.assign(new Error(message), { response: { status, data: { error: { message, errors: [{ reason }] } } } });
const body = async (r) => { const c = []; for await (const x of r.media.body) c.push(x); return Buffer.concat(c).toString(); };
// YouTube, as far as this needs it.
function tube({ localizations = {}, language = 'en' } = {}) {
  const y = { tracks: [], localizations, calls: [], refuse: {} }; const call = (name, work) => async (r) => { y.calls.push(name); const sent = r.media ? await body(r) : null; if (y.refuse[name]) { const e = y.refuse[name]; if (e.late) work(r, sent); throw e; } return { data: work(r, sent) }; };
  y.api = { thumbnails: { set: call('thumbnail', () => ({})) }, captions: { list: call('list', () => ({ items: y.tracks.map(({ id, language: l, name }) => ({ id, snippet: { language: l, name } })) })), insert: call('insert', (r, text) => { const s = r.requestBody.snippet; const t = { id: `T${y.tracks.length + 1}`, language: s.language, name: s.name, text }; y.tracks.push(t); return { id: t.id }; }), update: call('update', (r, text) => { y.tracks.find((t) => t.id === r.requestBody.id).text = text; return {}; }) },
    videos: { list: call('videos', () => ({ items: [{ snippet: { defaultLanguage: language }, localizations: y.localizations, processingDetails: { processingStatus: 'succeeded' } }] })), update: call('text', (r) => { assert.deepEqual(r.part, ['localizations'], 'nothing else of the video is touched'); y.localizations = r.requestBody.localizations; return { localizations: y.localizations }; }) } }; return y;
}
const agentFor = (y) => new PublishingSchedulingAgent({ db, youtube: y.api, uploadUrl: 'http://upload.test/', pause: async () => {}, auth: { getAccessToken: async () => ({ token: 'T' }) }, fetchImpl: async (url, o) => (o.method === 'POST' ? new Response('', { headers: { location: 'http://upload.test/1' } }) : Response.json({ id: 'abc123', status: { privacyStatus: 'private' } })) });
const again = async () => { const x = await fresh(); await makeSpanish(x, { settings: on, translate }); return x; }; const yes = (x) => { const { made } = viewSpanish(x, on); approveSpanish(x, { seen: made.seen, anyway: true }); return made.seen; };
test('Spanish goes up only with its own yes, and approving the video isn\'t that yes', async () => {
  const a = await again(); let y = tube(); await agentFor(y).approve(a.id, YES); await agentFor(y).upload(a.id); assert.deepEqual(y.tracks.map((t) => t.language), ['en']); assert.deepEqual(y.localizations, {}); await assert.rejects(agentFor(y).sendSpanish(a.id), /approve it first/);
  const b = await again(); y = tube(); yes(b); await assert.rejects(agentFor(y).sendSpanish(b.id), /isn't on YouTube yet/); await agentFor(y).approve(b.id, YES); const r = await agentFor(y).upload(b.id); assert.deepEqual(r.missing, []); assert.deepEqual(y.tracks.map((t) => [t.language, t.name]), [['en', 'English'], ['es', 'Traducción automática']]); assert.match(y.tracks[1].text, /cerrojo/); assert.equal(y.localizations.es.title, KNOWN['Two locks beat one']); assert.ok(viewSpanish(db.video(b.id), on).made.onYouTube);
});
test('a part that fails is said, sent again alone, and never sent twice', async () => {
  const c = await again(); const y = tube({ localizations: { de: { title: 'Zwei', description: 'd' } } }); const agent = agentFor(y); await agent.approve(c.id, YES); yes(c); y.refuse.text = says(403, 'quotaExceeded', 'quota'); const r = await agent.upload(c.id); assert.equal(r.youtubeId, 'abc123', 'the video is up all the same'); let { made } = viewSpanish(db.video(c.id), on); assert.deepEqual([made.sent.captions, made.sent.text, made.onYouTube], [true, false, false]); assert.match(made.sent.problems[0], /title and description didn't go up\..*tomorrow/);
  y.refuse = {}; await assert.rejects(agent.sendSpanish(c.id, { seen: 'other' }), /changed after/); assert.deepEqual((await agent.sendSpanish(c.id, { seen: made.seen })).problems, []); assert.equal(y.calls.filter((x) => x === 'insert').length, 2, 'English and Spanish, once each'); assert.equal(y.localizations.de.title, 'Zwei', 'other languages stay');
  // Changed later: the same track gets the new words.
  ({ made } = viewSpanish(db.video(c.id), on)); saveSpanish(db.video(c.id), { seen: made.seen, lines: made.lines.map((l) => l.es.replace('cerrojo', 'pestillo')), title: made.title.es, description: made.description.es }); yes(db.video(c.id)); await agent.sendSpanish(c.id); assert.equal(y.tracks.length, 2); assert.match(y.tracks[1].text, /pestillo/);
});
test('a lost answer doesn\'t make a second track, and somebody\'s own Spanish title stays', async () => {
  const d = await again(); const y = tube({ localizations: { es: { title: 'Mi propio título', description: 'x' } } }); const agent = agentFor(y); await agent.approve(d.id, YES); await agent.upload(d.id); yes(d); y.refuse.insert = Object.assign(new Error('socket hang up'), { late: true }); const first = await agent.sendSpanish(d.id); assert.equal(first.captions, false); assert.match(first.problems.join(' '), /already has another Spanish title/);
  y.refuse = {}; const second = await agent.sendSpanish(d.id); assert.equal(second.captions, true); assert.equal(y.tracks.filter((t) => t.language === 'es').length, 1); assert.equal(y.localizations.es.title, 'Mi propio título');
  const e = await again(); const none = tube({ language: undefined }); none.api.videos.list = async () => ({ data: { items: [{ snippet: {}, processingDetails: { processingStatus: 'succeeded' } }] } }); const other = agentFor(none); await other.approve(e.id, YES); yes(e); await other.upload(e.id); assert.match(viewSpanish(db.video(e.id), on).made.sent.problems[0], /YouTube Studio/);
});
test('when the English changes, the old Spanish can\'t be approved or sent', async () => {
  const f = await again(); yes(f); assert.ok(approvedSpanish(f)); const file = path.join(f.folder, 'youtube.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), title: 'Another title' })); assert.equal(approvedSpanish(f), null); const { made } = viewSpanish(f, on); assert.ok(made.stale); assert.throws(() => approveSpanish(f, { seen: made.seen, anyway: true }), /English changed/);
  assert.match(viewSpanish(f, { ...on, language: 'de' }).problem, /another language/);
});
test('with Spanish on, a new video brings it along, and a translator that fails never costs the video', async () => {
  saveSettings({ spanish: 'gemini' }); try { const g = await fresh(); assert.equal(g.status, 'draft'); assert.equal(viewSpanish(g).made, null); } finally { saveSettings({ spanish: 'off' }); }
});
test('the page: only with its key, only what it showed, and long work goes through the queue', async () => {
  const child = path.join(temp, 'es.mjs'); const out = path.join(temp, 'es.json'); fs.writeFileSync(child, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify(process.argv.slice(2))); setTimeout(() => {}, 200);`); const jobs = new Jobs([process.execPath, child]); const holder = http.createServer(); await new Promise((r) => { holder.listen(0, '127.0.0.1', r); }); const { port } = holder.address(); holder.on('request', createApp({ db, jobs, token: 'k'.repeat(43), port }));
  const call = async (url, b, key = 'k'.repeat(43)) => { const r = await fetch(`http://127.0.0.1:${port}/api${url}`, { method: b ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, json: await r.json() }; }; const idle = async () => { while (jobs.current) await new Promise((r) => { setTimeout(r, 40); }); };
  const h = await again(); const url = `/videos/${h.id}/spanish`; assert.equal((await call(url, null, 'no')).status, 403); assert.equal((await call(`${url}/make`, {})).status, 409, 'off'); assert.equal((await call('/spanish/way', { way: 'gemini' })).status, 400, 'no key'); assert.equal((await call('/spanish/way', { way: 'openai' })).status, 400);
  if (!pcReady()) { assert.equal((await call('/spanish/way', { way: 'pc' })).status, 202); await idle(); assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), ['spanish', 'get', '--json']); assert.equal((await call(`${url}/make`, {})).status, 409, 'not here yet'); }
  let { json } = await call(url); assert.equal(json.made.toCheck, 0); json = (await call(`${url}/save`, { seen: json.made.seen, lines: json.made.lines.map((l) => l.es), title: 'Dos cerraduras', description: json.made.description.es })).json; assert.equal(json.made.title.es, 'Dos cerraduras'); assert.equal((await call(`${url}/approve`, { seen: 'x' })).status, 409); assert.equal((await call(`${url}/approve`, { seen: json.made.seen })).status, json.made.toCheck ? 400 : 200); assert.equal((await call(`${url}/send`, { seen: json.made.seen })).status, 409, 'not up yet');
  assert.match(await (await fetch(`http://127.0.0.1:${port}/files/${h.id}/captions.es.srt`)).text(), /cerrojo/); saveSettings({ spanish: 'off' }); holder.closeAllConnections(); holder.close();
});
test('a translator download that isn\'t the tested file is not used', async () => {
  if (pcReady()) return; await assert.rejects(getPcTranslator({ fetchImpl: async () => new Response(gzipSync('something else')) }), /isn't the one that was tested/); await assert.rejects(getPcTranslator({ fetchImpl: async () => new Response('gone', { status: 404 }) }), /answered 404/); assert.equal(pcReady(), false); await assert.rejects(translateOnPc(['Hi.']), /isn't on this PC yet/); assert.deepEqual(fs.readdirSync((await import('../utils/config.js')).paths.models).filter((f) => /spanish/.test(f)), []);
});
test('the translator on this PC writes real Spanish', { skip: !pcReady() && 'it is not downloaded (node cli.js spanish use pc)' }, async () => {
  const [a, b] = await translateOnPc(['Never share your PIN.', 'They lost $6.9 billion.']); assert.match(a, /[Nn]unca.*PIN/); assert.equal(checkLine('They lost $6.9 billion.', tidy('They lost $6.9 billion.', b)).length, 0, b);
});
