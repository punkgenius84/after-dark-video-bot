#!/usr/bin/env node
import { FACT_MODES } from './utils/fact-mode.js';
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { Database } from './database/db.js';
import { makeVideo, carryOn, draftFromTopicList, clearStale, goOnWith, pickOpening } from './pipeline.js';
import { PublishingSchedulingAgent } from './agents/publishing-scheduling-agent.js';
import { EXTRAS, goodNews, VERIFY, VERIFY_HELP } from './utils/youtube-says.js';
import { AnalyticsOptimizationAgent } from './agents/analytics-optimization-agent.js';
import { makeShorts } from './agents/shorts-agent.js';
import { aboutPick, readFinished, readPlan } from './utils/shorts.js';
import { checkVideo, printCheck } from './utils/boring-check.js';
import { clock } from './utils/timeline.js';
import { learnChannels, signIn } from './utils/youtube-auth.js';
import { channels, nameOf, settle } from './utils/channels.js';
import { madeFor, makeFor } from './utils/made-for.js';
import { doctor, setupQuestions } from './utils/setup.js';
import { KINDS } from './utils/trend-names.js';
import { checkEdits } from './utils/viral-format.js';
import { installPack } from './utils/packs.js';
import { addMyVoice, copierPack, forgetMyVoice, folder as myVoiceFolder, myVoiceProblem, READ_THIS } from './utils/my-voice.js';
import { RATE, chooseEngine, speakLine, withVoice } from './utils/tts.js';
import { checkPitch } from './utils/pitch.js';
import { sentences } from './utils/script-file.js';
import { writeWav } from './utils/wav.js';
import { addMyFace, forgetMyFace } from './utils/my-face.js';
import { FACES, faceProblem } from './utils/faces.js';
import { planFromFlags } from './utils/media-plan.js';
import { findFootage, loadPlan, savePlan, showPlan } from './utils/footage.js';
import { readScript } from './utils/script-file.js';
import { addSong, removeSong } from './utils/my-music.js';
import { songSample } from './utils/soundtrack.js';
import { soundChoices, soundFlags } from './utils/sound-choices.js';
import { loadSettings, paths, saveSettings } from './utils/config.js';
import { aboutLooks, AUTO, colorsFrom, LOOK_IDS } from './utils/looks.js';
import { ANY_LENGTH } from './utils/lengths.js';
import { look, prepare } from './utils/update.js';
import { agree, needAgreement } from './utils/youtube-consent.js';
import { spanishCommand } from './utils/spanish-command.js';
import { Logger, UserError } from './utils/logger.js';

