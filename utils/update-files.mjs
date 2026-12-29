// Puts a new version in place, or the old one back. EZSetup.bat runs this while the bot is
// closed, because Windows won't replace files that are in use.
//
// It uses nothing but Node itself, and it never touches a file that isn't on the list: your
// .env, config, data, models and own scripts aren't on it. The order is what makes it safe:
// everything is checked, the old files are copied aside, and only then is anything replaced.
// "state.json" says how far it got, so a power cut halfway ends with the old version back.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const LIST = 'release-files.json';
export const AGAIN = 75; // the exit code that tells EZSetup.bat to start over
const HOME = '.update';

const at = (root, ...more) => path.join(root, HOME, ...more);
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
export const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const same = (file, sum) => { try { return sha256(file) === sum; } catch { return false; } };
const there = (file) => fs.existsSync(file);

// Written beside the target, pushed to the disk, then renamed. A crash leaves the old file or the new one, never half.
function writeSafely(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true }); const temp = `${file}.tmp`; const handle = fs.openSync(temp, 'w');
  try { fs.writeFileSync(handle, text); fs.fsyncSync(handle); } finally { fs.closeSync(handle); } patient(() => fs.renameSync(temp, file));
}
// A virus scanner opens new files for a moment, and Windows says "in use" while it does.
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function patient(work, tries = 8) {
  for (let n = 1; ; n += 1) { try { return work(); } catch (error) { if (n >= tries || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(error.code)) throw error; nap(n * 150); } }
}
const drop = (target) => { try { patient(() => fs.rmSync(target, { recursive: true, force: true }), 4); } catch { /* a leftover. The next update clears it */ } };
function put(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true }); const temp = `${to}.new`; patient(() => fs.copyFileSync(from, temp));
  if (!to.endsWith('.bat')) { patient(() => fs.renameSync(temp, to)); return; }
  // EZSetup.bat is running right now. If Windows won't swap it, write into it, and if that fails too, the old one still works: it only starts Node and reads exit codes.
  try { patient(() => fs.renameSync(temp, to), 3); } catch (error) { if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error; fs.rmSync(temp, { force: true }); try { fs.writeFileSync(to, fs.readFileSync(from)); } catch { /* the old one stays */ } }
}

// What may be on a release's list. Anything of yours is refused, whatever the list says.
const YOURS = new Set(['data', 'models', 'node_modules', HOME, '.git']); const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
export function badPath(name) {
  if (typeof name !== 'string' || !name || name.length > 180 || !/^[\w .()+,@&'!-]+(\/[\w .()+,@&'!-]+)*$/.test(name)) return true;
  const parts = name.split('/'); const low = name.toLowerCase();
  return parts.some((p) => p === '..' || p === '.' || /[. ]$/.test(p) || p.startsWith(' ') || RESERVED.test(p)) || YOURS.has(parts[0].toLowerCase()) || low === '.env' || low.startsWith('.env/') || (parts[0].toLowerCase() === 'config' && low !== 'config/readme.txt');
}
const inside = (root, name) => { if (badPath(name)) throw new Error(`The update names a file it may not touch: ${String(name).slice(0, 80)}`); return path.join(root, ...name.split('/')); };

export const readState = (root) => read(at(root, 'state.json'));
export const readResult = (root) => read(at(root, 'result.json'));
export const clearResult = (root) => drop(at(root, 'result.json'));
export const writeState = (root, state) => writeSafely(at(root, 'state.json'), JSON.stringify(state, null, 1));
const say = (root, result) => { try { writeSafely(at(root, 'result.json'), JSON.stringify({ ...result, at: new Date().toISOString() }, null, 1)); } catch { /* the window shows it too */ } };

// What a version is made of: { path: sha256 }. Older copies have no list.
export function listOf(folder) { const files = read(path.join(folder, LIST))?.files; return files && typeof files === 'object' ? files : null; }

// Compares what is here with the unpacked new version and decides what happens to each file.
export function decide(root, staged) {
  const next = listOf(staged); if (!next) throw new Error('The new version has no list of its files.');
  const old = listOf(root) ?? {}; const replace = []; const add = []; const kept = []; const yours = [];
  for (const [name, sum] of Object.entries(next)) {
    const here = inside(root, name); const example = name.startsWith('my-scripts/');
    if (!there(here)) { if (example && old[name]) continue; add.push(name); continue; } // you deleted that example, so it stays gone
    if (same(here, sum)) continue;
    const touched = old[name] ? !same(here, old[name]) : false;
    if (example && (touched || !old[name])) { kept.push(name); continue; } if (touched) yours.push(name); replace.push(name);
  }
  // Only files this version brought, that the new one no longer has, and that you didn't change.
  const remove = Object.keys(old).filter((name) => !Object.hasOwn(next, name) && !badPath(name) && !name.startsWith('my-scripts/') && same(inside(root, name), old[name]));
  // The list and package.json last: they say which version this is.
  const last = (name) => (name === LIST ? 2 : name === 'package.json' ? 1 : 0); const order = (a, b) => last(a) - last(b);
  return { replace: [...replace, ...(there(path.join(root, LIST)) ? [LIST] : [])].sort(order), add: [...add, ...(there(path.join(root, LIST)) ? [] : [LIST])].sort(order), remove, kept, yours };
}

