// Makes Shorts out of a finished wide video. The scenes are drawn again in the tall shape
// from the script and the timing. The sound is the voice of the long video, cut between its
// lines. Each Short is a video of its own that needs its own approval. Nothing uploads here.
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths } from '../utils/config.js';
import { ffmpeg } from '../utils/ffmpeg.js';
import { readWav } from '../utils/wav.js';
import { RATE } from '../utils/tts.js';
import { VideoPainter } from '../utils/scenes.js';
import { asMade, lookFor } from '../utils/looks.js';
import { buildTimeline } from '../utils/timeline.js';
import { formatScript, validateScript } from '../utils/script-file.js';
import { withLock } from '../utils/lock.js';
import { note, tell } from '../utils/live.js';
import { savedSources } from '../utils/finished.js';
import { PACE, canCut, cutScript, readFinished, readPlan, savePlan, shortSeconds } from '../utils/shorts.js';
import { applyMode } from '../utils/fact-mode.js';
import { checkVideo } from '../utils/boring-check.js';
import { dropCuts, footageFor, remember } from '../utils/footage.js';
import { checkFacts } from './fact-check-agent.js';
import { ProductionManagementAgent } from './production-management-agent.js';
import { Logger, UserError } from '../utils/logger.js';

const log = new Logger('shorts');

// The voice alone when it was kept, else the sound of the finished video.
async function voiceOf(video) {
  const from = ['voice.flac', 'video.mp4'].map((f) => path.join(video.folder, f)).find((f) => fs.existsSync(f)); const wav = path.join(video.folder, `cutting.${process.pid}.wav`);
  try { await ffmpeg(['-v', 'error', '-i', from, '-vn', '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', wav]); return readWav(wav).samples; } finally { fs.rmSync(wav, { force: true }); }
}
// One line out of it, eased in and out over 8 milliseconds so a cut never clicks.
export function lineOf(voice, line) {
  const out = voice.slice(Math.max(0, Math.round(line.start * RATE)), Math.round(line.end * RATE)); const n = Math.min(Math.round(RATE * 0.008), out.length >> 1);
  for (let i = 0; i < n; i += 1) { out[i] *= i / n; out[out.length - 1 - i] *= i / n; } return out;
}
const pace = (script) => ({ ...PACE, early: ['image', 'clip'].includes(script.scenes[0].kind) ? 0 : 0.6 });

// Text that fits a wide scene can be too long for a tall one. Then the heading stands alone.
export async function fitTall(script, theme, settings) {
  const silent = await buildTimeline(script, async (t) => new Int16Array(Math.round(t.split(/\s+/).length * 0.3 * RATE)), undefined, pace(script)); const changed = [];
  const fits = async (scene, i) => { try { const p = await new VideoPainter({ script: { ...script, scenes: [scene] }, timeline: { ...silent, scenes: [silent.scenes[i]] }, theme, format: 'short', captions: false }).prepare(); p.close(); return true; } catch (error) { if (error.code !== 'bad_script') throw error; return false; } };
  const scenes = []; for (const [i, s] of script.scenes.entries()) { if (await fits(s, i)) { scenes.push(s); continue; } const plain = { ...s, kind: 'statement', items: [], marks: [] }; if (!(await fits(plain, i))) throw new UserError(`"${s.heading}" is too long for the tall picture. Leave that part out.`, 'bad_script'); scenes.push(plain); changed.push(s.heading); }
  return { script: { ...script, scenes }, changed };
}

// Everything that is known before drawing. The page uses it for its preview too.
export async function planShort(video, finished, pick, settings = loadSettings()) {
  if (finished.over) throw new UserError('This one is your voice over your own video, so there are no scenes to draw again in the tall shape. Shorts can\'t be cut from it yet.', 'wrong_state');
  const theme = lookFor(asMade(settings, video.details)); const { script, changed } = await fitTall(cutScript(finished, pick).script, theme, settings); return { script, changed, theme, pace: pace(script) };
}

function factsOf(video, script) { // the same check, on the Short's own words
  const sources = savedSources(video, script); const facts = applyMode(checkFacts(script, sources, video.facts?.own), video.facts?.off ? 'off' : 'auto', { basis: video.facts?.basis ?? null }); const used = new Set(facts.figures.map((f) => f.source).filter(Boolean));
  return { facts, sources: used.size ? script.sources.filter((s) => used.has(s.name)) : facts.figures.length ? script.sources : [] };
}

