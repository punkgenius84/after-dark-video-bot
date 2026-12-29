// Everything the Setup page can do, so nobody has to type a command: the channel, the
// voices, the Gemini key and YouTube. Keys go in and never come back out.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { env, loadSettings, paths, saveSettings, writeJsonFile } from './config.js';
import { putIcon } from './desktop-icon.js';
import { hasPack, PACKS } from './packs.js';
import { checkRecording, copierPack, forgetMyVoice, haveSample, myVoiceProblem, READ_THIS } from './my-voice.js';
import { checkPitch } from './pitch.js';
import { pickWriter } from './writers.js';
import { checkClient, CLIENT_FILE, readClient, signedIn } from './youtube-auth.js';
import { channels, isSignInFile } from './channels.js';
import { plain } from './youtube-says.js';
import { needAgreement } from './youtube-consent.js';
import { UserError } from './logger.js';

const takeFile = () => path.join(paths.data, 'my-voice', 'take.bin');

// Changes one line of .env and leaves the rest, comments included.
export function setEnvLine(name, value) {
  const file = path.join(paths.root, '.env'); const base = fs.existsSync(file) ? file : path.join(paths.root, '.env.example'); const text = fs.existsSync(base) ? fs.readFileSync(base, 'utf8') : '';
  const line = `${name}=${value}`; const at = new RegExp(`^${name}=.*$`, 'm'); const next = at.test(text) ? text.replace(at, () => line) : `${text.replace(/\s*$/, '\n')}${line}\n`;
  const temp = `${file}.${process.pid}.tmp`; fs.writeFileSync(temp, next, { mode: 0o600 }); fs.renameSync(temp, file); process.env[name] = value;
}

async function testGemini(key, fetchImpl) {
  let r; try { r = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(20000) }); } catch { throw new UserError('Google didn\'t answer. Check your internet and press the button again. The key wasn\'t saved.'); }
  if (r.ok) return; let why = ''; try { why = (await r.json()).error?.message ?? ''; } catch { /* no reason given */ }
  throw new UserError(`Google didn't accept that key, so it wasn't saved. ${plain(why).replaceAll(key, '[hidden]').slice(0, 200)}`.trim());
}

