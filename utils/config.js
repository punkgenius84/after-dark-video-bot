// Paths, .env and channel settings. Everything that can be moved off C: is set here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const fromEnv = (name, fallback) => {
  const value = (process.env[name] ?? '').trim();
  return value === '' ? fallback : value;
};
const dir = (name, fallback) => path.resolve(ROOT, fromEnv(name, fallback));

export const paths = {
  root: ROOT,
  config: dir('CONFIG_DIR', 'config'),
  data: dir('DATA_DIR', 'data'),
  models: dir('MODELS_DIR', 'models'),
  fonts: path.join(ROOT, 'assets', 'fonts'),
  scripts: dir('SCRIPTS_DIR', 'my-scripts'),
};

export const env = {
  get port() { return Number(fromEnv('PORT', '3456')); },
  get ffmpeg() { return fromEnv('FFMPEG_PATH', 'ffmpeg'); },
  get ffprobe() {
    const given = fromEnv('FFPROBE_PATH', '');
    if (given) return given;
    // ffprobe ships beside ffmpeg, so follow FFMPEG_PATH when it names a file.
    const f = env.ffmpeg;
    return /[\\/]/.test(f) ? path.join(path.dirname(f), path.basename(f).replace(/ffmpeg/i, 'ffprobe')) : 'ffprobe';
  },
  get writer() { return fromEnv('WRITER', 'auto').toLowerCase(); },
  get geminiKey() { return fromEnv('GEMINI_API_KEY', ''); },
  get geminiModel() { return fromEnv('GEMINI_MODEL', ''); },
  // How much work goes into an AI script: 'full' plans, writes and edits it. 'quick' writes it in one go, for fewer requests.
  get scriptCare() { return fromEnv('SCRIPT_CARE', 'full').toLowerCase() === 'quick' ? 'quick' : 'full'; },
  get ollamaUrl() { return fromEnv('OLLAMA_URL', 'http://127.0.0.1:11434'); },
  get ollamaModel() { return fromEnv('OLLAMA_MODEL', ''); },
  get pexelsKey() { return fromEnv('PEXELS_API_KEY', ''); },
  get pixabayKey() { return fromEnv('PIXABAY_API_KEY', ''); },
  // Cloudflare draws a thumbnail picture when none of the ready-made ones fits. Free, on the owner's own account.
  get cloudflareAccount() { return fromEnv('CLOUDFLARE_ACCOUNT_ID', ''); },
  get cloudflareKey() { return fromEnv('CLOUDFLARE_API_TOKEN', ''); },
  get openaiKey() { return fromEnv('OPENAI_API_KEY', ''); },
  get openaiModel() { return fromEnv('OPENAI_MODEL', 'gpt-6-luna'); },
  get heygenKey() { return fromEnv('HEYGEN_API_KEY', ''); },
  get heygenAvatar() { return fromEnv('HEYGEN_AVATAR_ID', ''); },
  get heygenEngine() { return fromEnv('HEYGEN_ENGINE', ''); },
  get museTalkDir() { return fromEnv('MUSETALK_DIR', ''); },
  get museTalkPython() { return fromEnv('MUSETALK_PYTHON', 'python'); },
  get elevenKey() { return fromEnv('ELEVENLABS_API_KEY', ''); },
  get elevenVoice() { return fromEnv('ELEVENLABS_VOICE_ID', ''); },
  get elevenModel() { return fromEnv('ELEVENLABS_MODEL', 'eleven_multilingual_v2'); },
};

