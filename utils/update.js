// Finds a new version on GitHub, checks that it is the real one, and gets it ready beside the
// one you use. utils/update-files.mjs puts it in place once the bot is closed.
//
// "Real" means signed. Each release has a small update.json with the zip's size and SHA-256,
// and a signature over it. The key that signs never goes on GitHub, so somebody who breaks
// into the GitHub account still can't send a program to everybody's PC through this button.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { paths } from './config.js';
import { readZip } from './zip.js';
import { alive } from './lock.js';
import { badPath, canGoBack, decide, LIST, listOf, partsMissing, readState, sha256, writeState } from './update-files.mjs';
import { hideSecrets, UserError } from './logger.js';

const LIMITS = { json: 200_000, zip: 200e6 };

export function releaseConfig(root = paths.root) {
  let c = {}; try { c = JSON.parse(fs.readFileSync(path.join(root, 'release-config.json'), 'utf8')); } catch { /* no file means no updates */ }
  const repo = /^[\w-]{1,39}\/[\w.-]{1,100}$/.test(c.repo ?? '') ? c.repo : ''; const [owner, name] = repo.split('/');
  return { repo, zip: /^[\w.-]+\.zip$/.test(c.zip ?? '') ? c.zip : 'after-dark-video-bot.zip', folder: /^[\w.-]+$/.test(c.folder ?? '') ? c.folder : 'after-dark-video-bot', keys: Array.isArray(c.keys) ? c.keys.filter((k) => typeof k === 'string') : [], contact: typeof c.contact === 'string' ? c.contact : '', page: repo && `https://github.com/${repo}/releases`, site: repo && `https://${owner.toLowerCase()}.github.io/${name}/` };
}

const numbers = (v) => /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(v ?? ''))?.slice(1).map(Number);
export function newer(a, b) { const [x, y] = [numbers(a), numbers(b)]; if (!x || !y) return false; for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i]; return false; }

// GitHub sends a download on to its file servers. Nowhere else is followed.
const allowed = (url) => url.protocol === 'https:' && !url.port && !url.username && (url.hostname === 'github.com' || url.hostname.endsWith('.githubusercontent.com'));
async function get(address, { limit, fetchImpl, timeout, onBytes = () => {} }) {
  let url = new URL(address); const signal = AbortSignal.timeout(timeout);
  for (let hop = 0; hop < 6; hop += 1) {
    if (!allowed(url)) throw new UserError('GitHub pointed to an address I don\'t know, so I stopped.', 'bad_download');
    let r; try { r = await fetchImpl(url.href, { redirect: 'manual', signal, headers: { 'User-Agent': 'video-bot-updater' } }); } catch { throw new UserError('GitHub didn\'t answer. Check your internet and try again.', 'offline'); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url); continue; }
    if (r.status === 404) throw new UserError('There is no version to download there yet.', 'none'); if (!r.ok) throw new UserError(`GitHub answered ${r.status}. Try again later.`, 'offline');
    const parts = []; let size = 0;
    try { for await (const chunk of r.body) { size += chunk.length; if (size > limit) throw new UserError('That download is bigger than it should be, so I stopped.', 'bad_download'); parts.push(chunk); onBytes(size); } } catch (error) { if (error instanceof UserError) throw error; throw new UserError('The download broke off. Try again.', 'offline'); }
    return Buffer.concat(parts);
  }
  throw new UserError('GitHub kept sending me on. Try again later.', 'offline');
}

export function checkSigned(json, signature, keys) {
  const sig = Buffer.from(String(signature).trim(), 'base64'); const good = sig.length === 64 && keys.some((k) => { try { return crypto.verify(null, json, crypto.createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }), sig); } catch { return false; } });
  if (!good) throw new UserError('This update isn\'t signed by the maker of this bot, so I won\'t use it.', 'bad_signature');
  let u; try { u = JSON.parse(json.toString('utf8')); } catch { u = null; }
  if (u?.format !== 1 || !numbers(u.version) || !/^[\da-f]{64}$/.test(u.sha256 ?? '') || !(u.bytes > 0 && u.bytes <= LIMITS.zip) || !Array.isArray(u.history)) throw new UserError('I can\'t read this update. Get the newest version from the download page instead.', 'bad_signature');
  return u;
}