export function setupRoutes({ jobs, fetchImpl = fetch, writeEnv = setEnvLine, icon = putIcon }) {
  const r = express.Router(); let checking = false; const idle = () => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); };
  r.get('/', async (req, res) => {
    const s = loadSettings(); let writer = null; try { writer = (await pickWriter({ fetchImpl }))?.name ?? null; } catch { /* the list below says why */ } let client = true; try { readClient(); } catch { client = false; }
    res.json({ read: READ_THIS, channelName: s.channelName, endLine: s.endLine, madeForKids: s.declareMadeForKids, paidPromotion: s.declarePaidPromotion, freeVoice: hasPack('kokoro'), myVoice: !myVoiceProblem(), pitch: s.voicePitch, copier: s.voiceCopier === 'fast' ? 'fast' : 'best', sample: haveSample(), toGet: [copierPack(), 'listener'].filter((k) => !hasPack(k)).reduce((mb, k) => mb + PACKS[k].mb, 0), writer, client, signedIn: signedIn() });
  });
  r.post('/channel', (req, res) => {
    const { channelName, endLine, madeForKids, paidPromotion } = req.body ?? {}; const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!text(channelName)) throw new UserError('Type your channel\'s name.');
    const answer = (v) => (typeof v === 'boolean' ? v : null); saveSettings({ channelName: text(channelName), endLine: text(endLine), declareMadeForKids: answer(madeForKids), declarePaidPromotion: answer(paidPromotion) }); res.json({ ok: true });
  });
  r.post('/desktop-icon', async (req, res) => { await icon(); res.json({ ok: true }); });
  r.post('/free-voice', (req, res) => { res.status(202).json(jobs.start('Getting the free voice', ['voice'])); });

  // A take is kept on this PC until it is used, replaced or thrown away.
  r.post('/take', express.raw({ type: () => true, limit: '60mb' }), async (req, res) => {
    // The free voice may still be downloading. Only a job that reads this file is in the way.
    if (checking || jobs.current?.kind === 'Adding your voice') throw new UserError('Still working on your last recording. Try again in a moment.', 'busy'); if (!Buffer.isBuffer(req.body) || req.body.length < 1000) throw new UserError('That recording is empty.'); fs.mkdirSync(path.dirname(takeFile()), { recursive: true }); fs.writeFileSync(takeFile(), req.body);
    let result; checking = true; try { result = await checkRecording(takeFile()); } catch (error) { fs.rmSync(takeFile(), { force: true }); throw error; } finally { checking = false; } if (result.problems.length) fs.rmSync(takeFile(), { force: true }); res.json(result);
  });
  r.post('/use-take', (req, res) => {
    if (req.body?.mine !== true) throw new UserError('Tick the box first. It has to be your own voice, or one whose owner said yes.', 'needs_answer'); if (!fs.existsSync(takeFile())) throw new UserError('Record yourself or choose a file first.');
    const from = req.body.from ?? ''; if (from !== '' && !(typeof from === 'number' && from >= 0 && from < 600)) throw new UserError('The start has to be a number of seconds, like 12 or 49.4. Leave it empty to let me pick the best part.');
    res.status(202).json(jobs.start('Adding your voice', ['my-voice', takeFile(), '--mine', 'yes', ...(from === '' ? [] : [`--from=${from}`])]));
  });
  // The other size of copier. It uses the recording that is already here.
  r.post('/copier', (req, res) => {
    const { copier } = req.body ?? {}; if (!['best', 'fast'].includes(copier)) throw new UserError('Pick best or fast.'); idle(); saveSettings({ voiceCopier: copier }); if (haveSample() && myVoiceProblem()) { res.status(202).json(jobs.start('Adding your voice', ['my-voice'])); return; } res.json({ ok: true });
  });
  r.post('/pitch', (req, res) => { saveSettings({ voicePitch: checkPitch(req.body?.pitch ?? NaN) }); res.json({ ok: true }); });
  r.post('/forget-voice', (req, res) => { idle(); forgetMyVoice(); const s = loadSettings(); if (s.voiceEngine === 'mine') saveSettings({ voiceEngine: 'auto' }); res.json({ ok: true }); });

  r.post('/gemini', async (req, res) => {
    const key = String(req.body?.key ?? '').trim(); if (!/^[\w.-]{20,200}$/.test(key)) throw new UserError('That doesn\'t look like a whole key. Copy it again from Google\'s page.');
    await testGemini(key, fetchImpl); writeEnv('GEMINI_API_KEY', key); if (env.writer === 'none') writeEnv('WRITER', 'auto'); res.json({ ok: true });
  });
  r.post('/youtube-file', (req, res) => {
    let data; try { data = JSON.parse(String(req.body?.text ?? '')); } catch { throw new UserError('That isn\'t the file from Google. It is called client_secret and ends in .json'); } const client = checkClient(data);
    // An older file, or a sign-in made with it, would get in the way. They are renamed, not deleted.
    let same = false; try { same = readClient().id === client.id; } catch { /* the first one */ } fs.mkdirSync(paths.config, { recursive: true }); for (const f of fs.readdirSync(paths.config)) if (/^client_secret.*\.json$/i.test(f) || f === 'credentials.json' || (isSignInFile(f) && !same)) fs.renameSync(path.join(paths.config, f), path.join(paths.config, `${f}.old`));
    writeJsonFile(path.join(paths.config, CLIENT_FILE), data, 0o600); res.json({ ok: true });
  });
  // { add: true } is for one more channel, next to the ones that are there.
  r.post('/sign-in', (req, res) => { needAgreement(); readClient(); const add = req.body?.add === true && channels().length > 0; res.status(202).json(jobs.start('Signing in to YouTube', add ? ['signin', '--add'] : ['signin'], { add })); });
  return r;
}
