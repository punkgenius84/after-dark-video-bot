// script -> voice -> timing -> picture -> checked video, all on this PC.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { chooseEngine, speakLine, RATE } from '../utils/tts.js';
import { SHORT_LIMIT, buildTimeline, captionPieces, clock, toSrt } from '../utils/timeline.js';
import { VideoPainter } from '../utils/scenes.js';
import { AskPainter } from '../utils/ask/painter.js';
import { joinSound, renderVideo } from '../utils/renderer.js';
import { ffmpeg, verifyVideo } from '../utils/ffmpeg.js';
import { writeWav } from '../utils/wav.js';
import { smallJpeg } from '../utils/preview.js';
import { asMade, colorsOf, lookFor } from '../utils/looks.js';
import { FaceMaker, chooseFace, faceScenes } from '../utils/faces.js';
import { ThumbnailDesignerAgent } from './thumbnail-designer-agent.js';
import { SEOOptimizerAgent } from './seo-optimizer-agent.js';
import { paths, writeJsonFile } from '../utils/config.js';
import { UserError } from '../utils/logger.js';
import { note, peaks, tell } from '../utils/live.js';
import { addWordTimes } from '../utils/captions.js';
import { creditLine, makeSoundtrack } from '../utils/soundtrack.js';
import { soundFor } from '../utils/sound-choices.js';
import { addStill, mixSounds, overPicture, slices } from '../utils/media-plan.js';
import { footageLine, layFootage } from '../utils/footage.js';
import { keepPace } from '../utils/pace.js';

export class ProductionManagementAgent {
  // speakWith lets the tests use a stand-in voice. Real runs never set it.
  constructor({ settings, speakWith = null, faceMaker = new FaceMaker() }) { Object.assign(this, { settings, speakWith, faceMaker }); }

