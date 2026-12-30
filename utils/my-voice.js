// Your own voice. The recording and everything made from it stay in data/my-voice
// on this PC. Only use a voice whose owner said yes.
//
// A copied voice can misread or invent words, so every sentence is played to a
// speech recognizer and spoken again if it came out wrong.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { soundsSame } from './sound-alikes.js';
import { createRequire } from 'node:module';
import { loadSettings, paths, writeJsonFile } from './config.js';
import { ffmpeg } from './ffmpeg.js';
import { readWav, writeWav, trimSilence } from './wav.js';
import { hasPack, packFile } from './packs.js';
import { sayNumbers } from './say-numbers.js';
import { pitchOf } from './pitch.js';
import { toneOf } from './tone.js';
import { UserError } from './logger.js';

const RATE = 24000; const TRIES = 10; const USED_SECONDS = 20;
export const folder = () => path.join(paths.data, 'my-voice');
const sample = () => path.join(folder(), 'voice.wav');
export const haveSample = () => fs.existsSync(sample());
export const READ_THIS = `Hey, thanks for stopping by. I'm recording this in a quiet room, in my normal voice, the way I'd talk to a friend across the table. Some days I'm up early with a coffee, and some nights I'm still fixing things at two in the morning. Either way, I like to know how stuff works, and I like to explain it without making it sound harder than it is. So that's the plan here. Straight answers, real sources, and no fluff.`;

// 'best' or 'fast', from the settings.
export const copierPack = () => (loadSettings().voiceCopier === 'fast' ? 'copyfast' : 'copy');

export function myVoiceProblem() {
  if (!fs.existsSync(sample())) return 'Your voice isn\'t added yet. Open Setup and record it there.';
  if (!hasPack(copierPack()) || !hasPack('listener')) return 'The files for your voice aren\'t downloaded yet. Open Setup and get them there.';
  return null;
}
export const myVoiceKey = () => crypto.createHash('sha256').update(`whole sample 6 ${copierPack()}`).update(fs.readFileSync(sample())).digest('hex').slice(0, 16);

const FRAME = Math.round(RATE * 0.03);
function levelsOf(samples) {
  const levels = [];
  for (let i = 0; i + FRAME <= samples.length; i += FRAME) { let sum = 0; for (let j = i; j < i + FRAME; j += 1) sum += samples[j] * samples[j]; levels.push(20 * Math.log10(Math.sqrt(sum / FRAME) / 32768 + 1e-6)); }
  return levels;
}
const at = (list, p) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * p)] ?? -120;

// Looks at the recording itself. Whatever is wrong with it ends up in every video.
export function judge(samples) {
  const levels = levelsOf(samples); const loud = at(levels, 0.9); const tips = []; const problems = [];
  // A phone's noise filter writes perfect silence. That says nothing about the room, so leave it out.
  const quiet = at(levels.filter((l) => l > -95), 0.05); const speech = levels.filter((l) => l > loud - 25).length * 0.03;
  let clipped = 0; for (const v of samples) if (Math.abs(v) >= 32700) clipped += 1;
  if (speech < 10) problems.push(`there are only ${speech.toFixed(0)} seconds of talking, and it needs at least 10 (30 is better)`);
  if (loud < -55) problems.push('it is too quiet to use. Move closer to the mic or turn it up'); else if (loud < -34) tips.push('It is quiet. I turned it up, but a recording closer to the mic would copy better.');
  if (clipped > samples.length * 0.0001) problems.push('it is too loud and crackles. Move back or turn the mic down');
  if (loud - quiet < 20) problems.push('there is too much background noise. Turn off fans and music, and leave a short pause between sentences');
  const pitch = pitchOf(samples, RATE); if (pitch && pitch.range < 5) tips.push('Your voice stays on nearly one note here, so the copy will sound flat. Record it again the way you talk to a friend, with your normal ups and downs.');
  // Clean speech measured here had -12 to -22 dB between 2 and 3 kHz. Below that, or with a
  // dip there and more above it, the voice sounds boxed in, and so does its copy.
  const tone = toneOf(samples, RATE); const boxy = Boolean(tone) && (tone.clear < -23 || (tone.clear < -20 && tone.air > tone.clear + 6));
  if (boxy) tips.push('It sounds boxy or muffled, and the copy will too, like someone pinching your nose. That is usually the mic, or Windows cleaning up the sound. A recording made on your phone, close to your mouth, is often much better.');
  return { problems, tips, boxy, speechSeconds: speech, loudness: loud, noise: quiet };
}

