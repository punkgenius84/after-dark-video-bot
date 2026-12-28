// node cli.js spanish ... The page uses the same commands for its long jobs.
import path from 'node:path';
import { loadSettings, saveSettings } from './config.js';
import { approveSpanish, makeSpanish, seenOf, SRT, viewSpanish, WAYS } from './spanish.js';
import { getPcTranslator, MEGABYTES, pcReady, removePcTranslator } from './spanish-pc.js';
import { clock } from './timeline.js';
import { UserError } from './logger.js';

export async function spanishCommand({ rest, v, db, publisher, onProgress }) {
  const [what, value] = rest; const done = (id) => { if (v.json) console.log(`@@${JSON.stringify({ done: id })}`); };
  if (what === 'get') { await getPcTranslator({ onProgress }); if (!v.json) console.log('The Spanish translator is on this PC.'); return; }
  if (what === 'forget') { removePcTranslator(); console.log('The Spanish translator is deleted from this PC.'); return; }
  if (what === 'use') { if (!WAYS.includes(value)) throw new UserError('Pick one: node cli.js spanish use pc, or gemini, or off'); saveSettings({ spanish: value }); if (value === 'pc') await getPcTranslator({ onProgress }); console.log({ off: 'Spanish subtitles are off.', pc: 'Spanish subtitles are on. The translator on this PC writes them, and nothing is sent anywhere.', gemini: 'Spanish subtitles are on. Gemini writes them: the words of the video, its title and its description go to Google.' }[value]); return; }
  const id = ['approve', 'send'].includes(what) ? value : what; const video = id ? db.video(id) : null; if (!video) throw new UserError(id ? `There is no video "${id}"` : `Say which video: node cli.js spanish ID   (the translator on this PC is ${pcReady() ? 'ready' : `a ${MEGABYTES} MB download: node cli.js spanish use pc`})`, 'not_found');
  const show = () => { const { made } = viewSpanish(video); for (const l of made.lines) if (l.notes.length) console.log(`  CHECK   ${clock(l.start)}  ${l.en}\n                ${l.es}\n                ${l.notes.join(' ')}`); for (const n of [...made.title.notes, ...made.description.notes]) console.log(`  CHECK   ${n}`); return made; };
  if (what === 'approve') { const { made } = viewSpanish(video); if (!made) throw new UserError('There is no Spanish for this video yet.', 'not_found'); approveSpanish(video, { seen: made.seen, anyway: v['spanish-read'] === true }); console.log(video.status === 'uploaded' ? `Approved. Send it with: node cli.js spanish send ${video.id}` : 'Approved. It goes to YouTube with the video.'); return; }
  if (what === 'send') { onProgress('Sending the Spanish to YouTube', 0); const r = await publisher.sendSpanish(video.id, { seen: v.seen }); for (const p of r.problems) console.log(p); if (!r.problems.length) console.log(`The Spanish subtitles, title and description are on https://youtu.be/${video.youtube_id}`); done(video.id); return; }
  const s = await makeSpanish(video, { settings: loadSettings(), onProgress }); done(video.id); if (v.json) return;
  console.log(`${s.title.es}\n  by      ${s.by}. This is a machine translation, so read it before anyone else does.\n  file    ${path.join(video.folder, SRT)}`); const made = show(); console.log(made.toCheck ? '\nFix those on the video\'s page (npm start), then approve it there.' : `\nNothing stood out in the check. Read it, then: node cli.js spanish approve ${video.id}`); if (seenOf(s) !== made.seen) throw new Error('the Spanish changed while it was shown');
}