  async produce(script, folder, { format = this.settings.format, theme = this.settings.theme, colors: own, variant = null, face = this.settings.face, sound, seed = '', allowed = 0, facts = null, pace, voice = null, onProgress = () => {} } = {}) {
    const settings = asMade(this.settings, { theme, colors: own }); const colors = lookFor(settings);
    const { captions, ...heard } = soundFor(settings, sound);
    const engine = script.talk ? 'you' : this.speakWith ? 'test' : chooseEngine(settings); // script.talk: you said it yourself
    fs.mkdirSync(folder, { recursive: true });
    const at = (name) => path.join(folder, name);

    if (!script.talk) onProgress('Speaking the script', 0);
    const listenTo = [];
    const say = this.speakWith ?? (async (text) => { const { samples, heard } = await speakLine(text, { engine, settings, cacheDir: path.join(paths.data, 'voice-cache') }); if (heard) listenTo.push({ text, heard }); return samples; });
    let line = 0; const aloud = async (text) => { const from = Date.now(); const samples = await say(text); line += 1; note(`Voice ${line}: ${text}${Date.now() - from < 60 ? '  (kept from before)' : ''}`); tell({ line, said: text.slice(0, 200), wave: peaks(samples, RATE) }); return samples; };
    const ring = heard.music === 'off' || script.over ? {} : { end: format === 'short' ? 1.8 : 2.8 }; // room for the last chord
    const timeline = script.talk ? script.talk.timeline : await buildTimeline(script, aloud, (p) => onProgress('Speaking the script', p), { ...ring, ...pace }); tell({ did: { voice: clock(timeline.seconds) } }); note(`Voice done: ${clock(timeline.seconds)} of sound`); if (!script.talk && !this.speakWith) keepPace(timeline, settings);
    if (!script.talk) { addWordTimes(timeline, { language: settings.language }); note('Found when every word is said, for the captions'); }
    // Your voice over a video: one long scene, as long as you asked for.
    const shown = script.over ? overPicture(script, timeline) : { script, timeline }; const voiced = timeline.scenes.flatMap((s) => s.sentences).reduce((n, s) => n + s.end - s.start, 0);
    writeJsonFile(at('wave.json'), { seconds: timeline.seconds, peaks: peaks(timeline.audio, RATE), scenes: timeline.scenes.map((s) => s.start) });
    if (format === 'short' && timeline.seconds > SHORT_LIMIT) throw new UserError(`This came out at ${clock(timeline.seconds)} and a YouTube Short can be 3 minutes at most. Pick Wide, or cut the script.`);

    // Real clips, cut to the voice that was just spoken. "script" keeps its scenes as they were, for the thumbnail, the chapters and the text.
    let film = null;
    if (script.footage) {
      const fits = async (scene, time) => { const p = new VideoPainter({ script: { scenes: [scene] }, timeline: { ...timeline, scenes: [time] }, theme: colors, format, captions: settings.burnCaptions !== false, endLine: settings.endLine }); await p.prepare(); return p.scenes[0].stage.pane; };
      film = await layFootage(script, timeline, script.footage, folder, { format, fits, faces: face === 'off' ? [] : faceScenes(script), onProgress: (p) => onProgress('Cutting the clips', p) }); tell({ did: { footage: `${film.about.have} of ${film.about.wanted} shots` } }); note(`Real footage: ${footageLine(film.about)}`);
    }
    const asks = script.asks ? { cards: await script.asks.cards(timeline), shift: script.asks.shift ?? null } : null; // what you asked for with "hey AI"
    const paint = (faces) => new (asks ? AskPainter : VideoPainter)({ ...asks, script: film?.script ?? shown.script, faces, timeline: shown.timeline, theme: colors, format, captions: shown.captions === false ? 'off' : captions, endLine: settings.endLine, variant }).prepare();
    // Lay everything out once with an empty window where each face goes. Text that
    // doesn't fit has to stop the job before a face is paid for, not after.
    let faces = face === 'off' || script.over ? {} : Object.fromEntries(faceScenes(script).map((i) => [i, { file: '', from: 0 }])); let painter = await paint(faces); await painter.checkClips();
    if (face !== 'off' && !script.over) { faces = await this.faceMaker.make({ kind: chooseFace(face), script, timeline, format, allowed, onProgress }); painter = await paint(faces); }
    const hasFace = Object.keys(faces).length > 0;
    const wav = at('narration.wav'); writeWav(wav, timeline.audio, RATE);
    await ffmpeg(['-v', 'error', '-i', wav, '-c:a', 'flac', at('voice.flac')]); // the voice alone, for cutting Shorts
    if (await mixSounds(shown.script, shown.timeline, wav) + (film?.sounds.length ? await mixSounds({ scenes: film.sounds }, { scenes: film.sounds }, wav) : 0)) note('Your videos\' own sound is under the voice');
    const unfinished = at('unfinished.mp4');
    let check; let soundtrack;
    try {
      // A video of yours that keeps its own sound: the music goes further down there.
      const busy = shown.script.scenes.flatMap((s, i) => (s.own?.sound === 'on' ? [[shown.timeline.scenes[i].start, shown.timeline.scenes[i].end]] : []));
      soundtrack = await makeSoundtrack({ script, timeline: shown.timeline, talking: script.over ? timeline : null, wav, folder, ...heard, seed, busy, onProgress }); note(soundtrack.song ? `Music: ${soundtrack.song.name}, ${soundtrack.musicUnderVoice} under the voice` : 'No music'); note(`Sound finished at ${soundtrack.loudness} LUFS, the level YouTube plays at`);
      // Windows can refuse to replace a file that the page is reading. The next look tries again.
      const onLook = async (canvas) => { try { fs.writeFileSync(at('making.tmp'), await smallJpeg(canvas, format === 'short' ? 480 : 854)); fs.renameSync(at('making.tmp'), at('making.jpg')); } catch { /* only a preview */ } };
      if (!(script.over?.react && captions === 'off')) note(`Drawing ${Math.round(timeline.seconds * 30).toLocaleString('en-US')} frames at ${painter.W} x ${painter.H}`);
      // A reaction without captions is put together already, so its picture is taken as it is. Drawing it again would only take longer.
      if (script.over?.react && captions === 'off' && !asks) await joinSound({ video: script.over.file, wav, seconds: timeline.seconds, output: unfinished, onProgress: (p) => onProgress('Drawing the video', p) });
      else await renderVideo({ painter, onLook, seconds: timeline.seconds, wav, mastered: true, output: unfinished, onProgress: (p) => onProgress('Drawing the video', p) });
      tell({ did: { picture: `${painter.W} x ${painter.H}` } }); onProgress('Checking the finished file', 0);
      check = await verifyVideo(unfinished, { width: painter.W, height: painter.H, seconds: timeline.seconds, voiced, ownPicture: Boolean(script.over) });
      fs.renameSync(unfinished, at('video.mp4')); tell({ did: { check: 'Passed' } }); note('The finished file passed: size, length, picture and sound');
    } finally { for (const f of [unfinished, wav, at('making.jpg'), at('making.tmp')]) try { fs.rmSync(f, { force: true, maxRetries: 3 }); } catch { /* a leftover must not fail a finished video */ } }

    fs.writeFileSync(at('captions.srt'), toSrt(captionPieces(timeline, 42)));
    await addStill(shown.script, folder);
    // A video of its own words has one long scene to show. Its thumbnail is about the words.
    await new ThumbnailDesignerAgent({ theme: colors }).design(script.over ? { ...shown.script, scenes: [...shown.script.scenes, ...script.scenes] } : script, folder, { format, facts });
    fs.writeFileSync(at('contact-sheet.jpg'), await this.contactSheet(painter, script.over ? slices(timeline.seconds) : timeline));
    const seo = new SEOOptimizerAgent({ settings }).build(script.over?.words ? shown.script : script, script.over?.words ? shown.timeline : pace ? { seconds: 0, scenes: [] } /* a cut Short has no chapters */ : timeline, { ownVoice: voice ? voice === 'your own' : engine === 'mine', real: engine === 'you', footage: [...new Set([...film?.about.credits ?? [], ...script.asks?.credits ?? []])], face: hasFace, music: creditLine(soundtrack) });
    writeJsonFile(at('youtube.json'), seo);
    fs.writeFileSync(at('paste-into-youtube.txt'), `TITLE\n${seo.title}\n\nDESCRIPTION\n${seo.description}\n\nTAGS\n${seo.tags.join(', ')}\n`);
    return { format, theme: settings.theme, colors: colorsOf(settings), variant, voice: voice ? voice : engine === 'kokoro' ? settings.voice : engine === 'mine' ? 'your own' : engine === 'you' ? 'your recording' : engine, seconds: timeline.seconds, check, seo, listenTo, ...(film ? { footage: { line: footageLine(film.about), have: film.about.have, wanted: film.about.wanted, notes: film.about.notes, eyes: film.about.eyes, keys: film.keys } } : {}), face: hasFace ? face : null, sound: { song: soundtrack.song?.name ?? null, own: Boolean(soundtrack.song?.own), effects: soundtrack.effects, loudness: soundtrack.loudness, captions } };
  }

  // One frame near the end of every scene, for a ten-second look before approving.
  async contactSheet(painter, timeline) {
    const n = timeline.scenes.length; const cols = Math.min(4, n); const w = painter.tall ? 270 : 480; const h = Math.round(w * painter.H / painter.W); const rows = Math.ceil(n / cols);
    const sheet = createCanvas(cols * (w + 8) + 8, rows * (h + 8) + 8); const g = sheet.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, sheet.width, sheet.height);
    for (const [i, s] of timeline.scenes.entries()) { const t = Math.max(s.start, Math.min(s.end, s.sentences.at(-1).end) - 0.35); await painter.seek(t); painter.draw(t); g.drawImage(painter.canvas, 8 + (i % cols) * (w + 8), 8 + Math.floor(i / cols) * (h + 8), w, h); }
    painter.close();
    return sheet.encode('jpeg', 85);
  }
}