// The three "declare" answers are statements the channel owner makes to YouTube.
// They start as null on purpose: the agent never answers them by itself.
export const DEFAULT_SETTINGS = {
  channelName: '',
  // How the pages of the app look. Your videos have their own looks.
  skin: 'tech-1',
  // A look by its id, or 'auto': the bot picks one that suits each video.
  theme: 'auto',
  accent: '',
  // Your own colors for a look: { ink: { back: '#10151d', main: '#f6b73c', second: '#7fb2ff' } }
  lookColors: {},
  voiceEngine: 'auto',
  voice: 'am_michael',
  speed: 1,
  voicePitch: 0,
  voiceCopier: 'best',
  face: 'off',
  format: 'wide',
  // Real clips in the picture: on or off. And whether the AI writer may read your own script to pick better ones.
  footage: 'on',
  footageAi: false,
  // Music: 'off', 'auto', calm, curious, tense, tech, upbeat, serious, or own:ID for a song of yours.
  music: 'auto',
  musicVolume: 'normal',
  soundEffects: true,
  // Captions in the picture: pop, marker, big, sing, look, clean or off.
  captions: 'pop',
  // Spanish subtitles for finished videos: 'off', 'pc' (a free translator on this PC) or 'gemini' (your free key, the words go to Google).
  spanish: 'off',
  category: '27',
  language: 'en',
  region: 'US',
  endLine: '',
  declareMadeForKids: null,
  declarePaidPromotion: null,
  autoDraftCron: '',
  statsCron: '0 9 * * *',
  // Stop after the writing, so you can pick the first line. The page keeps what you chose last.
  pickOpening: { topic: true, script: false },
  // The fact check: 'auto' lets everyday subjects go without a page, 'on' asks one of every subject, 'off' doesn't look or check. See utils/fact-mode.js.
  factCheck: 'auto',
  // Short lines the AI writer reads before each script, like "Open with a question". Yours to change.
  lessons: [],
  // What the channel is about, what its owner thinks and how they talk, all in their own words. See utils/owner.js.
  owner: { about: '', views: [], talk: '' },
  trendTopics: [],
  // Who filled the list: '' nobody yet, 'you', or 'channel' for your channel's own keywords.
  trendTopicsBy: '',
  trendDaily: false,
  // After the daily look, also make one draft by itself. It never uploads.
  trendAutoDraft: false,
  // 'match' gives a trend video the look that suits it, 'mine' always uses your own look.
  trendLook: 'match',
  // Lets Google's Gemini watch a trending video for its feel. Off, because YouTube's API policies
  // (III.I.14) only allow YouTube's own API for getting at a video, and nothing says Gemini is an exception.
  trendWatch: false,
  // Views in an hour and times a channel's subscribers. YouTube allows these only for a project it approved for it.
  trendRatios: false,
  updateCheck: true,
  updateAuto: true, // puts a new version in by itself, after every check. Off when updateCheck is off
  discordPosts: false,
  shareOn: false, // Shorts to other places, through the owner's Buffer account
  discordName: '',
  // With several YouTube channels: what the others have in place of the four above, by the channel's id.
  perChannel: {},
  topChannel: '',
  agreedPolicy: '',
  agreedAt: '',
  // Pictures of the real source page: 'official' is US federal sites, 'off' is a quote every time. Sites you add yourself go in pageSites, like ["example.com"].
  pagePictures: 'official',
  pageSites: [],
};

const settingsFile = () => path.join(paths.config, 'settings.json');

// While one video is being made for a channel, that channel's own name, last line and usual answers
// stand in for the first one's. They are never written down in its place.
let forOne = null;
export const useFor = (own) => { forOne = own; };
export const loadSettings = (own = forOne) => ({ ...saved(), ...own });
function saved() {
  try {
    const had = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    // Up to 2.4 there were three looks and no way to let the bot pick, so a look saved back then wasn't a no to that.
    if (had.footage === undefined && ['terminal', 'ink', 'paper'].includes(had.theme)) had.theme = DEFAULT_SETTINGS.theme;
    return { ...DEFAULT_SETTINGS, ...had };
  } catch (error) {
    if (error.code === 'ENOENT') return { ...DEFAULT_SETTINGS };
    throw new Error(`config/settings.json can't be read: ${error.message}`);
  }
}

export function saveSettings(changes) {
  const next = { ...saved(), ...changes };
  writeJsonFile(settingsFile(), next);
  return next;
}

// Write beside the target and rename, so a crash never leaves half a file.
export function writeJsonFile(file, value, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode });
  fs.renameSync(temp, file);
}
