// The real page in a stand-in browser, against the real server, with a stand-in microphone. For
// tests that press buttons in the order a person does. The stand-in browser is jsdom, which isn't one
// of the bot's parts: JSDOM says where it is, and without it those tests are left out.
import './helpers.js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp, Jobs } from '../index.js';
import { Database } from '../database/db.js';
import { paths, saveSettings } from '../utils/config.js';
import { ffmpeg } from '../utils/ffmpeg.js';

export const skip = process.env.JSDOM ? false : 'needs jsdom, and JSDOM to say where it is'; export const nap = (ms) => new Promise((r) => { setTimeout(r, ms); }); const KEY = 'k'.repeat(43);
const HELD = /\/api\/(?:make|talk|react|trends\/make|setup\/(?:use-take|free-voice))$/; // noted, never started
// ready: Trends answers as if a voice and an AI writer were set up.
export async function openPage(hash, { state = {}, camera = false, ready = false } = {}) {
  const { JSDOM, VirtualConsole } = await import(process.env.JSDOM); saveSettings({ channelName: '@YourChannel' }); fs.mkdirSync(paths.data, { recursive: true }); paths.scripts = fs.mkdtempSync(path.join(paths.data, 'scripts-')); fs.copyFileSync(path.join(paths.root, 'my-scripts', 'sim-swap.md'), path.join(paths.scripts, 'sim-swap.md'));
  const sound = path.join(paths.data, 'stand-in.webm'); await ffmpeg(['-v', 'error', ...(camera ? ['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=15:d=8'] : []), '-f', 'lavfi', '-i', `aevalsrc=0.3*sin(2*PI*180*t)*(0.6+0.4*sin(2*PI*3*t)):s=48000:d=${camera ? 8 : 40}`, ...(camera ? ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8'] : []), '-c:a', 'libopus', '-f', 'webm', '-y', sound]); const bytes = fs.readFileSync(sound);
  const db = new Database(); const jobs = new Jobs(); const server = http.createServer(); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); const { port } = server.address(); server.on('request', createApp({ db, jobs, token: KEY, port })); const base = `http://localhost:${port}`;
  const errors = []; const said = new VirtualConsole(); said.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push(`${e.message} ${e.detail?.stack ?? ''}`.slice(0, 600)); }); said.on('error', (e) => errors.push(String(e).slice(0, 300))); const posts = [];
  const send = (w, p, o) => fetch(new URL(p, base), o?.body?.real ? { ...o, body: o.body.real } : o);
  const dom = new JSDOM(await (await fetch(base)).text(), { url: `${base}/${hash}`, runScripts: 'dangerously', resources: 'usable', virtualConsole: said, pretendToBeVisual: true, beforeParse(w) {
    w.fetch = async (to, o) => { const p = String(to); if (o?.method === 'POST' && HELD.test(p)) { posts.push([p, JSON.parse(o.body)]); return new Response('{"ok":true}', { status: 202 }); } const r = await send(w, p, o); if (ready && r.ok && p.startsWith('/api/trends')) { const all = await r.json(); return Response.json(all.make ? { ...all, make: { ok: true, why: null, setup: false } } : all); } return p === '/api/state' && r.ok ? Response.json({ ...await r.json(), voices: ['am_michael'], ...state }) : r; };
    const Plain = w.Blob; w.Blob = class extends Plain { constructor(parts, o) { super(['x'], o); this.real = bytes; Object.defineProperty(this, 'size', { value: bytes.length }); } }; const over = w.XMLHttpRequest.prototype.send; w.XMLHttpRequest.prototype.send = function go(b) { return over.call(this, b?.real ? new w.Uint8Array(b.real).buffer : b); }; w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
    const track = (kind) => ({ kind, label: `Stand-in ${kind}`, muted: false, readyState: 'live', stop() {}, getSettings: () => ({ deviceId: `${kind}1` }) }); const [a, v] = [track('audio'), track('video')];
    w.navigator.mediaDevices = { getUserMedia: async (c) => ({ getAudioTracks: () => [a], getVideoTracks: () => (c.video ? [v] : []), getTracks: () => [a] }), enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'audio1', label: 'Stand-in audio' }], addEventListener() {} };
    w.MediaRecorder = class { static isTypeSupported() { return true; } constructor() { this.mimeType = 'audio/webm'; } start() {} stop() { setTimeout(() => { this.ondataavailable?.({ data: { size: 9 } }); this.onstop?.(); }, 10); } };
    w.AudioContext = class { createAnalyser() { return { getFloatTimeDomainData(x) { x.fill(0.2); } }; } createMediaStreamSource() { return { connect() {} }; } close() {} };
    w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.confirm = () => true; w.HTMLElement.prototype.scrollIntoView = () => {}; w.HTMLDialogElement.prototype.close = function close() { this.open = false; }; Object.assign(w.HTMLMediaElement.prototype, { play: async () => {}, pause() {}, load() {} });
  } }); const w = dom.window; const d = w.document; const $ = (id) => d.getElementById(id);
  const until = async (look, what, ms = 12000) => { const from = Date.now(); for (;;) { const v = look(); if (v) return v; if (Date.now() - from > ms) throw new Error(`waited for ${what}`); await nap(40); } };
  const find = (what) => (d.querySelector(/^[#.a-z]+[\w-]*(?:\[|$)/.test(what) ? what : null) ?? [...d.querySelectorAll('button')].find((b) => b.textContent === what && !b.closest('[hidden]'))); const press = (what) => { const b = find(what); if (!b) throw new Error(`no ${what}`); if (b.disabled) throw new Error(`${what} is off`); b.click(); };
  const type = (id, text) => { $(id).value = text; $(id).dispatchEvent(new w.Event('input', { bubbles: true })); }; const leave = (id) => $(id).dispatchEvent(new w.Event('change', { bubbles: true }));
  await until(() => $('scripts')?.children.length && $('job').textContent !== 'Starting', 'the page'); await nap(200);
  return { w, d, $, db, posts, errors, until, find, press, type, leave, base, KEY, tab: (name) => press(`input[name=from][value=${name}]`), on: () => !$('go').disabled, tick: () => w.dispatchEvent(new w.Event('focus')), sent: (p) => posts.filter(([to]) => to === p).map(([, body]) => body),
    busy: (kind) => { jobs.current = { kind, did: {}, step: 'Downloading it', percent: 40, startedAt: Date.now(), error: null, done: null }; }, done: () => { jobs.last = jobs.current; jobs.current = null; }, shut: () => { w.close(); server.closeAllConnections(); server.close(); } };
}