// Speech at one steady level, however quiet the mic was. The few loudest peaks are rounded off.
export function evenLevel(samples) {
  const gain = Math.min(100, 10 ** ((-20 - at(levelsOf(samples), 0.85)) / 20)); const top = (a) => (a < 0.7 ? a : 0.7 + 0.29 * Math.tanh((a - 0.7) / 0.29));
  return Int16Array.from(samples, (v) => { const y = v / 32768 * gain; return Math.sign(y) * top(Math.abs(y)) * 32767; });
}

// The copier hears 20 seconds, so give it the best 20: long gaps closed up, and
// the stretch with the most, and the strongest, talking in it.
export function bestStretch(samples, seconds = USED_SECONDS) {
  const levels = levelsOf(samples); const loud = at(levels, 0.9); const keep = []; let gap = 0;
  levels.forEach((l, i) => { gap = l > loud - 25 ? 0 : gap + 1; if (gap <= 10) keep.push(i); });
  const joined = new Int16Array(keep.length * FRAME); keep.forEach((i, n) => joined.set(samples.subarray(i * FRAME, (i + 1) * FRAME), n * FRAME));
  const want = Math.floor(seconds * RATE / FRAME);
  const strength = keep.map((i) => Math.max(0, levels[i] - loud + 25)); let best = [0, -1];
  for (let s = 0; s + want <= keep.length; s += 1) {
    if (s > 0 && strength[s - 1] > 0) continue; // start in a pause, not inside a word
    let sum = 0; for (let k = s; k < s + want; k += 1) sum += strength[k]; if (sum > best[1]) best = [s, sum];
  }
  // End in a pause too. A sample that stops inside a word makes the copy swallow
  // the first word of every line.
  let end = Math.min(keep.length, best[0] + want); const start = best[0]; const quiet = (i) => strength[i] < 5;
  for (let k = end; k > start + (end - start) * 0.6; k -= 1) if (quiet(k - 1) && quiet(k - 2) && quiet(k - 3)) { end = k; break; }
  const out = new Int16Array((end - start) * FRAME + Math.round(RATE * 0.25)); out.set(joined.subarray(start * FRAME, end * FRAME)); return out;
}

// The same check the page shows before anything is made from a recording.
export async function checkRecording(file) {
  const temp = path.join(folder(), `check.${process.pid}.wav`); fs.mkdirSync(folder(), { recursive: true });
  try { try { await ffmpeg(['-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-t', '600', '-c:a', 'pcm_s16le', temp]); } catch (error) { if (error.code === 'missing_program') throw error; throw new UserError('That file has no sound I can read. Use a .wav, .m4a or .mp3 recording.', 'bad_sample'); } const { problems, tips, boxy, speechSeconds } = judge(readWav(temp).samples); return { problems, tips, boxy, speechSeconds }; } finally { fs.rmSync(temp, { force: true }); }
}

