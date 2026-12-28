// The finished sound of a video: the voice made even, music that steps back when somebody
// talks, small effects, and one loudness for YouTube. The voice always wins.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg } from './ffmpeg.js';
import { filter, loadKit, playInto, R, SONGS, writeSong } from './music.js';
import { effectVoices, moments } from './effects.js';
import { ownSong } from './my-music.js';
import { writeJsonFile } from './config.js';
import { UserError } from './logger.js';

export const LOUD = -14; // LUFS. YouTube turns louder videos down to about this and leaves quieter ones alone.
const TOP = -1.5; // the highest peak, in dBTP. AAC adds a little on top of what goes in.
// How far the music stays under the voice, in LU. 19 is about a quarter as loud to the ear.
export const VOLUMES = { soft: 24, normal: 19, loud: 15 };
const ALONE = 8; // how much it comes up when nobody talks
export const MUSIC = ['off', 'auto', ...Object.keys(SONGS)];

export function checkMusic(value) { if (MUSIC.includes(value) || /^own:[a-f0-9]{16}$/.test(value ?? '')) return value; throw new UserError(`The music must be one of: ${MUSIC.join(', ')}, or one of your own songs.`); }

/* which song, and how each scene feels */
const DARK = /\b(?:scam\w*|steal\w*|stole\w*|thie\w+|fraud\w*|fak(?:e|ed|es|ing)|hack\w*|attack\w*|threat\w*|danger\w*|warn\w*|victim\w*|los(?:e|es|t|ing|s)|risk\w*|prison|jail|crim\w+|crash\w*|collaps\w*|debt|drain\w*|malware|phish\w*|begg?\w*|cry\w*|afraid|scar(?:y|ed)|dead|death|die[sd]?|war|kidnap\w*|trap\w*|never|panic\w*|rob\w*)\b/gi;
const BRIGHT = /\b(?:protect\w*|safe\w*|secure\w*|stop\w*|fix\w*|win\w*|won|grow\w*|gain\w*|great|good|easy|free|help\w*|save[sd]?|better|best|new|learn\w*|build\w*|start\w*|works?|check\w*|keep\w*|tell|set|pick|simple|together|smart\w*)\b/gi;
const TOPICS = { tech: /\b(?:crypto\w*|bitcoin|btc|xrp\w*|ledger\w*|blockchain|token\w*|wallet\w*|ai|quantum|chip\w*|software|app|apps|code|coding|data|network\w*|vpn|router\w*|encrypt\w*|passkey\w*|computer\w*|server\w*|qubit\w*|robot\w*)\b/gi, serious: /\b(?:grief|funeral\w*|death|died|estate|probate|inherit\w*|court|lawsuit|bible|scripture|faith|prayer|history|memorial)\b/gi, curious: /\b(?:how|why|what|science|discover\w*|experiment\w*|physics|space|ancient|study|research\w*|works|explained|secret\w*)\b/gi, upbeat: /\b(?:tips?|win\w*|best|easy|fun|build\w*|make|grow\w*|save|success\w*|love|celebrat\w*|launch\w*)\b/gi };
const count = (text, find) => text.match(find)?.length ?? 0;

export function pickMood(script) {
  const head = `${script.title} ${script.title} ${script.description} ${(script.tags ?? []).join(' ')}`; const body = script.scenes.map((s) => `${s.heading} ${s.narration}`).join(' '); const words = Math.max(40, body.split(/\s+/).length); const rate = (find) => count(head, find) * 1.2 + count(body, find) / words * 100;
  const score = { tense: rate(DARK) * 0.75, tech: rate(TOPICS.tech), serious: rate(TOPICS.serious) * 0.8, curious: rate(TOPICS.curious) * 0.6, upbeat: rate(TOPICS.upbeat) * 0.7, calm: 1.6 }; return Object.keys(score).sort((a, b) => score[b] - score[a])[0];
}
export function sectionsFor(script, timeline) {
  const n = script.scenes.length; const list = script.scenes.map((s, i) => {
    const text = `${s.heading} ${(s.items ?? []).join(' ')} ${s.narration}`; const words = Math.max(12, text.split(/\s+/).length); const mood = (count(text, BRIGHT) * 0.8 - count(text, DARK)) / words * 100 + (s.kind === 'steps' ? 1.5 : 0) + (i === n - 1 ? 2.5 : 0); const feel = mood > 1.5 ? 'bright' : mood < -2 ? 'dark' : 'even';
    // Quiet at the start, a rise through the middle, a breath now and then, and calm at the end.
    const rise = 0.5 + 0.28 * Math.min(1, i / Math.max(1, n - 2)); const energy = i === 0 ? 0.32 : i === n - 1 ? 0.5 : n > 4 && i % 4 === 3 ? 0.38 : s.kind === 'number' ? rise + 0.08 : rise; return { start: timeline.scenes[i].start, feel, energy };
  });
  // Very short scenes share a section, or the music would never settle.
  return list.filter((s, i) => i === 0 || (timeline.scenes[i].end - s.start > 3 && s.start > 4) || i === n - 1).filter((s, i, all) => i === 0 || s.start - all[i - 1].start > 4);
}

