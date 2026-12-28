// The page's side of the openings: hear one, pick one, or try another on a finished video.
// index.js checks the key before anything gets here. Nothing here can approve, upload or spend.
import express from 'express';
import fs from 'node:fs';
import { checkPick } from '../pipeline.js';
import { loadSettings, saveSettings } from './config.js';
import { ownOpening } from './openings.js';
import { chooseEngine, withVoice } from './tts.js';
import { freeWriter, pickWriter } from './writers.js';
import { UserError } from './logger.js';

export const wantsOpening = (settings, from) => settings.pickOpening?.[from] ?? from === 'topic';
export function openingRoutes({ db, jobs, sample, fetchImpl = fetch, voiceReady = chooseEngine }) {
  const r = express.Router(); const need = (id) => { const v = db.video(id); if (!v) throw new UserError('That video is gone.', 'not_found'); return v; };
  const has = async (pick) => { try { return Boolean(await pick({ fetchImpl })); } catch { return false; } };
  // Where the choice can be offered. For your own script it is an extra question, so only a free writer gets it.
  r.get('/openings', async (req, res) => { const s = loadSettings(); const [topic, script] = [await has(pickWriter), await has(freeWriter)]; res.json({ topic: { can: topic, on: wantsOpening(s, 'topic') }, script: { can: script, on: wantsOpening(s, 'script') } }); });
  r.post('/openings', (req, res) => { const { from, on } = req.body ?? {}; if (!['topic', 'script'].includes(from) || typeof on !== 'boolean') throw new UserError('Say on or off.'); saveSettings({ pickOpening: { ...loadSettings().pickOpening, [from]: on } }); res.json({ ok: true }); });
  const wanted = (body) => { const { n, say, show } = body ?? {}; if (say !== undefined) { if (typeof say !== 'string' || (show !== undefined && typeof show !== 'string')) throw new UserError('Type what the voice should say first.'); return { own: ownOpening({ say, show }) }; } if (!Number.isInteger(n)) throw new UserError('Pick one of the openings on the list.'); return { n }; };
  r.post('/videos/:id/opening/hear', async (req, res) => {
    const plan = need(req.params.id).details?.plan; if (!plan?.openings) throw new UserError('That video has no other openings.', 'wrong_state'); const { n, own } = wanted(req.body); const one = own ?? plan.openings.list[n]; if (!one) throw new UserError('Pick one of the openings on the list.');
    const s = withVoice(loadSettings(), plan.voice); if (voiceReady(s) === 'elevenlabs') throw new UserError('Your voice for this video is ElevenLabs, and that charges for each line, so it isn\'t played here.'); const file = await sample(['auto', 'kokoro'].includes(s.voiceEngine) ? s.voice : s.voiceEngine, one.say); res.set('Content-Type', 'audio/wav'); res.send(fs.readFileSync(file));
  });
  r.post('/videos/:id/opening', (req, res) => {
    const v = need(req.params.id); const another = req.body?.another === true; const { n, own } = wanted(req.body); const { face, format, openings } = checkPick(v, { n, another });
    const args = ['opening', v.id, ...(own ? [`--say=${own.say}`, `--show=${own.show}`] : [String(n + 1)]), ...(another ? ['--new'] : [])];
    res.status(202).json(jobs.start('Making a video', args, { title: v.title, ...(another ? {} : { video: v.id }), written: true, opening: (own ?? openings.list[n]).say, face: face && face !== 'off' ? face : null, format }));
  });
  return r;
}