const HELP = `After Dark Video Bot

  node cli.js setup                               channel name, look, your YouTube answers
  node cli.js voice                               download the free offline voice
  node cli.js my-voice                            what to record, and how to add your own voice
  node cli.js my-voice pitch 2                    make your copied voice higher (-6 to 6, 0 is off)
  node cli.js my-face me.jpg --mine yes           add a photo or short video for the talking face
  node cli.js doctor                              check that everything needed is here
  node cli.js make --script my-scripts/x.md       make a video from your own script
  node cli.js make --topic "SIM swaps"            research and write it first (needs a writer)
        --source https://...                      use these pages, not Wikipedia (repeat it)
        --angle "what you want to say"            your own take
        --length 30s|60s|90s|3min for a Short, 3min|6min|8min for a wide one
          --format wide|short   --theme auto|ink|paper|...
        --colors 10151d-f6b73c-x                  its back, main and second color, x for the look's own
        --voice mine|am_michael|af_heart|...      which voice reads it
        --face off|local|heygen                   talking face: none, free on your card, or paid
        --music auto|calm|curious|tense|tech|upbeat|serious|off   --volume soft|normal|loud   --effects on|off
        --captions pop|marker|big|sing|look|clean|off
        --media photo.jpg --media 3:clip.mp4      your own files on its scenes, in order or on scene 3
  node cli.js make --trend                        pick what is trending on your topics, find pages, write it and make a draft
  node cli.js make --topic "..." --fact-check off   auto, on or off, for this video only
  node cli.js make --trend=VIDEO_ID               the same for one row of the Trends page
        --subject "..."                           change what it is about. --angle, --source and the rest work too
        --way howto|mistakes|story|compare|...    how it is told
        --no-views                                leave your saved views out of this one
  node cli.js make --over-video trip.mp4 --script words.txt --title "My trip"
                                                  your voice over one video. A blank line is a pause
        --fit fill|whole   --sound off|low|on     for your files: cut to fit or all of it, and their own sound
  node cli.js make --topic "..." --pick-opening   write it, then stop so you can pick the first line
  node cli.js opening ID 2                        go on with opening 2. Or --say "..." --show "..." for your own
        --new                                     for a finished video: a new draft with that opening
        --footage on|off                          real clips from free sites, found for each part of the script
  node cli.js footage --script x.md               only find the clips, so you can look at them first
        --again                                   look for other ones
  node cli.js talk recording.m4a                  a recording or video of you, with "hey AI, show ..." said in it
  node cli.js asked ID                            make it, after you looked over what it heard
  node cli.js react me.mp4 their-video.mp4        your recording and the video you react to, in one picture
                                                  you start in the corner. The dashboard lets you place yourself
  node cli.js old-prices                          test the Bitcoin and Ethereum prices from before March 2024
  node cli.js spend ID 1.25                       say yes to a paid face, up to that many dollars
  npm start                                       dashboard, to watch, approve and upload

  node cli.js songs                               all songs, for --music
  node cli.js my-music song.mp3 --mine yes        add a song of yours. --credit "..." goes in the description
  node cli.js looks                               all looks, for --theme
  node cli.js shorts ID                           the parts of a finished video that work as a Short
  node cli.js shorts ID 1 3                       make Shorts of numbers 1 and 3 on that list
  node cli.js boring ID                           spots that may lose viewers, with a fix for each
  node cli.js spanish use pc|gemini|off           Spanish subtitles: a free translator on this PC, your free Gemini key, or none
  node cli.js spanish ID                          write them for a finished video, and show what to check
  node cli.js spanish approve ID                  after you read them. Then they go up with the video
        --spanish-read                            also when some lines still have a note, because you read those
  node cli.js spanish send ID                     send them to a video that is already on YouTube
  node cli.js list                                all videos
  node cli.js topic add "..." [--angle "..."]     add to the topic list
  node cli.js next                                draft the next topic on the list
  node cli.js approve ID --kids no --paid no --ai no [--privacy private|unlisted|public]
                                                  with more than one channel: --channel "NAME"
                         [--at 2027-01-15T14:00] [--facts-reviewed]
  node cli.js upload ID                           send an approved video to YouTube
  node cli.js resend ID [thumbnail|captions]      send only that again, to a video that is already up.
                                                  It sends the file that is in the video's folder now
  node cli.js reset ID                            clear a stopped upload after you checked Studio
  node cli.js stats                               real numbers from YouTube
  node cli.js signin                              sign in to YouTube
  node cli.js signin --add                        one more channel, next to the ones you have
  node cli.js channels                            the channels you're signed in to
  node cli.js update                              is there a new version?
  node cli.js update get                          download it. It goes in the next time you open EZSetup.bat`;

const SAMPLE_LINE = 'Hey, this is how I sound. Your next video starts right here.';

