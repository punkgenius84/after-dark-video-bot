// Drives the browser that is already on the PC. Windows 11 always has Edge, so there is
// nothing to download. It runs without a window, in an empty profile of its own, so none of
// the owner's sign-ins, history or cookies are in it. It is spoken to over two pipes and
// never over a network port, so nothing else on the PC can take it over.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function findBrowser(system = process.platform, given = process.env, exists = fs.existsSync) {
  if (given.BROWSER_PATH?.trim()) return exists(given.BROWSER_PATH.trim()) ? given.BROWSER_PATH.trim() : null;
  const roots = [given['ProgramFiles(x86)'], given.ProgramFiles, given.LOCALAPPDATA].filter(Boolean); const w = path.win32;
  const list = system === 'win32' ? [['Microsoft', 'Edge'], ['Google', 'Chrome'], ['BraveSoftware', 'Brave-Browser']].flatMap(([a, b]) => roots.map((r) => w.join(r, a, b, 'Application', { Edge: 'msedge.exe', Chrome: 'chrome.exe', 'Brave-Browser': 'brave.exe' }[b])))
    : system === 'darwin' ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'] : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return list.find((f) => exists(f)) ?? null;
}

export async function startBrowser({ program = findBrowser(), proxyPort, extra = [] }) {
  if (!program) throw new Error('no browser was found on this PC');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yta-page-'));
  const child = spawn(program, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, `--proxy-server=http://127.0.0.1:${proxyPort}`, '--proxy-bypass-list=<-loopback>',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--mute-audio', '--hide-scrollbars', '--disable-gpu', '--password-store=basic', '--use-mock-keychain', ...extra, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let errors = ''; child.stderr.on('data', (c) => { errors = (errors + c).slice(-2000); });
  const [, , , write, read] = child.stdio; const waiting = new Map(); const heard = new Set(); let last = 0; let gone = null; let rest = [];
  const end = (why) => { gone ??= new Error(why); for (const { no } of waiting.values()) no(gone); waiting.clear(); };
  child.once('error', (e) => end(`the browser didn't start (${e.code ?? e.message})`)); const closed = new Promise((yes) => { child.once('close', yes); child.once('error', yes); }); child.once('exit', (code) => end(`the browser stopped (${code})`)); write.on('error', () => {}); read.on('error', () => {});
  read.on('data', (chunk) => {
    let from = 0; for (let zero = chunk.indexOf(0); zero >= 0; zero = chunk.indexOf(0, from)) {
      rest.push(chunk.subarray(from, zero)); from = zero + 1; const text = Buffer.concat(rest).toString('utf8'); rest = []; let m; try { m = JSON.parse(text); } catch { continue; }
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.yes(m.result); } else for (const f of heard) f(m);
    }
    if (from < chunk.length) rest.push(Buffer.from(chunk.subarray(from)));
  });
  const send = (method, params = {}, sessionId = undefined, ms = 30000) => new Promise((yes, no) => {
    if (gone) { no(gone); return; } last += 1; const id = last; const timer = setTimeout(() => { waiting.delete(id); no(new Error('the browser took too long')); }, ms);
    waiting.set(id, { yes: (v) => { clearTimeout(timer); yes(v); }, no: (e) => { clearTimeout(timer); no(e); } }); write.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  const close = async () => {
    if (!gone) await send('Browser.close', {}, undefined, 3000).catch(() => {}); const late = setTimeout(() => child.kill('SIGKILL'), 4000); await closed; clearTimeout(late);
    // Windows lets go of the files a moment after the program ends.
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch { /* the temp folder gets cleaned by Windows */ }
  };
  return { send, on: (f) => { heard.add(f); return () => heard.delete(f); }, close, profile, get errors() { return errors; } };
}