const PARTS = 'node_modules';
export function apply(root, { log = console.log } = {}) {
  const state = readState(root); const staged = at(root, 'new', 'app'); const backup = at(root, `old-${state.from}`); const next = listOf(staged);
  try {
    // Checked again here: something may have changed these files since the download was checked.
    if (!next || sha256(path.join(staged, LIST)) !== state.list) throw new Error('the unpacked files changed after they were checked');
    for (const name of [...state.replace, ...state.add]) if (name !== LIST && !same(inside(staged, name), next[name])) throw new Error(`"${name}" changed after it was checked`);
    drop(backup); for (const name of [...state.replace, ...state.remove]) { const to = path.join(backup, 'app', ...name.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(inside(root, name), to); }
    for (const name of state.yours) { const to = at(root, 'changed-by-you', state.from, ...name.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(inside(root, name), to); }
    // A copy of the list of your videos, in case a new version ever damages it. Never put back by itself.
    for (const end of ['', '-wal']) { const file = `${state.database}${end}`; if (state.database && there(file) && fs.statSync(file).size < 3e8) { fs.mkdirSync(path.join(backup, 'data'), { recursive: true }); fs.copyFileSync(file, path.join(backup, 'data', path.basename(file))); } }
  } catch (error) { drop(at(root, 'new')); drop(backup); drop(at(root, 'state.json')); say(root, { what: 'failed', from: state.from, to: state.to, text: `Version ${state.to} wasn't put in, because ${plainError(error)}. You still have ${state.from} and nothing changed.` }); return false; }

  writeState(root, { ...state, step: 'swapping' });
  try {
    if (state.parts) { log('  the parts it needs'); if (there(path.join(root, PARTS))) patient(() => fs.renameSync(path.join(root, PARTS), path.join(backup, PARTS))); patient(() => fs.renameSync(path.join(staged, PARTS), path.join(root, PARTS))); }
    log(`  ${state.replace.length + state.add.length} files`); for (const name of [...state.add, ...state.replace].sort((a, b) => (a === LIST) - (b === LIST))) put(inside(staged, name), inside(root, name));
    for (const name of state.remove) patient(() => fs.rmSync(inside(root, name), { force: true }));
    // On trial until the new version has started once. See "failed" below.
    writeSafely(at(root, 'trial'), state.to); writeState(root, { ...state, step: 'done', at: new Date().toISOString() });
  } catch (error) {
    log(`That didn't work: ${error.message}`); goBack(root, { log, result: { what: 'failed', text: `Version ${state.to} couldn't be put in, because ${plainError(error)}. I put ${state.from} back. Close other windows that use the bot, then try again.` } }); return false;
  }
  drop(at(root, 'new')); for (const f of fs.readdirSync(at(root))) if (f.startsWith('old-') && f !== `old-${state.from}`) drop(at(root, f));
  say(root, { what: 'updated', from: state.from, to: state.to, kept: state.kept, yours: state.yours, text: `You have version ${state.to} now.` }); return true;
}
const plainError = (error) => (['EPERM', 'EBUSY', 'EACCES'].includes(error.code) ? 'Windows says a file is in use' : error.code === 'ENOSPC' ? 'the drive is full' : String(error.message).slice(0, 200));

// The old version back. Every step can be repeated, so an interrupted one is simply run again.
export function goBack(root, { log = console.log, result } = {}) {
  const state = readState(root); const backup = at(root, `old-${state.from}`); writeState(root, { ...state, step: 'undoing', result: result ?? state.result }); const said = result ?? state.result;
  const saved = (folder, base = '') => (there(folder) ? fs.readdirSync(folder, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? saved(path.join(folder, f.name), `${base}${f.name}/`) : [`${base}${f.name}`])) : []);
  const next = state.sums ?? {};
  // Changed since the update? Then there is a copy of yours before the older file goes over it.
  const mind = (name) => { const here = inside(root, name); if (next[name] && there(here) && !same(here, next[name]) && !same(here, sha256Of(path.join(backup, 'app', ...name.split('/'))))) { const to = at(root, 'changed-by-you', state.to, ...name.split('/')); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(here, to); } };
  const names = saved(path.join(backup, 'app')); if (state.step === 'done') for (const name of names) if (name !== LIST) mind(name);
  log(`Putting version ${state.from} back`); for (const name of names.sort((a, b) => (a === LIST) - (b === LIST))) put(path.join(backup, 'app', ...name.split('/')), inside(root, name));
  for (const name of [...state.add, ...state.replace]) fs.rmSync(`${inside(root, name)}.new`, { force: true }); // half-copied when it was cut off
  for (const name of state.add) { const here = inside(root, name); if (name === LIST || same(here, next[name])) patient(() => fs.rmSync(here, { force: true })); }
  if (there(path.join(backup, PARTS))) { const aside = at(root, 'parts-aside'); drop(aside); if (there(path.join(root, PARTS))) patient(() => fs.renameSync(path.join(root, PARTS), aside)); patient(() => fs.renameSync(path.join(backup, PARTS), path.join(root, PARTS))); drop(aside); }
  drop(at(root, 'trial')); drop(at(root, 'new')); patient(() => fs.rmSync(at(root, 'state.json'), { force: true })); drop(backup);
  say(root, { from: state.from, to: state.to, ...(said ?? { what: 'undone', text: `Version ${state.from} is back. Your videos and settings weren't touched.` }) });
}
const sha256Of = (file) => { try { return sha256(file); } catch { return ''; } };

// Undo is possible while the old version is still here and nothing newer is on its way.
// Not after an update by hand either: the files here are newer than the ones the saved copy belongs to, so putting it back would mix two versions.
export function canGoBack(root) { const s = readState(root); const now = read(path.join(root, 'package.json'))?.version; return s?.step === 'done' && (!now || now === s.to) && there(at(root, `old-${s.from}`, 'app')) ? s.from : null; }
export function askToGoBack(root) { if (!canGoBack(root)) return false; writeState(root, { ...readState(root), asked: 'undo' }); return true; }
// The new version calls this once it has started.
export function worked(root) { if (!there(at(root, 'trial'))) return false; drop(at(root, 'trial')); return true; }

// Are the packages in node_modules the ones this version was made with? True means "get them".
export function partsMissing(root) {
  const want = read(path.join(root, 'package-lock.json'))?.packages; const have = read(path.join(root, PARTS, '.package-lock.json'))?.packages; if (!want) return false; if (!have) return true;
  return Object.entries(want).some(([name, p]) => name && !p.dev && (have[name] ? have[name].version !== p.version : !p.optional));
}

// Before the bot starts. True means files changed, so EZSetup.bat has to be read again.
export function start(root, { log = console.log } = {}) {
  const state = readState(root); if (!state) return false;
  if (state.step === 'swapping') { log('The last update was cut off halfway.'); goBack(root, { log, result: { what: 'failed', text: `The update to ${state.to} was cut off halfway, so I put ${state.from} back. Nothing of yours changed. You can press Update again.` } }); return true; }
  if (state.step === 'undoing' || state.asked === 'undo') { goBack(root, { log }); return true; }
  if (state.step === 'ready') { log(`\nPutting in version ${state.to}. Don't close this window.`); if (apply(root, { log })) log('Done.'); return true; }
  return false;
}
// The bot stopped with an error. If that was the first start of a new version, go back.
export function failed(root, { log = console.log } = {}) {
  const state = readState(root); if (state?.step !== 'done' || !there(at(root, 'trial'))) return false;
  log(`\nVersion ${state.to} didn't start on this PC.`); goBack(root, { log, result: { what: 'failed', text: `Version ${state.to} didn't start on this PC, so I put ${state.from} back.` } }); return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const what = process.argv[2];
  try {
    if (what === 'start') process.exitCode = start(root) ? AGAIN : 0;
    else if (what === 'parts') process.exitCode = partsMissing(root) ? 3 : 0;
    else if (what === 'failed') process.exitCode = failed(root) ? AGAIN : 0;
    else if (what === 'undo') { const back = canGoBack(root); if (!back) console.log('There is no earlier version to go back to on this PC.'); else goBack(root); process.exitCode = back ? 0 : 1; }
  } catch (error) {
    console.log(`\nThis didn't finish: ${error.message}\nClose every other window that uses the bot, then open EZSetup.bat again. It carries on from here. Your videos, keys and voice aren't touched by this.`); process.exitCode = 1;
  }
}