const options = {
  script: { type: 'string' }, topic: { type: 'string' }, trend: { type: 'string' }, subject: { type: 'string' }, like: { type: 'string' }, 'no-views': { type: 'boolean' }, way: { type: 'string' }, not: { type: 'string', multiple: true }, angle: { type: 'string' }, source: { type: 'string', multiple: true }, length: { type: 'string' }, remake: { type: 'string' }, format: { type: 'string' }, theme: { type: 'string' }, colors: { type: 'string' },
  privacy: { type: 'string' }, channel: { type: 'string' }, add: { type: 'boolean' }, at: { type: 'string' }, kids: { type: 'string' }, paid: { type: 'string' }, ai: { type: 'string' }, 'facts-reviewed': { type: 'boolean' }, 'spanish-read': { type: 'boolean' }, voice: { type: 'string' }, face: { type: 'string' }, mine: { type: 'string' }, seen: { type: 'string' }, from: { type: 'string' }, media: { type: 'string', multiple: true }, 'over-video': { type: 'string' }, title: { type: 'string' }, name: { type: 'string' }, fit: { type: 'string' }, sound: { type: 'string' }, 'pick-opening': { type: 'boolean' }, say: { type: 'string' }, show: { type: 'string' }, new: { type: 'boolean' }, music: { type: 'string' }, volume: { type: 'string' }, effects: { type: 'string' }, captions: { type: 'string' }, credit: { type: 'string' }, footage: { type: 'string' }, 'fact-check': { type: 'string' }, 'or-next': { type: 'boolean' }, again: { type: 'boolean' }, json: { type: 'boolean' }, agree: { type: 'string' }, help: { type: 'boolean', short: 'h' },
};
const oneOf = (name, value, list) => { if (value !== undefined && !list.includes(value)) throw new UserError(`--${name} must be one of: ${list.join(', ')}`); return value; };
const likeFrom = (text) => { try { return checkEdits(JSON.parse(text)); } catch { throw new UserError('--like has to be the lines of the card as JSON, like {"hook":"a question"}.'); } };
const yesNo = (name, value) => { if (value === undefined) return undefined; return oneOf(name, value, ['yes', 'no']) === 'yes'; };

function progress(json) {
  let last = ''; let shown = -1;
  return (step, part) => {
    const p = Math.floor(part * 20) * 5; if (step === last && p === shown) return;
    if (json) console.log(`@@${JSON.stringify({ step, percent: p })}`); else if (step !== last || p % 25 === 0) console.log(`  ${step} ${p ? `${p}%` : ''}`);
    last = step; shown = p;
  };
}