/* loudness */
export async function measure(input, filters = [], output = null) {
  const { stderr } = await ffmpeg([...input, '-af', [...filters, `ebur128=framelog=quiet${output ? ':peak=true' : ''}`].join(','), ...(output ?? ['-f', 'null', '-'])]); const end = stderr.slice(stderr.lastIndexOf('Summary:')); const num = (find) => Number(find.exec(end)?.[1]); return { loud: num(/I:\s+(-?[\d.]+|-inf) LUFS/), top: num(/Peak:\s+(-?[\d.]+|-?inf) dBFS/) };
}
const raw = (file) => ['-f', 's16le', '-ar', String(R), '-ac', '2', '-i', file];

/* how loud the music may be, moment by moment */
// Points [time, level], 0 while somebody talks and 1 when nobody does. Short breaths between
// two lines only lift it a little, so it never pumps.
export function room(timeline, seconds) {
  const said = timeline.scenes.flatMap((s) => s.sentences).filter((s) => s.end > s.start); const points = []; let end = 0; const put = (t, v) => points.push([t, v]);
  put(0, said.length ? 0.55 : 1);
  for (const s of said) { const gap = s.start - end; if (end > 0 && gap > 0.6) { const up = gap > 2 ? 1 : 0.12 + (gap - 0.6) / 1.4 * 0.5; const rise = Math.min(0.7, gap * 0.4); put(end + 0.1, 0); put(end + 0.1 + rise, up); put(Math.max(end + 0.1 + rise, s.start - Math.min(0.4, gap * 0.35)), up); put(s.start - 0.03, 0); } else if (end === 0 && s.start > 0.8) { put(Math.max(0, s.start - 0.5), 0.9); put(s.start - 0.03, 0); } else if (end === 0) put(Math.max(0.05, s.start), 0); end = Math.max(end, s.end); }
  if (said.length && seconds - end > 0.3) { put(end, 0); put(Math.min(seconds, end + 0.5), 0.85); put(seconds, 0.85); } return points;
}
export function levelAt(points) { let k = 0; return (t) => { while (k + 1 < points.length && points[k + 1][0] <= t) k += 1; const [a, x] = points[k]; const next = points[k + 1]; if (!next) return x; const f = Math.min(1, Math.max(0, (t - a) / Math.max(1e-6, next[0] - a))); return x + (next[1] - x) * (0.5 - 0.5 * Math.cos(Math.PI * f)); }; }

// Reads a stretch of a sound file, quiet past its end.
function reader(file) {
  const f = fs.openSync(file, 'r'); const { size } = fs.fstatSync(f); return { seconds: size / 4 / R, read(at, into) { into.fill(0); if (at * 4 < size) fs.readSync(f, into, 0, Math.min(into.byteLength, size - at * 4), at * 4); }, close: () => fs.closeSync(f) };
}
// Your own song, started over with a soft join when the video is longer.
function looped(file, total) {
  const r = reader(file); const length = Math.floor(r.seconds * R); const join = Math.min(Math.round(R * 2.5), Math.floor(length / 4)); const turn = length - join; const a = new Int16Array(R * 2); const b = new Int16Array(R * 2); if (length >= total) return r;
  return { close: r.close, read(at, into) {
    into.fill(0); const n = into.length / 2; let done = 0;
    while (done < n) { const here = at + done; const lap = Math.floor(here / turn); const pos = here - lap * turn; const many = Math.min(n - done, turn - pos); const x = a.subarray(0, many * 2); r.read(pos, x); const over = lap > 0 && pos < join; if (over) r.read(turn + pos, b.subarray(0, many * 2)); for (let i = 0; i < many; i += 1) { const p = pos + i; const up = over && p < join ? Math.sin(p / join * Math.PI / 2) : 1; const down = over && p < join ? Math.cos(p / join * Math.PI / 2) : 0; for (let c = 0; c < 2; c += 1) into[(done + i) * 2 + c] = x[i * 2 + c] * up + (down ? b[i * 2 + c] * down : 0); } done += many; }
  } };
}