// `from` is the second to start copying at, for someone who knows their best part.
export async function addMyVoice(file, { mine, from = null, print = console.log } = {}) {
  if (mine !== true) throw new UserError(`Say whose voice it is first. If it is your own, or its owner told you that you can use it this way, run: node cli.js my-voice "${file}" --mine yes`, 'needs_answer');
  if (!fs.existsSync(file)) throw new UserError(`There is no recording at ${file}`, 'not_found');
  fs.mkdirSync(folder(), { recursive: true }); const temp = path.join(folder(), 'checking.wav');
  try {
    try { await ffmpeg(['-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', temp]); } catch { throw new UserError('That file has no sound I can read. Use a .wav, .m4a or .mp3 recording.', 'bad_sample'); }
    const raw = readWav(temp).samples; const result = judge(raw);
    if (result.problems.length) throw new UserError(`This recording won't copy well: ${result.problems.join('; ')}. Record it again.`, 'bad_sample');
    // Turn it up to a normal level and keep the part the copier uses.
    const level = evenLevel(raw); const start = from === null ? 0 : Math.round(from * RATE);
    if (from !== null && !(from >= 0 && raw.length - start >= RATE * 10)) throw new UserError(`The recording is ${Math.floor(raw.length / RATE)} seconds long, so start at ${Math.max(0, Math.floor(raw.length / RATE) - 10)} or earlier. The copy needs at least 10 seconds.`, 'bad_sample');
    const kept = from === null ? bestStretch(level) : level.slice(start, start + USED_SECONDS * RATE);
    writeWav(temp, kept, RATE); fs.renameSync(temp, sample());
    writeJsonFile(path.join(folder(), 'about.json'), { addedAt: new Date().toISOString(), ownersOk: true, seconds: kept.length / RATE });
    for (const tip of result.tips) print(tip);
    print(`Your voice is saved on this PC only, in ${folder()}`);
  } finally { fs.rmSync(temp, { force: true }); }
}
export function forgetMyVoice() { fs.rmSync(folder(), { recursive: true, force: true }); fs.rmSync(path.join(paths.data, 'voice-cache', 'mine'), { recursive: true, force: true }); }

// The encoder that comes with the copier cuts every sample to 24,960 numbers: one second. That
// length was fixed by accident when the file was made, and with one second the copy barely
// sounds like its owner. It is a single number near the start of the file, so set it to the
// length of this sample. Nothing else in the file changes.
const PIECE = 1920;
export function hearAll(file, length) {
  const f = fs.openSync(file, 'r+');
  try {
    const head = Buffer.alloc(2000); fs.readSync(f, head, 0, head.length, 0); const name = head.indexOf('/Constant_2_output_0', head.indexOf('/Constant_1_output_0')); const mark = Buffer.from([0x10, 0x07, 0x4a, 0x08]); const spot = name < 0 ? -1 : head.indexOf(mark, name);
    const now = spot < 0 || spot - name > 80 ? 0n : head.readBigInt64LE(spot + 4); if (now < 1920n || now % 1920n !== 0n || now > 9600000n) throw new Error('The voice copier is not the version this was made for.');
    const want = BigInt(Math.ceil(length / PIECE) * PIECE); if (now === want) return false; const eight = Buffer.alloc(8); eight.writeBigInt64LE(want); fs.writeSync(f, eight, 0, 8, spot + 4); return true;
  } finally { fs.closeSync(f); }
}

let engines = null;
function load() {
  if (engines) return engines; const sherpa = createRequire(import.meta.url)('sherpa-onnx-node'); const pack = copierPack(); const c = (f) => packFile(pack, f); const small = pack === 'copyfast' ? '.int8' : ''; const l = (f) => packFile('listener', f); const r = readWav(sample());
  hearAll(c('encoder.onnx'), r.samples.length);
  engines = {
    sherpa, reference: Float32Array.from(r.samples, (v) => v / 32768),
    copier: new sherpa.OfflineTts({ model: { pocket: { lmFlow: c(`lm_flow${small}.onnx`), lmMain: c(`lm_main${small}.onnx`), encoder: c('encoder.onnx'), decoder: c(`decoder${small}.onnx`), textConditioner: c('text_conditioner.onnx'), vocabJson: c('vocab.json'), tokenScoresJson: c('token_scores.json'), voiceEmbeddingCacheCapacity: 2 }, numThreads: 4, provider: 'cpu' }, maxNumSentences: 1 }),
    listener: new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { whisper: { encoder: l('base.en-encoder.int8.onnx'), decoder: l('base.en-decoder.int8.onnx') }, tokens: l('base.en-tokens.txt'), numThreads: 4, provider: 'cpu' } }),
  };
  return engines;
}

// The recognizer wants 16,000 samples a second. Two for every three, each an average.
function to16k(samples) {
  const out = new Float32Array(Math.floor(samples.length * 2 / 3));
  for (let i = 0; i < out.length; i += 1) { const at0 = i * 1.5; const j = Math.floor(at0); const f = at0 - j; const a = samples[Math.max(0, j - 1)]; const b = samples[j]; const c = samples[j + 1] ?? b; const d = samples[j + 2] ?? c; out[i] = ((a + b + c) * (1 - f) + (b + c + d) * f) / 3 / 32768; }
  return out;
}

