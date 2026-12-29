// Makes a reaction: the video you bring and your recording in one picture, with you where you put
// yourself. It listens to your recording for the captions file, the fact check and the title, and then
// it goes the way of every other video: a draft that waits for you.
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, writeJsonFile } from '../utils/config.js';
import { Logger, UserError } from '../utils/logger.js';
import { withLock } from '../utils/lock.js';
import { note, tell } from '../utils/live.js';
import { SHORT_LIMIT, clock } from '../utils/timeline.js';
import { formatScript, sentences } from '../utils/script-file.js';
import { colorsOf, needLook, pickLook, recentLooks, AUTO } from '../utils/looks.js';
import { variantOf } from '../utils/looks/vary.js';
import { soundFor } from '../utils/sound-choices.js';
import { installPack } from '../utils/packs.js';
import { applyMode, factMode } from '../utils/fact-mode.js';
import { keepChoices } from '../utils/change-video.js';
import { closeEars, listen, missingListeners } from '../utils/ask/hear.js';
import { bringIn, keepWords, takesHome, talkSound, talkWords } from '../utils/ask/record.js';
import { takeOut, talkScript, titleFrom } from '../utils/ask/talk.js';
import { checkReact, keepMain, keepReact, mainFile, mergeReact, mineFile, reactOf } from '../utils/react.js';
import { checkAsked } from './talk-agent.js';
import { factsLine, finish } from '../pipeline.js';

const log = new Logger('react'); const none = { kind: 'video', asks: [] };
const link = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.rmSync(to, { force: true }); try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); } };
// A name that somebody typed says what it is. One that a phone or a program gave it doesn't.
const named = (m) => { const n = titleFrom([{ text: 'x', start: 0, end: 1 }], m.name); return /[a-z]{3,} [a-z]{2,}/i.test(n) ? n : ''; };
// The script and its timing, from what you said. Nothing is cut out of it.
function said(folder, title, about) {
  const heard = talkWords(folder); if (!heard) throw new UserError('What I heard in this recording isn\'t in its folder any more. Add the recording again.', 'not_found'); const from = [about.credit.name, about.credit.url].filter(Boolean).join(', ');
  return talkScript(takeOut({ samples: talkSound(folder), words: heard.words, requests: [], fps: 30 }), { title, description: from ? `Reacting to: ${from}` : '' });
}

