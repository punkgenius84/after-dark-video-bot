// Narration voices.
//   mine        free, offline, a copy of your own voice (node cli.js my-voice).
//   kokoro      free, offline, natural. Needs a one-time download (node cli.js voice).
//   windows     free, built into Windows, sounds robotic.
//   elevenlabs  paid extra, used only when it is chosen by name.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { env } from './config.js';
import { ffmpeg, run } from './ffmpeg.js';
import { readWav, trimSilence } from './wav.js';
import { hasPack, packFile, PACKS } from './packs.js';
import { myVoiceKey, myVoiceProblem, speakAsMe } from './my-voice.js';
import { checkPitch, shiftPitch } from './pitch.js';
import { sayNumbers, spaced } from './say-numbers.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('voice');
export const RATE = 24000;
export const KOKORO_VOICES = { af_heart: 3, af_bella: 2, af_nicole: 6, af_sarah: 9, af_nova: 7, am_adam: 11, am_echo: 12, am_eric: 13, am_fenrir: 14, am_liam: 15, am_michael: 16, am_onyx: 17, am_puck: 18 };

export const kokoroReady = () => hasPack('kokoro');

// "--voice mine" or "--voice af_heart" on one video, without changing the settings.
export function withVoice(settings, voice) {
  if (!voice) return settings;
  if (['mine', 'windows', 'elevenlabs'].includes(voice)) return { ...settings, voiceEngine: voice };
  if (!Object.hasOwn(KOKORO_VOICES, voice)) throw new UserError(`There is no voice "${voice}". Pick one of: mine, ${Object.keys(KOKORO_VOICES).join(', ')}`, 'no_voice');
  return { ...settings, voiceEngine: 'kokoro', voice };
}

export function chooseEngine(settings) {
  const want = settings.voiceEngine;
  // No quiet switch to another voice: if yours can't be used, the job stops and says why.
  if (want === 'mine') { const problem = myVoiceProblem(); if (problem) throw new UserError(problem, 'no_voice'); return want; }
  if (want === 'elevenlabs') { if (!env.elevenKey || !env.elevenVoice) throw new UserError('The ElevenLabs voice needs ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in .env (paid).', 'no_voice'); return want; }
  if (want === 'windows') { if (process.platform !== 'win32') throw new UserError('The Windows voice only works on Windows.', 'no_voice'); return want; }
  if (want === 'kokoro') { if (!kokoroReady()) throw new UserError('The free voice isn\'t downloaded yet. Open Setup on the page and get it there. Or run: node cli.js voice', 'no_voice'); return want; }
  if (want !== 'auto') throw new UserError(`voiceEngine "${want}" isn't one of: auto, mine, kokoro, windows, elevenlabs`, 'no_voice');
  if (kokoroReady()) return 'kokoro';
  if (process.platform === 'win32') { log.warn('The offline voice isn\'t downloaded, so I\'m using the robotic Windows voice. Run "node cli.js voice" for the better one.'); return 'windows'; }
  throw new UserError('There is no voice to narrate with. Open Setup on the page and get the free one. Or run: node cli.js voice', 'no_voice');
}

let kokoro = null;
function loadKokoro() {
  if (kokoro) return kokoro;
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
  const at = (f) => packFile('kokoro', f);
  kokoro = new sherpa.OfflineTts({
    model: { kokoro: { model: at('model.onnx'), voices: at('voices.bin'), tokens: at('tokens.txt'), lexicon: at('lexicon-us-en.txt'), dataDir: at('espeak-ng-data'), lang: 'en-us' }, numThreads: 4, provider: 'cpu' },
    maxNumSentences: 1,
  });
  return kokoro;
}