// The copier garbles whatever comes first, so it says a warm-up sentence first, and
// that gets cut off. Some takes leave a clear pause after it (a fifth of a second or
// more). Others run straight on, with a gap no longer than the ones inside words.
const LEAD = 'Let me tell you something';
export function pausesIn(samples) {
  const loud = []; const step = RATE / 100; let top = 1;
  for (let i = 0; i + step <= samples.length; i += step) { let sum = 0; for (let k = 0; k < step; k += 1) sum += samples[i + k] ** 2; loud.push(Math.sqrt(sum / step)); top = Math.max(top, loud.at(-1)); }
  // A noisy recording gives a voice with noise in its pauses, so "quiet" depends on it.
  const floor = [...loud].sort((x, y) => x - y)[Math.floor(loud.length * 0.05)] ?? 0; const line = Math.min(top * 0.15, Math.max(top * 0.05, floor * 2));
  const quiet = (i) => loud[i] < line; let at = 0; while (at < loud.length && quiet(at)) at += 1;
  const found = []; const limit = Math.min(loud.length, at + 260);
  while (at < limit) {
    const from = at; while (at < loud.length && quiet(at)) at += 1; const long = at - from;
    if (at < loud.length && long >= 7) found.push({ long: long >= 20, at: Math.max(from + Math.floor(long / 2), at - 6) * step }); if (long === 0) at += 1;
  }
  return found;
}

