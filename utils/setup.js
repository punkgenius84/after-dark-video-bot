// The voice download, the health check and the setup questions.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { env, loadSettings, paths, saveSettings } from './config.js';
import { run, FFMPEG_HELP } from './ffmpeg.js';
import { chooseEngine } from './tts.js';
import { myVoiceProblem } from './my-voice.js';
import { faceProblem } from './faces.js';
import { checkCard } from './musetalk.js';
import { readClient, signedIn } from './youtube-auth.js';
import { pickWriter, NO_WRITER } from './writers.js';
import { isLook, LOOK_IDS } from './looks.js';
import { UserError } from './logger.js';
import { findBrowser } from './pages/browser.js';

export async function doctor() {
  const settings = loadSettings(); const checks = [];
  const add = (name, needed, ok, text, steps = []) => checks.push({ name, needed, ok, text, steps });
  const [major, minor] = process.versions.node.split('.').map(Number);
  add('Node.js', true, major > 22 || (major === 22 && minor >= 13), `version ${process.versions.node}`);
  try { const { stdout } = await run(env.ffmpeg, ['-hide_banner', '-encoders']); add('ffmpeg', true, /libx264/.test(stdout), /libx264/.test(stdout) ? 'found, with H.264' : 'found, but this build can\'t write H.264. Run: winget install Gyan.FFmpeg'); await run(env.ffprobe, ['-version']); } catch (error) { add('ffmpeg', true, false, error.code === 'missing_program' ? FFMPEG_HELP : error.message); }
  try { const engine = chooseEngine(settings); add('Voice', true, true, engine === 'mine' ? 'your own voice' : engine === 'windows' ? 'the robotic Windows voice. The free one sounds much better' : `${engine === 'kokoro' ? 'the free voice' : engine}${engine === 'kokoro' ? `, ${settings.voice}` : ''}`); } catch (error) { add('Voice', true, false, error.message); }
  const voice = myVoiceProblem(); add('Your own voice', false, !voice, voice ? 'not added yet' : 'added', [
    { text: 'Record about 30 seconds in a quiet room, close to the mic, talking the way you talk to a friend.' }, { text: 'Add the recording, with its real path between the quotes. "--mine yes" means it is your own voice, or its owner said you can use it.', copy: 'node cli.js my-voice "C:\\path\\to\\recording.m4a" --mine yes' }, { text: 'Too low or too high? This moves it, from -6 to 6.', copy: 'node cli.js my-voice pitch 2' }]);
  for (const [kind, name] of [['local', 'Free talking face'], ['heygen', 'HeyGen talking face']]) { let problem = faceProblem(kind); if (!problem && kind === 'local') try { await checkCard(); } catch (error) { problem = error.message; } add(name, false, !problem, problem ?? 'ready'); }
  const browser = findBrowser(); add('Page pictures', false, Boolean(browser), browser ? `uses ${path.basename(browser).replace(/\.exe$/i, '')}, which is already on this PC` : 'no Edge or Chrome was found, so a source is shown as a plain quote');
  fs.mkdirSync(paths.data, { recursive: true });
  const disk = fs.statfsSync(paths.data); const free = disk.bavail * disk.bsize; add('Disk space', true, free > 5e8, `${(free / 1e9).toFixed(1)} GB free at ${paths.data}`);
  const writerSteps = [{ text: 'Sign in to Google first, at accounts.google.com. Then make a free Gemini key at aistudio.google.com/apikey.' }, { text: 'Open this file in Notepad.', copy: path.join(paths.root, '.env') }, { text: 'Put the key right after the equals sign on this line and save. Never paste a key into a chat.', copy: 'GEMINI_API_KEY=' }, { text: 'Close the black window and open EZSetup.bat again.' }];
  const youtubeSteps = [{ text: 'Make a new project at console.cloud.google.com and turn on YouTube Data API v3 and YouTube Analytics API.' }, { text: 'Set up sign-in at console.cloud.google.com/auth/overview/personal. Pick Desktop app, and press Download JSON before you close that window. Google shows it once.' }, { text: 'Put the downloaded client_secret file in this folder. Keep its name.', copy: paths.config }, { text: 'Sign in and tick both boxes on Google\'s page.', copy: 'node cli.js signin' }];
  try { const w = await pickWriter(); add('AI writer', false, Boolean(w), w ? `${w.name} (${w.name === 'openai' ? 'paid' : 'free'})` : 'only needed to write scripts from a topic', writerSteps); } catch (error) { add('AI writer', false, false, error.message); }
  try { readClient(); add('YouTube', false, signedIn(), signedIn() ? 'signed in' : 'the Google file is there, now sign in', youtubeSteps); } catch (error) { add('YouTube', false, false, error.code === 'no_client' && /isn't set up yet/.test(error.message) ? 'not connected yet' : error.message, youtubeSteps); }
  return checks;
}

export async function setupQuestions() {
  if (!process.stdin.isTTY) throw new UserError('Setup asks questions, so run it in a normal terminal window.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const now = loadSettings();
  const ask = async (text, fallback) => (await rl.question(`${text}${fallback ? ` [${fallback}]` : ''}: `)).trim() || fallback;
  const yesNo = async (text) => { for (;;) { const a = (await rl.question(`${text} (y/n): `)).trim().toLowerCase(); if (['y', 'yes'].includes(a)) return true; if (['n', 'no'].includes(a)) return false; } };
  try {
    const channelName = await ask('Channel name', now.channelName);
    const theme = await ask(`Look (auto lets the bot pick, or ${LOOK_IDS.join(', ')})`, now.theme);
    const format = await ask('Usual shape (wide or short)', now.format);
    const endLine = await ask('Line under the last heading, like your Discord address (blank for none)', now.endLine);
    console.log('\nYouTube asks the channel owner these two. Your answers are filled in for you when you approve a video, and you can change them each time.');
    const declareMadeForKids = await yesNo('Are your videos usually made for kids?');
    const declarePaidPromotion = await yesNo('Do they usually contain a paid promotion?');
    saveSettings({ channelName, theme: isLook(theme) ? theme : 'auto', format: format === 'short' ? 'short' : 'wide', endLine, declareMadeForKids, declarePaidPromotion });
    const envFile = path.join(paths.root, '.env');
    if (!fs.existsSync(envFile)) fs.copyFileSync(path.join(paths.root, '.env.example'), envFile);
    console.log('\nSaved. Keys go in the .env file. Check everything with: node cli.js doctor');
  } finally { rl.close(); }
}