const WINDOWS_SPEAK = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(24000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile($env:YTA_WAV, $f)
$s.Speak([IO.File]::ReadAllText($env:YTA_TEXT, [Text.Encoding]::UTF8))
$s.Dispose()`;

// Letters one by one. With spaces "A P I" starts with the word "a", so the ready-made voices
// get dots there, and they already know that ATMs is letters.
const lettersFor = (engine) => (engine === 'mine' ? spaced : (w, many) => (many ? `${w}s` : w.includes('A') ? `${w.split('').join('.')}.` : spaced(w)));

// Spelled the way it should be said, for every voice. Only for reading aloud, never for captions
// or the screen. The rules are English ones, so another language is only tidied up.
export function forSpeech(text, { engine = 'mine', language = 'en' } = {}) {
  if (String(language).startsWith('en')) return sayNumbers(text, { letters: lettersFor(engine) }).replace(/([A-Z]\.)\.(?!\.)/g, '$1');
  return text
    .replace(/\bhttps?:\/\/(?:www\.)?/gi, '').replace(/\b([\w-]+)\.(gov|com|org|net)\b/gi, '$1 dot $2')
    .replace(/&/g, ' and ').replace(/\s*[—–]\s*/g, ', ')
    .replace(/[*_`#]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

const speakers = {
  mine(text, wav) {
    const { samples, wrong, heard } = speakAsMe(text);
    // Close, but not word for word. Keep a note, so you know which lines to listen to.
    if (wrong > 0.05) fs.writeFileSync(wav.replace(/\.\d+\.wav$/, '.heard.txt'), heard);
    return samples;
  },
  kokoro(text, wav, settings) {
    const sid = KOKORO_VOICES[settings.voice];
    if (sid === undefined) throw new UserError(`There is no voice "${settings.voice}". Pick one of: ${Object.keys(KOKORO_VOICES).join(', ')}`, 'no_voice');
    const audio = loadKokoro().generate({ text, sid, speed: settings.speed });
    return Int16Array.from(audio.samples, (v) => Math.max(-1, Math.min(1, v)) * 32767);
  },
  async windows(text, wav) {
    const file = `${wav}.txt`; fs.writeFileSync(file, text, 'utf8');
    // The paths and words travel as data, never inside the PowerShell command.
    try {
      await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SPEAK], { timeoutMs: 120000, env: { ...process.env, YTA_WAV: wav, YTA_TEXT: file } });
    } finally { fs.rmSync(file, { force: true }); }
    return readWav(wav).samples;
  },
  async elevenlabs(text, wav) {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.elevenVoice)}?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': env.elevenKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ text, model_id: env.elevenModel }), signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new UserError(`ElevenLabs answered ${response.status}: ${(await response.text()).slice(0, 200)}`, 'no_voice');
    fs.writeFileSync(`${wav}.mp3`, Buffer.from(await response.arrayBuffer()));
    await ffmpeg(['-i', `${wav}.mp3`, '-ac', '1', '-ar', String(RATE), '-c:a', 'pcm_s16le', wav]);
    fs.rmSync(`${wav}.mp3`);
    return readWav(wav).samples;
  },
};

// Returns the samples of one sentence. Kept on disk, so changing one line of a
// script doesn't speak (or pay for) all the others again.
export async function speak(text, options) { return (await speakLine(text, options)).samples; }

export async function speakLine(text, { engine, settings, cacheDir }) {
  const line = await spokenLine(text, { engine, settings, cacheDir }); const pitch = engine === 'mine' ? checkPitch(settings.voicePitch ?? 0) : 0;
  // Moved after the listening check and after the cache, so trying another pitch
  // is quick. The timing comes from these samples, so captions still match.
  return pitch ? { ...line, samples: await shiftPitch(line.samples, RATE, pitch, path.join(cacheDir, 'mine', `pitch.${process.pid}`)) } : line;
}

async function spokenLine(text, { engine, settings, cacheDir }) {
  const said = forSpeech(text, { engine, language: settings.language });
  const voice = engine === 'kokoro' ? `${PACKS.kokoro.folder}/${settings.voice}/${settings.speed}` : engine === 'mine' ? myVoiceKey() : engine === 'elevenlabs' ? `${env.elevenVoice}/${env.elevenModel}` : 'default';
  const key = crypto.createHash('sha256').update(`${engine}\n${voice}\n${said}`).digest('hex').slice(0, 24);
  // Your voice has its own folder, so "forget" can remove all of it.
  if (engine === 'mine') cacheDir = path.join(cacheDir, 'mine');
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${key}.pcm`);
  const note = path.join(cacheDir, `${key}.heard.txt`); const heard = () => (fs.existsSync(note) ? fs.readFileSync(note, 'utf8') : null);
  if (fs.existsSync(file)) { const b = fs.readFileSync(file); return { samples: new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), heard: heard() }; }
  const temp = path.join(cacheDir, `${key}.${process.pid}.wav`);
  const samples = trimSilence(await speakers[engine](said, temp, settings), RATE);
  fs.rmSync(temp, { force: true });
  // 25 words a second is faster than any voice, so less means words were dropped.
  const words = said.split(' ').length;
  if (samples.length / RATE < Math.max(0.15, words / 25)) throw new Error(`The voice returned almost no sound for: "${text}"`);
  fs.writeFileSync(`${file}.${process.pid}`, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
  fs.renameSync(`${file}.${process.pid}`, file);
  return { samples, heard: heard() };
}