const NUMBER = /^(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|point|percent|dollar|cent|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|[a-z]+teenth|twentieth|thirtieth)$/;
// The listener writes "$5 million scam" whether it heard dollar or dollars, so they count as one.
// So do "five to ten dollars" and "five dollars to ten dollars".
const plain = (t) => (sayNumbers(t).toLowerCase().replace(/ dollars? to (?=[a-z ]+ dollars?\b)/g, ' to ').replace(/[’']/g, '').match(/[a-z0-9]+/g) ?? []).map((w) => (w === 'dollars' ? 'dollar' : w === 'cents' ? 'cent' : w));

// Nobody can spell every name from its sound, and the listener can't either: "Raodu" comes back as
// "Raudou". So a word with a capital counts as heard when something that sounds the same stands in its
// place, in one piece or in up to three. Figures never get that.
const bones = (w) => { const t = w.replace(/^ps/, 's').replace(/^[kg]n/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/gh/g, '').replace(/tch|ch|sh/g, 'j').replace(/th/g, 't').replace(/ck|q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/d/g, 't').replace(/b/g, 'p').replace(/g/g, 'k').replace(/v/g, 'f').replace(/(.)\1+/g, '$1'); return `${/^[aeiouy]/.test(t) ? 'a' : ''}${t.replace(/[aeiouyhw]/g, '')}`; };
const steps = (a, b) => { let row = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
const alike = (name, said) => { const k = bones(name); if (Math.abs(name.length - said.length) > 3) return false; return k.length < 2 ? steps(name, said) <= 1 : bones(said) === k || (k.length > 2 && steps(name, said) <= Math.max(1, Math.floor(name.length / 5))); };
function namesHeard(meant, a, b) {
  // The first word of a sentence always has a capital. It is a name when the next one has a capital too.
  const names = new Set([...meant.matchAll(/\p{Lu}[\p{L}'’]+/gu)].filter((m) => (m.index > 0 && !/[.!?:"“]\s*$/.test(meant.slice(0, m.index))) || /^\s+\p{Lu}\p{Ll}/u.test(meant.slice(m.index + m[0].length))).map((m) => m[0]).flatMap((n) => plain(n)).filter((n) => n.length > 2 && !NUMBER.test(n))); let out = [...b]; let any = false;
  a.forEach((w, i) => { if (!names.has(w) || out.includes(w)) return; let best = null; for (let n = 1; n <= 3; n += 1) for (let j = Math.max(0, i - 2); j <= Math.min(out.length - n, i + 2); j += 1) { const span = out.slice(j, j + n); if (span.some((x) => NUMBER.test(x) || a.includes(x)) || !alike(w, span.join(''))) continue; const far = steps(w, span.join('')); if (!best || far < best.far) best = { far, j, n }; } if (best) { out = [...out.slice(0, best.j), w, ...out.slice(best.j + best.n)]; any = true; } }); return { words: out, any };
}

// The same for words that sound exactly alike, like "hole" and "whole", and for one word written as two
// or the other way round, like "re-pair" and "repair". A word that is only close is still wrong.
function twinsHeard(a, said) {
  let out = [...said]; let any = false; const times = (w, x) => w.reduce((n, y) => n + (y === x ? 1 : 0), 0); const spare = (x) => times(out, x) > times(a, x);
  for (let i = 0; i < a.length; i += 1) {
    if (times(out, a[i]) >= times(a, a[i])) continue; const at = [i, i - 1, i + 1, i - 2, i + 2].find((j) => j >= 0 && j < out.length && spare(out[j]) && soundsSame(a[i], out[j]));
    if (at !== undefined) { out[at] = a[i]; any = true; continue; }
    const two = [i, i - 1, i + 1, i - 2, i + 2].find((j) => j >= 0 && j + 1 < out.length && out[j] + out[j + 1] === a[i]); if (two !== undefined) { out.splice(two, 2, a[i]); continue; }
    if (i + 1 < a.length) { const one = [i, i - 1, i + 1, i - 2, i + 2].find((j) => j >= 0 && j < out.length && out[j] === a[i] + a[i + 1] && !NUMBER.test(a[i]) && !NUMBER.test(a[i + 1])); if (one !== undefined) out.splice(one, 1, a[i], a[i + 1]); }
  } return { words: out, any };
}

// One small word turns a line around: "likely" for "unlikely", or a "not" that went missing. However few
// words are wrong, that is never good enough. "No" and "know" sound the same, so those are let through.
const NOT = /^(?:not|no|never|none|nothing|nobody|neither|cannot|without|(?:ca|wo|do|is|are|was|were|does|did|has|have|had|could|should|would|must|need|ai)nt)$/; const UN = /^(?:un|in|im|il|ir|dis|non)(?=[a-z]{4})/;
const SIDES = [['more', 'less'], ['up', 'down'], ['higher', 'lower'], ['high', 'low'], ['rise', 'fall'], ['rises', 'falls'], ['rose', 'fell'], ['buy', 'sell'], ['bought', 'sold'], ['before', 'after'], ['above', 'below'], ['over', 'under'], ['increase', 'decrease'], ['increased', 'decreased'], ['gain', 'loss'], ['win', 'lose'], ['won', 'lost'], ['true', 'false'], ['good', 'bad'], ['with', 'without'], ['always', 'never'], ['can', 'cant'], ['will', 'wont'], ['on', 'off'], ['start', 'stop'], ['starts', 'stops'], ['started', 'stopped'], ['left', 'right'], ['early', 'late'], ['earlier', 'later'], ['sooner', 'later'], ['first', 'last'], ['open', 'close'], ['open', 'shut'], ['opened', 'closed'], ['in', 'out'], ['inside', 'outside'], ['all', 'none'], ['all', 'half'], ['everybody', 'nobody'], ['everyone', 'nobody'], ['somebody', 'nobody'], ['cheap', 'expensive'], ['hot', 'cold'], ['push', 'pull'], ['tighten', 'loosen'], ['safe', 'unsafe'], ['legal', 'illegal'], ['fast', 'slow'], ['faster', 'slower'], ['big', 'small'], ['best', 'worst'], ['better', 'worse'], ['most', 'least'], ['gains', 'losses'], ['profit', 'loss'], ['add', 'remove'], ['front', 'back'], ['top', 'bottom'], ['old', 'new'], ['yes', 'no']];
export function turnedAround(a, b) {
  const many = (w, x) => w.filter((y) => y === x).length; const sounds = Math.max(0, many(b, 'know') - many(a, 'know')) - Math.max(0, many(a, 'know') - many(b, 'know')); if (a.filter((w) => NOT.test(w)).length !== b.filter((w) => NOT.test(w)).length + sounds) return true;
  const only = (x, y) => x.filter((w) => !y.includes(w)); const [gone, came] = [only(a, b), only(b, a)]; const bare = (w) => w.replace(UN, '');
  return gone.some((w) => came.some((x) => (bare(w) === x || bare(x) === w) || SIDES.some(([s, t]) => (w === s && x === t) || (w === t && x === s))));
}

// "About 279 billion" comes back as "$279 billion", and "3 or 4%" as "3% or 4%": the listener adds the unit
// it expects. So a dollar, percent or cent that only one side has is no fault while the numbers are the
// same and in the same order. Another number, or one unit for another, still is.
const UNIT = /^(?:percent|dollar|cent)$/;
function unitsApart(w) { const numbers = []; const units = new Map(); w.forEach((x, i) => { if (!NUMBER.test(x)) return; if (!UNIT.test(x)) numbers.push(x); else if (numbers.length && !units.has(numbers.length)) units.set(numbers.length, { unit: x, i }); else units.set(`${numbers.length}/${i}`, { unit: x, i }); }); return { numbers: numbers.join(' '), units }; }
function sameFigures(a, b) {
  const [p, q] = [unitsApart(a), unitsApart(b)]; if (p.numbers !== q.numbers) return { ok: false, extra: [] };
  if ([...p.units].some(([at, { unit }]) => q.units.has(at) && q.units.get(at).unit !== unit)) return { ok: false, extra: [] };
  const extra = [...q.units].filter(([at]) => !p.units.has(at)).map(([, u]) => u.i); const gone = [...p.units].filter(([at]) => !q.units.has(at)).length;
  return { ok: !(extra.length && gone), extra }; // one went and another came: it moved to another number
}
// What the listener wrote, without the units it added by itself.
const withoutAdded = (a, b) => { const { ok, extra } = sameFigures(a, b); return ok && extra.length ? b.filter((_, i) => !extra.includes(i)) : b; };

// What was heard against what was meant. A wrong figure always fails. named: a name, or a word with a twin, was only heard alike.
export function compare(meant, heard) {
  const a = plain(meant); const n = namesHeard(meant, a, plain(heard)); const t = twinsHeard(a, n.words); const { ok: figuresMatch } = sameFigures(a, t.words); const b = withoutAdded(a, t.words); const any = n.any || t.any; let row = b.map((_, j) => j + 1); row.unshift(0);
  for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  const same = a.join('') === b.join(''); // Run together, so "phone call" and "phonecall" or "X R P" and "XRP" are the same.
  const wrong = same ? 0 : row[b.length] / Math.max(1, a.length);
  return { wrong, ...(!same && turnedAround(a, b) ? { turned: true } : {}), figuresMatch, ...(any ? { named: true, first: b[0] } : {}) };
}

// The same thing heard in try after try points at the listener, not at the voice. It is good enough to go
// on when every word that differs sounds nearly like the one that was meant and none is missing. The
// line is listed for the owner then. A figure or a word that turns the line around never gets here.
export function likelyMisheard(meant, heard) {
  const a = plain(meant); const b = withoutAdded(a, twinsHeard(a, namesHeard(meant, a, plain(heard)).words).words); if (a.length !== b.length) return false; const off = a.flatMap((w, i) => (w === b[i] ? [] : [[w, b[i]]]));
  return off.length <= Math.max(1, Math.floor(a.length / 3)) && off.every(([w, x]) => { const [p, q] = [bones(w), bones(x)]; return !NUMBER.test(w) && !NUMBER.test(x) && steps(p, q) <= 1 && steps(w, x) <= Math.max(2, Math.ceil(w.length / 2)) && p[0] === q[0]; });
}
const SAME_AGAIN = 6; // of the ten tries

export function speakAsMe(text, { say, hear } = {}) {
  const words = sayNumbers(text); const count = words.split(' ').length; const e = say ? null : load();
  const speak = say ?? ((t, seed) => Int16Array.from(e.copier.generate({ text: t, generationConfig: new e.sherpa.GenerationConfig({ speed: 1, referenceAudio: e.reference, referenceSampleRate: RATE, numSteps: 5, extra: { max_reference_audio_len: USED_SECONDS + 5, seed } }) }).samples, (v) => Math.max(-1, Math.min(1, v)) * 32767));
  const listen = hear ?? ((samples) => { const s = e.listener.createStream(); s.acceptWaveform({ sampleRate: 16000, samples: to16k(samples) }); e.listener.decode(s); return e.listener.getResult(s).text; });
  const first = plain(text)[0]; const lead = plain(LEAD).join(''); let best = null; let near = null; let last = null; let whole = ''; const again = new Map(); let now = -1;
  const check = (cut) => {
    const samples = trimSilence(cut, RATE); const seconds = samples.length / RATE;
    if (seconds < count / 6 || seconds > count * 0.9 + 2) return null; // cut off, or rambling on
    const heard = listen(samples); last = heard; const { wrong, turned = false, figuresMatch, named = false, first: at0 = plain(heard)[0] } = compare(text, heard); if (!figuresMatch || turned) return null;
    // An extra or missing first word is the usual fault, so it always counts.
    return { samples, heard, named, starts: at0 === first, wrong: at0 === first ? wrong : Math.max(wrong, 0.1) };
  };
  // Once for each try, and only for a cut at a clear place.
  const tally = (cut) => { if (!cut) return; const key = plain(cut.heard).join(' '); const had = again.get(key); if (!had) again.set(key, { n: 1, now, cut: { ...cut, named: true } }); else if (had.now !== now) { had.n += 1; had.now = now; } };
  for (let n = 0; n < TRIES && !(best?.wrong <= 0.05); n += 1) {
    now = n;
    // Dots make it pause more often than a full stop. The first tries are always the
    // same ones, the later ones differ, so pressing Make again is a new chance.
    const take = speak(`${LEAD}${n % 3 === 2 ? '.' : '...'} ${words}`, n < 4 ? 42 + n * 101 : 1000 + Math.floor(Math.random() * 1e6)); const pauses = pausesIn(take);
    // Latest first: the shortest cut that is still heard whole has no leftover in front.
    for (const { at: start } of pauses.filter((p) => p.long).reverse()) { const cut = check(take.slice(start)); tally(cut); if (cut && (!best || cut.wrong < best.wrong)) best = cut; if (best?.wrong <= 0.05) break; }
    if (best?.wrong <= 0.05 || pauses.some((p) => p.long)) continue;
    // No clear pause. A short gap counts only when the warm-up is heard whole before it
    // and the line whole after it, and no other gap fits as well. If two do, one of them
    // is inside a word or after the first one, and there is no telling which.
    const fits = []; const almost = []; for (const { at: start } of pauses) { if (plain(listen(take.slice(0, start))).join('') !== lead) continue; const cut = check(take.slice(start)); if (cut?.wrong <= 0.05) fits.push(cut); else if (cut?.starts) almost.push(cut); }
    // Starts with the right word and differs by a word or so: good enough when no try does better.
    if (!fits.length && almost.length === 1) tally(almost[0]); if (!fits.length && almost.length === 1 && almost[0].wrong < (near?.wrong ?? 0.25)) [near] = almost;
    if (fits.length === 1) [best] = fits; else if (!last || !best) whole = listen(take);
  }
  // Names the recognizer can't spell cost a word or so. More than that is a misreading.
  if (best && best.wrong <= 0.25) return best; if (near) return near;
  const often = [...again.values()].sort((x, y) => y.n - x.n)[0]; if (often?.n >= SAME_AGAIN && likelyMisheard(text, often.cut.heard)) return often.cut;
  const both = plain(whole).join(''); const ranOn = both.startsWith(lead) && compare(text, plain(whole).slice(plain(LEAD).length).join(' ')).wrong <= 0.05;
  throw new UserError(ranOn ? `Your copied voice said this line right, but ran its warm-up words into it ${TRIES} times, so there was no clean place to cut: "${text}". The words are fine. Press Make this video again, and it carries on from this line with new tries. If it keeps happening, record your voice again with a short pause between sentences.`
    : `Your copied voice didn't say this line right in ${TRIES} tries: "${text}" (last heard: "${last ?? (whole || 'nothing usable')}"). Reword the line, or pick another voice.`, 'misread');
}