export async function makeShorts({ db, id, ids, onProgress = () => {} }) {
  const parent = db.video(id); if (!parent) throw new UserError(`There is no video "${id}"`, 'not_found'); const no = canCut(parent); if (no) throw new UserError(no, 'wrong_state');
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    const settings = loadSettings(); const finished = readFinished(parent, { format: 'short' }); const plan = readPlan(parent, finished);
    const picks = ids.map((x) => plan.picks.find((p) => p.id === x) ?? plan.picks[Number(x) - 1]); if (!picks.length || picks.some((p) => !p)) throw new UserError('Pick at least one Short from the list first.', 'not_found');
    const voice = await voiceOf(parent); const made = []; let failed = null;
    for (const [n, pick] of picks.entries()) {
      tell({ title: picks.length > 1 ? `Short ${n + 1} of ${picks.length}: ${pick.title}` : pick.title }); try { made.push(await one({ db, parent, finished, pick, voice, settings, onProgress })); } catch (error) { log.error(`"${pick.title}" didn't finish: ${error.message}`, error instanceof UserError ? undefined : error); failed ??= error; continue; }
      const now = readPlan(parent, finished); const mine = now.picks.find((p) => p.id === pick.id); if (mine) { mine.made = made.at(-1).id; savePlan(parent, now); }
    }
    if (failed) throw new UserError(`${made.length} of ${picks.length} Shorts are ready. One stopped: ${failed.message}`, failed.code ?? 'failed'); return made;
  });
}

async function one({ db, parent, finished, pick, voice, settings, onProgress }) {
  const lines = finished.lines.slice(pick.from, pick.to + 1); const ready = await planShort(parent, finished, pick, settings); const { facts, sources } = factsOf(parent, ready.script); const script = validateScript({ ...ready.script, sources });
  const video = db.createVideo({ title: pick.title, writtenBy: parent.written_by }); let step = null; const from = { id: parent.id, title: parent.title, from: pick.from, to: pick.to, start: lines[0].start, end: lines.at(-1).end };
  db.update(video.id, { facts, details: { pid: process.pid, from } }); tell({ video: video.id, lines: lines.length, line: 0, did: { script: `Lines ${pick.from + 1} to ${pick.to + 1}`, facts: `${facts.figures.length} figures` } });
  note(`Cutting ${Math.round(shortSeconds(finished.lines, pick.from, pick.to))} seconds: "${lines[0].text}" to "${lines.at(-1).text}"`); for (const h of ready.changed) note(`"${h}" has too much text for the tall picture, so it shows the heading only`);
  try {
    fs.mkdirSync(video.folder, { recursive: true }); keepPictures(script, video.folder); fs.writeFileSync(path.join(video.folder, 'script.md'), formatScript(script));
    for (const [i, s] of sources.entries()) { const old = path.join(parent.folder, 'sources', `${finished.script.sources.findIndex((x) => x.url === s.url) + 1}.txt`); if (fs.existsSync(old)) { fs.mkdirSync(path.join(video.folder, 'sources'), { recursive: true }); fs.copyFileSync(old, path.join(video.folder, 'sources', `${i + 1}.txt`)); } }
    let n = 0; const speakWith = async (text) => { const line = lines[n]; n += 1; if (line?.text !== text) throw new Error('the lines of the Short got out of step'); return lineOf(voice, line); };
    const film = parent.details.footage ? await footageFor({ script, cutFrom: { script: path.join(parent.folder, 'script.md'), format: parent.details.format }, keepFor: path.join(video.folder, 'script.md'), format: 'short', video: video.id, ai: false, onProgress }) : null;
    const details = await new ProductionManagementAgent({ settings, speakWith }).produce(film ? { ...script, footage: film } : script, video.folder, { format: 'short', theme: parent.details.theme, colors: parent.details.colors, face: 'off', facts, pace: ready.pace, voice: parent.details.voice, onProgress: (name, part) => { step = name === 'Speaking the script' ? 'Cutting the voice' : name; onProgress(step, part); } });
    remember(video.id, details.footage?.keys ?? []); const said = new Set(lines.map((l) => l.text)); const done = db.update(video.id, { status: 'draft', details: { ...details, from, listenTo: (parent.details.listenTo ?? []).filter((l) => said.has(l.text)), plain: ready.changed }, error: null });
    try { await checkVideo(done); } catch (error) { log.warn(`The boring check didn't run: ${error.message}`, error); }
    log.ok(`Short ready to review: ${path.join(video.folder, 'video.mp4')}`); return done;
  } catch (error) { db.update(video.id, { status: 'failed', details: { step, from }, error: error.message }); throw error; } finally { dropCuts(video.folder); }
}

// A picture beside the script goes along, so the Short's folder is complete by itself.
function keepPictures(script, folder) {
  for (const s of script.scenes) { const file = s.imageFile ?? s.clipFile; if (!file) continue; const name = `${path.basename(path.dirname(file)).slice(0, 12)}-${path.basename(file)}`; const to = path.join(folder, name); if (!fs.existsSync(to)) try { fs.linkSync(file, to); } catch { fs.copyFileSync(file, to); } s[s.kind] = name; }
}