/* everything together */
// Takes the narration in `wav`, puts the finished sound in its place and says what it used.
export async function makeSoundtrack({ script, timeline, wav, folder, music = 'auto', volume = 'normal', effects = true, seed = '', talking = null, busy = [], onProgress = () => {} }) {
  checkMusic(music); if (!Object.hasOwn(VOLUMES, volume)) throw new UserError(`The music volume must be one of: ${Object.keys(VOLUMES).join(', ')}`);
  const { seconds } = timeline; const total = Math.round(seconds * R); const at = (n) => path.join(folder, `sound-${n}.pcm`); const made = ['voice', 'music', 'effects', 'mix'].map(at); let song = null; let used = 0;
  // `talking` is the script's own timing when the picture is one long scene over a video.
  const said = talking ?? timeline; const lastWord = Math.max(...said.scenes.flatMap((s) => s.sentences.map((x) => x.end)), 0); const finish = seconds - lastWord > 6 ? seconds - 2.5 : lastWord; // a video that goes on after the voice keeps its music
  try {
    onProgress('Mixing the sound', 0);
    // The voice: rumble out, loud and soft words closer together.
    await ffmpeg(['-v', 'error', '-i', wav, '-af', 'aresample=48000,aformat=channel_layouts=stereo,highpass=f=70,acompressor=threshold=0.09:ratio=2.6:attack=6:release=140:knee=6', '-f', 's16le', '-ar', String(R), '-ac', '2', at('voice')]);
    const voice = await measure(raw(at('voice'))); if (!(voice.loud > -60)) throw new Error('The narration is silent.');
    onProgress('Mixing the sound', 0.15);
    let bed = null; let bedGain = 0;
    if (music.startsWith('own:')) {
      const own = ownSong(music.slice(4)); await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file,pipe', '-f', 'ogg', '-i', own.file, '-vn', '-t', String(seconds + 5), '-f', 's16le', '-ar', String(R), '-ac', '2', at('music')]); song = { name: own.name, own: true, credit: own.credit };
    } else if (music !== 'off') {
      await loadKit(); const mood = music === 'auto' ? pickMood(script) : music; const s = writeSong(mood, { sections: sectionsFor(script, said), finish, seconds, seed: `${seed} ${script.title}` }); await playInto(at('music'), s.voices, seconds); song = { name: s.name, mood, own: false, bpm: Math.round(s.bpm), credit: '' };
    }
    onProgress('Mixing the sound', 0.55);
    if (song) { const m = await measure(raw(at('music'))); if (m.loud > -60) { bed = looped(at('music'), total); bedGain = LOUD - VOLUMES[volume] - m.loud; } }
    let ticks = null; if (effects && !talking) { const e = await effectVoices(moments(script, said), { seed }); used = e.count; if (used) { await playInto(at('effects'), e.voices, seconds, { wet: 0.4, tone: false }); ticks = reader(at('effects')); } }

    const v = reader(at('voice')); const gv = 10 ** ((LOUD - voice.loud) / 20); const gm = 10 ** (bedGain / 20); const level = levelAt(room(said, seconds)); const out = fs.openSync(at('mix'), 'w'); const N = R; const [a, b, c] = [0, 1, 2].map(() => new Int16Array(N * 2)); const pcm = new Float32Array(N * 2); const L = new Float32Array(N); const Q = new Float32Array(N);
    // A dip in the music where words are told apart, so it can be heard without covering them.
    const dip = [0, 1].map(() => filter('bell', 2300, { q: 0.8, db: -4 })); const tail = Math.min(1.1, Math.max(0.35, (seconds - finish) * 0.7)); const loudClips = busy.map(([x, z]) => [x * R, z * R]);
    try {
      for (let from = 0; from < total; from += N) {
        const n = Math.min(N, total - from); v.read(from, a); if (bed) bed.read(from, b); if (ticks) ticks.read(from, c);
        if (bed) { for (let i = 0; i < n; i += 1) { L[i] = b[i * 2]; Q[i] = b[i * 2 + 1]; } dip[0](L, n); dip[1](Q, n); }
        let g = 0; let near = 1; for (let i = 0; i < n; i += 1) {
          const s = from + i; if (bed && i % 48 === 0) { const t = s / R; near = loudClips.some(([x, z]) => s >= x && s < z) ? 0.35 : 1; g = gm * 10 ** (level(t) * ALONE / 20) * near * Math.min(1, t / 0.25) * Math.min(1, Math.max(0, seconds - t) / tail) ** 1.5; }
          pcm[i * 2] = (a[i * 2] * gv + (bed ? L[i] * g : 0) + (ticks ? c[i * 2] * 0.75 : 0)) / 32768; pcm[i * 2 + 1] = (a[i * 2 + 1] * gv + (bed ? Q[i] * g : 0) + (ticks ? c[i * 2 + 1] * 0.75 : 0)) / 32768;
        }
        fs.writeSync(out, pcm, 0, n * 8);
      }
    } finally { fs.closeSync(out); v.close(); bed?.close(); ticks?.close(); }
    onProgress('Mixing the sound', 0.8);
    // Peaks are caught four times finer than the file, then the level is set once more.
    const from = ['-f', 'f32le', '-ar', String(R), '-ac', '2', '-i', at('mix')]; const catchPeaks = (gain, fine = true) => { const stop = `alimiter=limit=${(10 ** ((TOP - 0.2) / 20)).toFixed(4)}:attack=3:release=80:level=0`; return [`volume=${gain.toFixed(2)}dB`, ...(fine ? ['aresample=192000', stop, 'aresample=48000'] : [stop])]; };
    const done = `${wav}.done.wav`; let now = await measure(from, catchPeaks(0, false)); let gain = 0;
    for (let k = 0; k < 3; k += 1) { gain += LOUD - now.loud; now = await measure(from, catchPeaks(gain), ['-ar', String(R), '-c:a', 'pcm_s16le', done]); if (Math.abs(LOUD - now.loud) <= 0.25) break; }
    fs.rmSync(wav, { force: true }); fs.renameSync(done, wav); onProgress('Mixing the sound', 1);
    const about = { song, volume: song ? volume : null, effects: used, loudness: now.loud, peak: now.top, musicUnderVoice: song ? VOLUMES[volume] : null }; writeJsonFile(path.join(folder, 'sound.json'), about); fs.writeFileSync(path.join(folder, 'sound-credits.txt'), credits(about)); return about;
  } finally { for (const f of [...made, `${wav}.done.wav`]) try { fs.rmSync(f, { force: true, maxRetries: 3 }); } catch { /* cleared with the video */ } }
}