const text = (v, max) => hideSecrets(String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, max);
// Asks GitHub for the newest version. Sends nothing about you or your PC.
export async function look({ current, config = releaseConfig(), fetchImpl = fetch } = {}) {
  if (!config.repo || !config.keys.length) throw new UserError('This copy has no download page set yet, so it can\'t look for updates.', 'no_repo');
  const base = `${config.page}/latest/download`; const options = { limit: LIMITS.json, fetchImpl, timeout: 20000 };
  const json = await get(`${base}/update.json`, options); const u = checkSigned(json, (await get(`${base}/update.json.sig`, options)).toString('latin1'), config.keys); const isNewer = newer(u.version, current);
  return { version: u.version, date: text(u.date, 20), newer: isNewer, megabytes: Math.max(1, Math.round(u.bytes / 1e6)), page: `${config.page}/tag/v${u.version}`, news: isNewer ? u.history.filter((h) => newer(h.version, current) && !newer(h.version, u.version)).slice(0, 20).map((h) => ({ version: h.version, points: (h.points ?? []).slice(0, 40).map((p) => text(p, 400)) })) : [], nodeOk: !newer(String(u.minNode ?? '0.0.0'), process.versions.node), minNode: text(u.minNode, 12), raw: u };
}

// Keys stay out of the programs that are started here.
const QUIET = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMFILES.*|PROGRAMDATA|SYSTEMDRIVE|NODE_EXTRA_CA_CERTS|HTTPS?_PROXY|NO_PROXY|NPM_CONFIG_.*)$/i;
const quietEnv = (more = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => QUIET.test(k))), ...more });
function program(args, cwd, { env = {}, minutes = 10 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true, env: quietEnv(env), stdio: ['ignore', 'pipe', 'pipe'], timeout: minutes * 60000 }); let tail = ''; const keep = (c) => { tail = (tail + c).slice(-1500); };
    child.stdout.on('data', keep); child.stderr.on('data', keep); child.on('error', reject); child.on('close', (code) => (code === 0 ? resolve(tail) : reject(new Error(hideSecrets(tail.trim()) || `it stopped with ${code}`))));
  });
}
// npm comes with Node. On Windows its command is a .cmd file, which would need a shell, so its program is run directly.
function npmProgram() {
  const near = path.dirname(process.execPath); const found = [path.join(near, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(near, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')].find((f) => fs.existsSync(f));
  if (!found) throw new UserError('This version needs new parts, and npm, which gets them, isn\'t on this PC. Get the new version from the download page and open its EZSetup.bat.', 'no_npm'); return found;
}
const getParts = (folder) => program([npmProgram(), 'ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit'], folder);
// Loads the whole new program once, without starting it. A release that can't start is found here, while the old one still runs.
const tryIt = (folder) => program(['--input-type=module', '-e', 'await import(process.argv[1]); process.exit(0)', pathToFileURL(path.join(folder, 'index.js')).href], folder, { minutes: 2, env: { DATA_DIR: path.join(folder, 'data'), CONFIG_DIR: path.join(folder, 'config') } });

// Downloads the version you saw, checks it, and puts it in .update/new. Nothing you use is changed.
export async function prepare({ version, current, root = paths.root, config = releaseConfig(root), fetchImpl = fetch, onProgress = () => {}, parts = getParts, test = tryIt, database = path.join(paths.data, 'agent.db') }) {
  if (fs.existsSync(path.join(root, '.git'))) throw new UserError('You got this copy with git, so update it with: git pull', 'git');
  const now = readState(root); if (now?.step === 'swapping' || now?.step === 'undoing') throw new UserError('An earlier update isn\'t finished. Close the black window and open EZSetup.bat, and it takes care of it.', 'wrong_state');
  if (now?.step === 'ready') fs.rmSync(path.join(root, '.update', 'state.json'), { force: true }); const folder = path.join(root, '.update', 'new'); const lock = path.join(root, '.update', 'getting.lock'); fs.mkdirSync(path.join(root, '.update'), { recursive: true });
  try { const pid = Number(fs.readFileSync(lock, 'utf8')); if (pid !== process.pid && alive(pid)) throw new UserError('The update is already being downloaded.', 'busy'); } catch (error) { if (error instanceof UserError) throw error; } fs.writeFileSync(lock, String(process.pid));
  try {
    onProgress('Checking the new version', 0); const found = await look({ current, config, fetchImpl }); if (!found.newer) throw new UserError(`You already have the newest version, ${current}.`, 'newest');
    if (version && found.version !== version) throw new UserError(`Version ${found.version} came out while you were looking. Read what's new and press Update again.`, 'changed'); if (!found.nodeOk) throw new UserError(`Version ${found.version} needs Node.js ${found.minNode} or newer, and this PC has ${process.versions.node}. Open PowerShell, run: winget upgrade OpenJS.NodeJS.LTS   Then open EZSetup.bat again and press Update.`, 'old_node');
    const disk = fs.statfsSync(root); const free = disk.bavail * disk.bsize; if (free < 3e8 + found.raw.bytes * 6) throw new UserError(`The update needs about ${((3e8 + found.raw.bytes * 6) / 1e9).toFixed(1)} GB free on the drive the bot is on.`, 'no_space');
    const zip = await get(`${config.page}/download/v${found.version}/${config.zip}`, { limit: found.raw.bytes, fetchImpl, timeout: 30 * 60000, onBytes: (n) => onProgress('Downloading the new version', n / found.raw.bytes) });
    if (zip.length !== found.raw.bytes || crypto.createHash('sha256').update(zip).digest('hex') !== found.raw.sha256) throw new UserError('The download isn\'t the file that was signed, so I threw it away. Try again. If it happens twice, tell the maker.', 'bad_download');

    onProgress('Unpacking', 0); const app = path.join(folder, 'app'); fs.rmSync(folder, { recursive: true, force: true }); const files = new Map(); const top = `${config.folder}/`;
    for (const [name, data] of readZip(zip)) { if (!name.startsWith(top) || badPath(name.slice(top.length))) throw new UserError('The new version has a file where none should be, so I didn\'t use it.', 'bad_download'); files.set(name.slice(top.length), data); }
    for (const [name, data] of files) { const to = path.join(app, ...name.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); }
    const list = listOf(app); if (!list || files.size !== Object.keys(list).length + 1 || Object.entries(list).some(([name, sum]) => !files.has(name) || sha256(path.join(app, ...name.split('/'))) !== sum)) throw new UserError('The new version\'s own list doesn\'t match its files, so I didn\'t use it.', 'bad_download');
    if (JSON.parse(files.get('package.json')).version !== found.version) throw new UserError('The new version says it is another version, so I didn\'t use it.', 'bad_download');

    // Does the new version want other packages than the ones that are here?
    const wants = partsMissing(peek(root, app)); if (wants) { onProgress('Getting the new parts it needs', 0); try { await parts(app); } catch (error) { throw new UserError(`The new parts couldn't be downloaded, so nothing was changed. ${error.message.slice(-300)}`, 'parts'); } }
    onProgress('Trying the new version', 0); try { await test(app); } catch (error) { throw new UserError(`Version ${found.version} doesn't start on this PC, so I didn't put it in. You still have ${current}. ${error.message.slice(0, 300)}`, 'broken'); }
    fs.rmSync(path.join(app, 'data'), { recursive: true, force: true });
    const plan = decide(root, app); writeState(root, { step: 'ready', from: current, to: found.version, list: sha256(path.join(app, LIST)), sums: list, parts: wants, database, ...plan }); onProgress('Ready', 1); return { version: found.version, ...plan, parts: wants };
  } catch (error) { fs.rmSync(folder, { recursive: true, force: true }); throw error; } finally { fs.rmSync(lock, { force: true }); }
}
// partsMissing reads both files from one folder. Here one is new and the other is the one in use.
function peek(root, app) {
  const folder = path.join(root, '.update', 'compare'); fs.rmSync(folder, { recursive: true, force: true }); fs.mkdirSync(path.join(folder, 'node_modules'), { recursive: true }); const copy = (from, to) => { if (fs.existsSync(from)) fs.copyFileSync(from, to); };
  copy(path.join(app, 'package-lock.json'), path.join(folder, 'package-lock.json')); copy(path.join(root, 'node_modules', '.package-lock.json'), path.join(folder, 'node_modules', '.package-lock.json')); return folder;
}
export { canGoBack };