// take: your recording. main: the id of the video you react to. again: a reaction you have, to place
// yourself in it anew. The old one stays as it is.
export async function startReact({ db, take, main, again = null, title = '', format, theme, react, onProgress = () => {}, hear = null }) {
  return withLock(path.join(paths.data, 'making.lock'), 'Another video is being made. Wait for it to finish.', async () => {
    const settings = loadSettings(); const old = again ? db.video(again) : null; const had = old && reactOf(old.folder); if (again && !had) throw new UserError('That reaction isn\'t on this PC any more.', 'not_found'); const shape = format ?? had?.format ?? 'wide'; const want = checkReact(react ?? had ?? {}, { format: shape }); if (theme && theme !== AUTO) needLook(theme); if (!again && !take) throw new UserError('Record yourself first, or pick a recording.');
    for (const pack of hear ? [] : missingListeners()) await installPack(pack, { onProgress }); const typed = String(title).replace(/\s+/g, ' ').trim().slice(0, 100); const video = db.createVideo({ title: typed || 'Your reaction', writtenBy: 'you' }); db.update(video.id, { details: { pid: process.pid } }); tell({ video: video.id }); let step = 'Reading your recording'; let plan; const { folder } = video;
    try {
      onProgress(step, 0); let about;
      if (had) { for (const [from, to] of [[mainFile(old.folder), mainFile(folder)], [mineFile(old.folder), mineFile(folder)], ...['voice.wav', 'words.json'].map((f) => [old, video].map((v) => path.join(v.folder, 'recording', f)))]) if (fs.existsSync(from)) link(from, to); if (!fs.existsSync(mainFile(folder)) || !fs.existsSync(mineFile(folder))) throw new UserError('The two videos of this reaction aren\'t both in its folder any more. Add them again.', 'not_found'); about = { ...had, ...want, format: shape }; } else {
        const film = keepMain(main, folder); const got = await bringIn(take, folder, (p) => onProgress(step, p)); if (!got.video) throw new UserError('There is only sound in that recording. A reaction needs a video of you.', 'bad_media'); note(`Your recording: ${clock(got.seconds)}. The video you react to: ${clock(film.seconds)}`); about = { version: 1, ...want, format: shape, main: film, me: { w: got.w, h: got.h, seconds: got.seconds } };
      }
      keepReact(folder, about); // from here on, nothing you recorded can get lost
      if (take && path.dirname(path.resolve(take)) === path.resolve(takesHome())) for (const f of ['', '.jpg', '.play']) fs.rmSync(`${take}${f}`, { force: true });
      if (!talkWords(folder)) { step = 'Listening to you'; onProgress(step, 0); const heard = listen(talkSound(folder), { hear, onProgress: (p) => onProgress(step, p) }); closeEars(); if (heard.words.length < 4) throw new UserError('I couldn\'t make out any words in that recording. YouTube also wants to hear you talk in a reaction before it can earn anything. Check the microphone and record it again.', 'nothing_said'); keepWords(folder, heard); }
      const called = typed || old?.title || (named(about.main) ? `Reacting to ${named(about.main)}`.slice(0, 100) : '') || titleFrom(talkWords(folder).words) || 'My reaction'; const { script, timeline } = said(folder, called, about);
      if (shape === 'short' && timeline.seconds > SHORT_LIMIT) throw new UserError(`This reaction is ${clock(timeline.seconds)}, and a YouTube Short can be 3 minutes at most. Press Change it and pick Wide.`, 'too_long');
      const look = theme && theme !== AUTO ? { id: theme } : pickLook({ script, recent: recentLooks(db.videos()), settings }); const sound = { ...soundFor(settings, { music: 'off', effects: false }), captions: want.captions ? (soundFor(settings).captions === 'off' ? 'pop' : soundFor(settings).captions) : 'off' }; const facts = applyMode(checkAsked(script, [], none), factMode(settings.factCheck));
      plan = { script, voice: null, format: shape, theme: look.id, colors: colorsOf({ ...settings, theme: look.id }), variant: variantOf(called, new Date()), face: 'off', sound, footage: 'off', react: true };
      fs.writeFileSync(path.join(folder, 'script.md'), formatScript(script)); writeJsonFile(path.join(folder, 'media.json'), { over: { react: true } }); keepChoices(video, { from: 'react', format: shape, sound }); db.update(video.id, { title: called, facts }); const lines = script.scenes.reduce((n, s) => n + sentences(s.narration).length, 0); tell({ title: called, lines, face: null, clips: false, did: { script: 'Your own words', facts: factsLine(facts), voice: clock(timeline.seconds) } });
    } catch (error) { db.update(video.id, { status: 'failed', details: { step }, error: error instanceof UserError ? error.message : `It stopped while ${step.toLowerCase()}. See data/logs/agent.log.` }); if (!(error instanceof UserError)) log.error(error.message, error); throw error; }
    return finish({ db, video: db.video(video.id), plan, settings, onProgress });
  });
}

// What the video maker needs, put together from the folder. So it can also go on after you pressed Quit.
export async function layReact(video, plan, onProgress = () => {}) {
  const about = reactOf(video.folder); if (!about) throw new UserError('What this reaction was made with isn\'t in its folder any more. Make it again.', 'not_found'); const { timeline } = said(video.folder, plan.script.title, about); const step = 'Putting you in the video'; onProgress(step, 0);
  const { file, sound, pieces } = await mergeReact(video.folder, about, { seconds: timeline.seconds, voice: path.join(video.folder, 'recording', 'voice.wav'), onProgress: (p) => onProgress(step, p) }); note(`Put together from ${pieces} piece${pieces === 1 ? '' : 's'}`);
  return { ...plan.script, talk: { timeline }, over: { file, still: mineFile(video.folder), react: true, seconds: timeline.seconds, own: { start: 0, end: timeline.seconds, whole: true, sides: 'blur', slow: 1, loop: false, sound: sound ? about.sound : 'off', bare: true }, captions: about.captions, voiceLonger: 'freeze', videoLonger: 'play' } };
}