// Kept with every video, so you can answer if anybody ever claims the sound.
export function credits({ song, effects }) {
  const out = ['SOUND USED IN THIS VIDEO', '']; if (!song) out.push('Music: none');
  else if (song.own) out.push(`Music: your own file, "${song.name}"`, song.credit ? `Credit, also in the description: ${song.credit}` : 'You added no credit line. If its license asks for one, add it to the description on YouTube.', 'You said you have the right to use it in videos that earn money. Keep its license page or receipt.');
  else out.push(`Music: "${song.name}", written and played by this program for this video.`, 'It is not a copy of a song from anywhere.');
  if (effects) out.push(`Effects: ${effects}, made by this program.`);
  if ((song && !song.own) || effects) out.push('', 'Some instruments are recordings from the Versilian Community Sample Library by Versilian Studios.', 'License: CC0 1.0, no rights reserved. Free for any use, paid videos included, with no credit needed.', 'https://github.com/sgossner/VCSL', 'https://creativecommons.org/publicdomain/zero/1.0/', '', 'If YouTube ever shows a copyright claim for this music, you can dispute it with the lines above.');
  return `${out.join('\n')}\n`;
}
// The line that has to be in the description. Only a song of yours can need one.
export const creditLine = (about) => (about?.song?.own && about.song.credit ? `Music: ${about.song.credit}` : '');

// A short piece of one song, for the play button on the page.
export async function songSample(mood, file) {
  if (!Object.hasOwn(SONGS, mood)) throw new UserError(`There is no song "${mood}".`); await loadKit(); const s = writeSong(mood, { sections: [{ start: 0, feel: 'even', energy: 0.45 }, { start: 6, feel: 'even', energy: 0.72 }], finish: 17, seconds: 20, seed: 'sample' }); const raw_ = `${file}.pcm`;
  try { await playInto(raw_, s.voices, 20); const { loud } = await measure(raw(raw_)); await ffmpeg(['-v', 'error', ...raw(raw_), '-af', `volume=${(-18 - loud).toFixed(1)}dB,alimiter=limit=0.9:level=0,afade=t=out:st=18.5:d=1.5`, '-f', 'wav', file]); } finally { fs.rmSync(raw_, { force: true }); }
}