function tellMissing({ news, missing }) {
  if (!missing?.length) return; console.log(news); for (const m of missing) console.log(`  ${m.text}${m.why === 'phone' ? `\n  Verify it here: ${VERIFY}\n  YouTube's help page: ${VERIFY_HELP}` : ''}`);
}

async function myVoice(file, mine, value, onProgress = () => {}, from) {
  if (file === 'pitch') { saveSettings({ voicePitch: checkPitch(value ?? NaN) }); console.log(`Your copied voice is now set to pitch ${Number(value)}.`); file = undefined; }
  if (file === 'forget') { forgetMyVoice(); console.log('Your recording and every line spoken with it are deleted. Finished videos stay.'); return; }
  if (file) { onProgress('Listening to your recording', 0); await addMyVoice(path.resolve(file), { mine, from: from === undefined || from === '' ? null : Number(from) }); }
  await installPack(copierPack(), { onProgress }); await installPack('listener', { onProgress });
  if (myVoiceProblem()) { console.log(`Now record yourself reading this for about 30 seconds, in a quiet room. Talk the way you talk to a friend: normal volume, normal energy, with your usual ups and downs. The copy sounds exactly as lively, or as flat, as the recording:\n\n${READ_THIS}\n\nWindows Sound Recorder or your phone both work. Then run:\n  node cli.js my-voice "C:\\path\\to\\recording.m4a" --mine yes\n\nOnly add your own voice, or one whose owner told you that you can.`); return; }
  console.log('Speaking a test line'); onProgress('Speaking a test line in your voice', 0); const listen = path.join(myVoiceFolder(), 'listen-to-me.wav');
  const { samples } = await speakLine(SAMPLE_LINE, { engine: 'mine', settings: loadSettings(), cacheDir: path.join(paths.data, 'voice-cache') }); writeWav(listen, samples, RATE);
  fs.rmSync(path.join(myVoiceFolder(), 'take.bin'), { force: true }); // the page's upload, no longer needed
  console.log(`Listen to it: ${listen}\nToo low or too high? Try: node cli.js my-voice pitch 2\nTo use it on every video, set "voiceEngine": "mine" in config/settings.json. For one video, add --voice mine.`);
}

async function myFace(file, mine) {
  if (file === 'forget') { forgetMyFace(); console.log('Your picture, your video and every talking face made here are deleted. Finished videos stay.'); return; }
  if (!file) throw new UserError('Give me a photo or a short video: node cli.js my-face "C:\\path\\to\\me.jpg" --mine yes');
  console.log(`Your face is saved on this PC, at ${await addMyFace(path.resolve(file), { mine })}`);
  for (const [kind, name] of [['local', 'Free, on this PC (--face local)'], ['heygen', 'HeyGen, paid (--face heygen)']]) console.log(`${name}: ${faceProblem(kind) ?? 'ready'}`);
}

async function update(what, version, json) {
  const current = JSON.parse(fs.readFileSync(path.join(paths.root, 'package.json'), 'utf8')).version;
  if (what === undefined) {
    const u = await look({ current }); if (!u.newer) { console.log(`You have the newest version, ${current}.`); return; }
    console.log(`Version ${u.version} is out. You have ${current}.`); for (const n of u.news) { console.log(`\n${n.version}`); for (const p of n.points) console.log(`  - ${p}`); } console.log(`\nRead it on GitHub: ${u.page}\nGet it with: node cli.js update get`); return;
  }
  if (what !== 'get') throw new UserError('Use "node cli.js update" to look and "node cli.js update get" to download it.');
  const got = await prepare({ version, current, onProgress: progress(json) }); if (json) console.log(`@@${JSON.stringify({ ready: got.version })}`); else console.log(`Version ${got.version} is ready. Close the bot's window and open EZSetup.bat. It goes in then.`);
}

// What to say when the second channel came back as the first.
const SAME_AGAIN = 'If Google showed a list with your other channel on it, try once more and pick that one. If it never showed the other one, your Google project most likely lets in only the account that made it. Open "Google doesn\'t show my other channel" in Setup, under Your channel, for the way around it.';
// The commands that make a video. Each is for one channel, so its name and last line are right.
const MAKES = ['make', 'next', 'talk', 'asked', 'spend', 'opening', 'goon', 'shorts', 'react'];

async function main() {
  const args = process.argv.slice(2); if (args[0] === 'my-voice' && args[1] === 'pitch') args.splice(2, 0, '--'); // so -2 is a number, not an option
  // "--trend" alone means pick one, and some video ids start with a dash.
  const t = args.indexOf('--trend'); if (t >= 0) { const id = /^[\w-]{11}$/.test(args[t + 1] ?? '') && !args[t + 1].startsWith('--') ? args[t + 1] : ''; args.splice(t, id ? 2 : 1, `--trend=${id}`); }
  let parsed; try { parsed = parseArgs({ args, options, allowPositionals: true }); } catch (error) { throw new UserError(error.message); }
  const { values: v, positionals: [command, ...rest] } = parsed;
  if (!command || v.help) { console.log(HELP); return; }
  if (command === 'setup') { await setupQuestions(); return; }
  if (command === 'voice') { await installPack('kokoro', { onProgress: v.json ? progress(true) : undefined }); return; }
  if (command === 'my-voice') { await myVoice(rest[0], yesNo('mine', v.mine), rest[1], v.json ? progress(true) : undefined, v.from); return; }
  // Used by the dashboard's play buttons.
  if (command === 'sample') { const settings = withVoice(loadSettings(), rest[0]); const engine = chooseEngine(settings); const parts = [];
    // Sentence by sentence, the way the video speaks it, so a line heard here is kept for the video.
    if (v.say && engine === 'elevenlabs') throw new UserError('ElevenLabs charges for each line, so it isn\'t played here.'); for (const line of v.say ? sentences(v.say) : [SAMPLE_LINE]) { if (parts.length) parts.push(new Int16Array(Math.round(RATE * 0.28))); parts.push((await speakLine(line, { engine, settings, cacheDir: path.join(paths.data, 'voice-cache') })).samples); }
    const all = new Int16Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } writeWav(rest[1], all, RATE); return; }
  if (command === 'old-prices') { const { tryOld } = await import('./utils/ask/old-prices.js'); for (const c of await tryOld()) { console.log(`\n${c.name}, from trades recorded on Ethereum`); for (const x of c.points) console.log(`  ${new Date(x.at).toISOString().slice(0, 10)}  $${x.value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`); } console.log('\nCompare December 15, 2023 with any price site. It should be close.'); return; }
  if (command === 'songs') { const c = soundChoices(loadSettings()); for (const s of c.songs) console.log(`${s.id.padEnd(21)} ${s.name.padEnd(14)} ${s.about}`); for (const s of c.own) console.log(`own:${s.id.padEnd(17)} ${s.name}`); console.log('\nUse one with: node cli.js make ... --music calm'); return; }
  if (command === 'my-music') {
    if (rest[0] === 'forget' && rest[1]) { removeSong(rest[1].replace(/^own:/, '')); console.log('That song is deleted from this PC. Finished videos keep it.'); return; } if (!rest[0]) throw new UserError('Give me a music file: node cli.js my-music "C:\\path\\to\\song.mp3" --mine yes   (--mine yes means you may use it in videos that earn money)');
    const s = await addSong(path.resolve(rest[0]), { name: v.title ?? path.parse(rest[0]).name, credit: v.credit, mine: yesNo('mine', v.mine) }); console.log(`Added "${s.name}". Use it with: --music own:${s.id}`); return;
  }
  // Used by the dashboard's play buttons.
  if (command === 'song') { await songSample(rest[0], rest[1]); return; }
  if (command === 'my-face') { await myFace(rest[0], yesNo('mine', v.mine)); return; }
  if (command === 'looks') { for (const l of aboutLooks()) console.log(`${l.id.padEnd(11)} ${l.name.padEnd(14)} ${l.blurb}`); return; }
  if (command === 'channels') { const list = await learnChannels(); if (!list.length) console.log('None yet. Sign in with: node cli.js signin'); for (const c of list) console.log(`${nameOf(c)}${c.main && list.length > 1 ? '  (main)' : ''}${c.lostAt ? '  (sign in again)' : ''}\n  id      ${c.id ?? 'not known yet'}${c.handle ? `\n  handle  ${c.handle}` : ''}`); return; }
  if (command === 'signin') { if (yesNo('agree', v.agree)) agree(); needAgreement(); if (v.json) progress(true)('Waiting for you on Google\'s page', 0); await learnChannels(); const db = new Database(); try { settle(db); const { channel, again } = await signIn({ add: v.add }); settle(db); const text = !channel?.name ? '' : v.add && again ? `Google gave back ${channel.name}, and that one is on your list already. Nothing changed. ${SAME_AGAIN}` : `Signed in as ${channel.name}.`; if (v.json) console.log(`@@${JSON.stringify({ said: text })}`); else if (text) console.log(text); } finally { db.close(); } return; }
  if (command === 'update') { await update(rest[0], rest[1], v.json); return; }
  if (command === 'doctor') {
    const checks = await doctor(); for (const c of checks) { console.log(`${c.ok ? 'OK      ' : c.needed ? 'MISSING ' : 'optional'}  ${c.name}: ${c.text}`); if (!c.ok) for (const [i, x] of (c.steps ?? []).entries()) console.log(`            ${i + 1}. ${x.text}${x.copy ? `\n               ${x.copy}` : ''}`); }
    if (checks.some((c) => c.needed && !c.ok)) process.exitCode = 1; return;
  }
  if (command === 'footage') {
    if (!v.script) throw new UserError('Say which script: node cli.js footage --script my-scripts/x.md'); const file = path.resolve(v.script); const settings = loadSettings(); const format = oneOf('format', v.format, ['wide', 'short']) ?? settings.format; const script = readScript(file);
    const plan = savePlan(file, format, await findFootage({ script, format, old: loadPlan(file, format), again: v.again, ai: settings.footageAi, onProgress: progress(v.json) })); if (v.json) return;
    for (const s of showPlan(plan, script).shots) if (s.mode !== 'off') console.log(`Scene ${s.scene + 1}  ${s.pick ? `${s.pick.title ?? s.pick.name}${s.pick.page ? `  (${s.pick.site}, ${s.pick.license}) ${s.pick.page}` : ''}` : 'no clip'}\n         "${s.text.slice(0, 90)}"`); for (const n of plan.notes) console.log(n); return;
  }
  const db = new Database();
  try {
    if (MAKES.includes(command)) makeFor(command === 'make' || command === 'next' || command === 'talk' || command === 'react' ? v.channel ?? madeFor(v.remake ? db.video(v.remake)?.folder ?? '' : v.script ? path.dirname(path.resolve(v.script)) : '') : madeFor(db.video(rest[0])?.folder ?? ''));
    clearStale(db); const publisher = new PublishingSchedulingAgent({ db }); const onProgress = progress(v.json); const id = rest[0];
    const choices = { length: oneOf('length', v.length, ANY_LENGTH), format: oneOf('format', v.format, ['wide', 'short']), theme: oneOf('theme', v.theme, [AUTO, ...LOOK_IDS]), ...(v.colors ? { colors: colorsFrom(v.colors) } : {}), voice: v.voice, face: oneOf('face', v.face, FACES), footage: oneOf('footage', v.footage, ['on', 'off']), factCheck: oneOf('fact-check', v['fact-check'], FACT_MODES), sound: soundFlags(v) }; withVoice(loadSettings(), v.voice);
    if (command === 'talk' || command === 'asked') {
      const { startTalk, goOn } = await import('./agents/talk-agent.js'); const { loadList, needsYou, sayAsk } = await import('./utils/ask/list.js'); if (command === 'talk' && !id) throw new UserError('Give me your recording: node cli.js talk "C:\\path\\to\\recording.m4a"'); if (command === 'asked' && !id) throw new UserError('Say which video: node cli.js asked VIDEO-ID');
      if (command === 'talk') { const video = await startTalk({ db, file: path.resolve(id), name: v.name ?? path.basename(id), title: v.title, ...choices, onProgress }); if (v.json) { console.log(`@@${JSON.stringify({ done: video.id })}`); return; } const list = loadList(video.folder); console.log(`\n${video.title}\n  id      ${video.id}`); for (const a of list.asks.filter((x) => x.state !== 'cut')) console.log(`  ${a.state === 'on' ? ' ' : a.state === 'maybe' ? '?' : '-'} "${a.text}"\n       ${sayAsk(a.want)}: ${a.got?.problem ?? a.got?.about ?? a.why ?? ''}`); const left = needsYou(list); console.log(left.length ? `\n${left.length} need you. Open the dashboard (npm start) to look them over.` : `\nTo make it: node cli.js asked ${video.id}`); return; }
      const video = await goOn({ db, id, onProgress }); if (v.json) console.log(`@@${JSON.stringify({ done: video.id })}`); else console.log(`\n${video.title}\n  video   ${path.join(video.folder, 'video.mp4')}\n\nWatch it, then approve it in the dashboard (npm start).`); return;
    }
    if (command === 'react') {
      const { startReact } = await import('./agents/react-agent.js'); let plan; if (/\.json$/i.test(id ?? '')) { plan = JSON.parse(fs.readFileSync(id, 'utf8')); if (plan.take) plan.take = path.join(paths.data, 'talk', path.basename(plan.take)); } else { if (rest.length < 2) throw new UserError('Give me both: node cli.js react "C:\\path\\to\\me.mp4" "C:\\path\\to\\their-video.mp4"'); const { addMediaFile } = await import('./utils/media.js'); plan = { take: path.resolve(id), main: (await addMediaFile(path.resolve(rest[1]))).id, title: v.title, format: choices.format, theme: choices.theme, react: {} }; }
      const video = await startReact({ db, ...plan, onProgress }); if (v.json) console.log(`@@${JSON.stringify({ done: video.id })}`); else console.log(`\n${video.title}\n  id      ${video.id}\n  video   ${path.join(video.folder, 'video.mp4')}\n\nWatch it, then approve it in the dashboard (npm start).`); return;
    }
    if (command === 'make' || command === 'next' || command === 'spend' || command === 'opening' || command === 'goon') {
      const video = command === 'goon' ? await goOnWith({ db, id, onProgress }) : command === 'opening' ? await pickOpening({ db, id, ...(v.say ? { own: { say: v.say, show: v.show } } : { n: Number(rest[1] ?? NaN) - 1 }), another: v.new === true, onProgress }) : command === 'spend' ? await carryOn({ db, id, dollars: Number(String(rest[1] ?? '').replace('$', '')), onProgress }) : command === 'next' ? await draftFromTopicList(db, { ...choices, onProgress }) : await makeVideo({ db, scriptFile: v.script, topic: v.topic, trend: v.trend === undefined ? undefined : { key: v.trend, subject: v.subject, like: v.like ? likeFrom(v.like) : null, orNext: v['or-next'] === true, way: oneOf('way', v.way, KINDS), not: v.not }, angle: v.angle, views: v['no-views'] !== true, sourceUrls: v.source, openings: v['pick-opening'] === true, again: v.remake, ...choices, onProgress, ...await planFromFlags({ media: v.media, over: v['over-video'], script: v.script, title: v.title, fit: oneOf('fit', v.fit, ['fill', 'whole']), sound: oneOf('sound', v.sound, ['off', 'low', 'on']) }, onProgress) });
      if (!video) return;
      if (v.json) console.log(`@@${JSON.stringify({ done: video.id })}`);
      if (video.details.choose === 'opening') { console.log(`\n${video.title}\n  Pick the opening:`); for (const [i, o] of video.details.plan.openings.list.entries()) console.log(`  ${i + 1}  ${o.say}\n     On screen: ${o.show}`); console.log(`  To go on: node cli.js opening ${video.id} 1`); return; }
      if (video.status === 'waiting') { const q = video.details.quote; console.log(`\n${video.title}\n  The voice is ready. HeyGen would charge about $${q.dollars.toFixed(2)} for ${q.seconds} seconds of talking face. Nothing is spent yet.\n  Your photo and this narration would be sent to HeyGen.\n  To go ahead: node cli.js spend ${video.id} ${q.dollars.toFixed(2)}`); return; }
      console.log(`\n${video.title}\n  id      ${video.id}\n  video   ${path.join(video.folder, 'video.mp4')}\n  facts   ${video.facts.summary}`);
      for (const f of video.facts.figures.filter((x) => ['not found', 'not checked'].includes(x.status))) console.log(`  CHECK   ${f.where}: "${f.figure}" is ${f.status}`);
      for (const w of video.facts.warnings) console.log(`  CHECK   ${w.where}: ${w.why}: "${w.sentence}"`);
      for (const l of video.details.listenTo) console.log(`  LISTEN  "${l.text}" may have come out as "${l.heard}"`);
      for (const s of video.facts.unreadSources) console.log(`  UNREAD  ${s.name}: ${s.error}`);
      console.log('\nWatch it, then approve it in the dashboard (npm start).');
    } else if (command === 'shorts') {
      const parent = db.video(id); if (!parent) throw new UserError(`There is no video "${id}"`, 'not_found');
      if (rest.length > 1) { const made = await makeShorts({ db, id, ids: rest.slice(1), onProgress }); if (v.json) console.log(`@@${JSON.stringify({ done: id })}`); for (const m of made) console.log(`${m.title}\n  id      ${m.id}\n  video   ${path.join(m.folder, 'video.mp4')}`); return; }
      const finished = readFinished(parent); const { picks } = readPlan(parent, finished); if (!picks.length) console.log('No part of this video stands alone well enough. You can still pick one yourself on the page.');
      for (const [i, p] of picks.entries()) { const a = aboutPick(finished, p); console.log(`${i + 1}. ${a.title}\n   ${clock(a.start)} to ${clock(a.end)}, ${Math.round(a.seconds)} seconds\n   starts: ${finished.lines[p.from].text}\n   ends:   ${finished.lines[p.to].text}`); }
    } else if (command === 'boring') { const parent = db.video(id); if (!parent) throw new UserError(`There is no video "${id}"`, 'not_found'); printCheck(await checkVideo(parent));
    } else if (command === 'list') { for (const x of db.videos()) console.log(`${x.status.padEnd(10)} ${x.id}  ${x.title}${x.youtube_id ? `  https://youtu.be/${x.youtube_id}` : ''}${x.error ? `\n           ${x.error}` : ''}${x.missing ? `\n           ${goodNews(x.missing)} ${x.missing.map((m) => m.text).join(' ')}` : ''}`);
    } else if (command === 'spanish') { await spanishCommand({ rest, v, db, publisher, onProgress });
    } else if (command === 'topic') { if (rest[0] === 'add' && rest[1]) console.log(db.addTopic(rest[1], v.angle) ? 'Added.' : 'That topic is already on the list.'); else for (const t of db.topics()) console.log(`${t.status.padEnd(8)} ${t.topic}`);
    } else if (command === 'approve') {
      await publisher.approve(id, { channel: v.channel, privacy: v.privacy, publishAt: v.at, madeForKids: yesNo('kids', v.kids), paidPromotion: yesNo('paid', v.paid), realisticAi: yesNo('ai', v.ai), factsReviewed: v['facts-reviewed'] }); console.log(`Approved. Send it with: node cli.js upload ${id}`);
    } else if (command === 'upload') { const r = await publisher.upload(id, { onProgress: (p) => onProgress('Uploading', p) }); console.log(`https://youtu.be/${r.youtubeId} (${r.privacy})`); tellMissing(r); if (v.json) console.log(`@@${JSON.stringify({ done: id })}`);
    } else if (command === 'resend') {
      const step = rest[1] ?? 'thumbnail'; const name = EXTRAS[step]?.name; if (name) { onProgress(`Sending the ${name}`, 0); if (!v.json && db.video(id)) console.log(`  ${path.join(db.video(id).folder, EXTRAS[step].file)}`); }
      const r = await publisher.resend(id, step, { seen: v.seen }); if (r.sent) console.log(`The ${name} ${step === 'captions' ? 'are' : 'is'} on YouTube now: https://youtu.be/${r.youtubeId}`); tellMissing(r);
    } else if (command === 'reset') { publisher.resetUpload(id); console.log('Reset to draft. Approve it again before you upload.');
    } else if (command === 'stats') {
      const r = await new AnalyticsOptimizationAgent({ db }).collect(); if (!r.available) throw new UserError(`Your numbers aren't available: ${r.reason}`);
      if (!r.videos.length) console.log('Nothing is uploaded yet, so there are no numbers.');
      for (const x of r.videos) console.log(x.available ? `${x.title}\n  ${x.views} views, ${x.likes ?? 'hidden'} likes, ${x.comments ?? 'hidden'} comments${x.watch ? `, ${x.watch.averageViewPercentage.toFixed(0)}% watched on average` : `\n  Watch time not available: ${x.watchReason}`}` : `${x.title}\n  ${x.reason}`);
    } else throw new UserError(`I don't know "${command}".\n\n${HELP}`);
  } finally { db.close(); }
}

main().catch((error) => {
  if (process.argv.includes('--json')) console.log(`@@${JSON.stringify({ error: error.message, code: error.code, why: error.why })}`);
  const here = { no_voice: 'Here: node cli.js voice', no_writer: 'Here: put GEMINI_API_KEY in .env, use Ollama, or write the script yourself: node cli.js make --script my-scripts/your-file.md', not_signed_in: 'Here: node cli.js signin' }[error.code]; // the page has buttons for these
  new Logger('agent').error(here && !process.argv.includes('--json') ? `${error.message} ${here}` : error.message, error instanceof UserError ? undefined : error);
  process.exitCode = 1;
});
