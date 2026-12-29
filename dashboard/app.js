// Every value from a video, source or YouTube goes in as text, never as HTML.
const key = document.querySelector('meta[name=agent-key]').content;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children.filter((c) => c !== null && c !== undefined && c !== false)); return n; };
async function ask(path, body) { const r = await fetch(`/api${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Agent-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) throw new Error((await r.json()).error); return r; }
const api = async (path, body) => (await ask(path, body)).json();
const clock = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const STATES = { asks: ['Look over your list', 'todo'], opening: ['Pick your opening', 'todo'], making: ['Being made', ''], waiting: ['Needs your OK on the price', 'todo'], draft: ['Ready for you to watch', 'todo'], approved: ['Approved, not uploaded yet', 'todo'], uploading: ['Upload not finished', 'todo'], uploaded: ['On YouTube', 'good'], failed: ['Didn\'t finish', 'bad'] };
const FACE_NAMES = { off: 'None, voice only', local: 'Free, on this PC', heygen: 'HeyGen, paid' };
const voiceName = (v) => (v === 'mine' || v === 'your own' ? 'My own voice' : v === 'windows' ? 'Windows, robotic' : v ? v.replace(/^[ab][fm]_/, '').replace(/^./, (c) => c.toUpperCase()) : 'None yet');
const voiceTip = (v) => (/^[ab][fm]_/.test(v) ? `${{ a: 'American', b: 'British' }[v[0]]} ${v[1] === 'f' ? 'woman' : 'man'}` : '');
let taping = null; let state = null; let page = 'make'; let open = null; let openVersion = ''; let scene = 0; let live = { startedAt: null, log: [], wave: [] };
const picked = (name) => document.querySelector(`input[name=${name}]:checked`)?.value;
const sending = (id) => state?.job?.kind === 'Uploading' && state.job.video === id;
const stamp = (v) => `${window.channelsPart?.stamp() ?? ''}|${v.status}|${v.choose ?? v.details?.choose ?? ''}|${v.error}|${JSON.stringify(v.missing)}|${sending(v.id)}`;
const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; }; // so a screen reader doesn't read it again
// The other steps can't tell how far they are, so they show no number.
const measured = (j) => ['Speaking the script', 'HeyGen is making the talking face', 'Drawing the video', 'Uploading', 'Finding footage', 'Cutting the clips', 'Reading your recording', 'Listening to you', 'Getting what you asked for', 'Finding a spot beside you', 'Putting you in the video'].includes(j.step) || j.step.startsWith('Downloading');
const progress = (j) => `${j.step}${measured(j) ? ` ${j.percent}%` : ''}`;
// The bot does one thing at a time, and most of it runs in the background: a voice that comes in, clips, an upload.
// A button that has to wait for that says so right where it is, and comes on by itself.
const idle = (b, notYet) => { b.dataset.idle = ''; b.notYet = notYet; return b; }; // off while the bot is busy, and on again after
const holding = (more = false) => (state?.job ? `${state.job.kind}${measured(state.job) && state.job.percent ? `, ${state.job.percent}%` : ''}. ${more ? 'These buttons come on by themselves' : 'This button comes on by itself'} when that's done.` : '');
const waitsFor = (v) => ['draft', 'waiting', 'uploading'].includes(v.status) || (v.status === 'approved' && state.youtube); // without YouTube you put it up yourself, so it isn't waiting here
const making = () => ['Making a video', 'Making the talking face', 'Making Shorts'].includes(state?.job?.kind);

/* the signal path */
const STEPS = { 'Writing the Spanish subtitles': 'check', 'Picking a trend': 'trend', 'Looking for trends': 'trend', 'Finding pages': 'pages', 'Watching how it is made': 'pages', 'Researching and writing': 'script', 'Reading the sources': 'facts', 'Reading your recording': 'script', 'Listening to you': 'script', 'Getting what you asked for': 'facts', 'Cutting your video': 'voice', 'Finding a spot beside you': 'picture', 'Putting you in the video': 'picture', 'Finding footage': 'footage', 'Looking at the clips': 'footage', 'Downloading the clips': 'footage', 'Cutting the clips': 'picture', 'Writing openings': 'facts', 'Getting the numbers': 'facts', 'Getting the pages': 'facts', 'Speaking the script': 'voice', 'Cutting the voice': 'voice', 'Making the talking face on this PC': 'face', 'HeyGen is making the talking face': 'face', 'Mixing the sound': 'picture', 'Drawing the video': 'picture', 'Checking the finished file': 'check' };
const TITLES = { trend: 'Trend', pages: 'Fact pages', script: 'Script', facts: 'Fact check', footage: 'Real footage', voice: 'Voice', face: 'Talking face', picture: 'Picture', check: 'File check', you: 'You', youtube: 'YouTube' };
function drawPath(steps) {
  const same = JSON.stringify(steps.map(({ percent, ...s }) => s)); const list = $('path');
  if (list.dataset.now !== same) { list.dataset.now = same; list.replaceChildren(...steps.map((s) => { const li = el('li', { className: s.is ?? '' }, el('i'), el('em'), el('strong', { textContent: TITLES[s.at] }), el('span', { textContent: s.text, title: s.text })); if (/\bnow\b/.test(s.is ?? '')) li.setAttribute('aria-current', 'step'); return li; })); }
  steps.forEach((s, i) => { list.children[i].querySelector('em').style.width = s.percent === undefined ? '' : `calc((100% - 16px) * ${s.percent / 100})`; });
}
// Where a video that didn't finish got to. Older ones don't say.
function broken(v) { const all = ['voice', ...(STEPS[v.step] === 'face' ? ['face'] : []), 'picture', 'check']; const k = all.indexOf(STEPS[v.step]); return all.map((at, i) => ({ at, is: k < 0 || i > k ? '' : i < k ? 'done' : 'stuck', text: k < 0 ? 'Not known' : i < k ? 'Done' : i === k ? 'Stopped here' : 'Not reached' })); }
function showPath() {
  const v = page === 'video' ? state?.videos.find((x) => x.id === open) : null; $('path').hidden = !state || (page === 'make' ? !making() : !v) || (v?.status === 'making' && !(making() && v.id === state.job.video)); if ($('path').hidden) return; const channel = state.youtube ? 'Connected' : 'Not connected yet';
  if (making() && (page === 'make' || v?.id === state.job.video)) {
    const { job } = state; const did = { ...job.did, trend: job.did.energy, pages: job.did.sources }; const order = [...(job.trend !== undefined ? ['trend', 'pages'] : []), 'script', 'facts', ...(job.clips ? ['footage'] : []), 'voice', ...(job.face ? ['face'] : []), 'picture', 'check']; const at = order.indexOf(STEPS[job.step] ?? (job.kind !== 'Making a video' ? 'voice' : job.trend !== undefined ? 'trend' : 'script'));
    drawPath([...order.map((s, i) => ({ at: s, is: i < at ? 'done' : i === at ? 'now' : '', text: i === at ? (measured(job) ? `${job.percent}%` : 'Working') : did[s] ?? (i < at ? 'Done' : 'Next'), percent: i === at && measured(job) ? job.percent : undefined })), { at: 'you', is: 'gate', text: 'Watch and approve' }, { at: 'youtube', text: channel }]); return;
  }
  if (v) {
    const bad = v.status === 'failed'; const past = ['approved', 'uploading', 'uploaded'].includes(v.status); const wait = v.status === 'waiting' && !['opening', 'asks'].includes(v.choose);
    if (v.status === 'waiting' && v.choose === 'asks') { drawPath([{ at: 'script', is: 'done', text: 'Your words' }, { at: 'facts', is: 'gate now', text: 'Look over your list' }, ...['voice', 'picture', 'check'].map((at) => ({ at, text: 'Next' })), { at: 'you', is: 'gate', text: 'Watch and approve' }, { at: 'youtube', text: channel }]); return; }
    if (v.choose === 'opening') { drawPath([{ at: 'script', is: 'gate now', text: 'Pick your opening' }, { at: 'facts', is: 'done', text: v.factsLine ?? 'Checked' }, ...['voice', 'picture', 'check'].map((at) => ({ at, text: 'Next' })), { at: 'you', is: 'gate', text: 'Watch and approve' }, { at: 'youtube', text: channel }]); return; }
    drawPath([{ at: 'script', is: 'done', text: v.written_by === 'you' ? 'Written by you' : `By ${v.written_by}` }, { at: 'facts', is: 'done', text: v.factsLine ?? 'Checked' }, ...(bad ? broken(v) : [{ at: 'voice', is: 'done', text: wait ? 'Ready' : voiceName(v.voice) }, ...(v.face || wait ? [{ at: 'face', is: wait ? 'gate now' : 'done', text: wait ? 'Price needs your OK' : 'Added' }] : []), { at: 'picture', is: wait ? '' : 'done', text: wait ? 'Next' : v.format === 'short' ? '1080 x 1920' : '1920 x 1080' }, { at: 'check', is: wait ? '' : 'done', text: wait ? 'Next' : 'Passed' }]), { at: 'you', is: past ? 'done' : v.status === 'draft' ? 'gate now' : 'gate', text: past ? 'Approved' : v.status === 'draft' ? 'Your turn to watch it' : 'Watch and approve' }, sending(v.id) ? { at: 'youtube', is: 'now', text: `${state.job.percent}%`, percent: state.job.percent } : { at: 'youtube', is: v.status === 'uploaded' ? 'done' : '', text: v.status === 'uploaded' ? 'Uploaded' : v.status === 'uploading' ? 'Not finished' : channel }]); return;
  }
}

/* the voice as a waveform. "upTo" is how far it is spoken, drawn or played, 0 to 1. */
function drawWave(canvas, peaks, upTo, width = 1) {
  const box = canvas.getBoundingClientRect(); const w = Math.round(box.width); const h = Math.round(box.height); if (!w || !peaks.length) return; const scale = window.devicePixelRatio || 1; canvas.width = w * scale; canvas.height = h * scale; const g = canvas.getContext('2d'); g.scale(scale, scale);
  const css = getComputedStyle(document.documentElement); const [lit, dim] = ['--signal', '--edge-up'].map((v) => css.getPropertyValue(v).trim()); const bars = Math.max(1, Math.floor(w * width / 4)); const each = peaks.length / bars; let top = 1; for (const p of peaks) top = Math.max(top, p);
  for (let i = 0; i < bars; i += 1) { let p = 0; for (let k = Math.floor(i * each); k < Math.max(Math.floor(i * each) + 1, (i + 1) * each) && k < peaks.length; k += 1) p = Math.max(p, peaks[k]); const tall = Math.max(2, p / top * (h - 8)); g.fillStyle = i / bars <= upTo ? lit : dim; g.fillRect(i * 4, (h - tall) / 2, 2.5, tall); }
}

/* pages */
function route() {
  let hash = ''; try { hash = decodeURIComponent(location.hash.slice(1)); } catch { /* not one of ours */ } const [name, id] = hash.split('/'); page = name === 'video' && id ? 'video' : ['videos', 'setup', 'week', 'channel', 'howto'].includes(name) ? name : 'make'; const tab = name === 'trends' ? 'trends' : name === 'make' && KINDS_OF[id] ? id : null; if (tab && picked('from') !== tab) pickTab(tab); if (page !== 'setup') taping?.recorder.stop(); for (const p of ['make', 'videos', 'video', 'setup', 'week', 'channel', 'howto']) $(`page-${p}`).hidden = p !== page;
  for (const a of document.querySelectorAll('nav a')) { if (a.hash === `#${['video', 'channel'].includes(page) ? 'videos' : page}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (page === 'video') { if (open !== id) { $('detail').replaceChildren(); open = id; } show(id); } else { open = null; $('detail').replaceChildren(); } // stops a video that is playing
  if (page === 'setup') { if ($(`st-${id}`)) $(`st-${id}`).dataset.user = 'open'; stations(); setup(); health(); $(`st-${id}`)?.scrollIntoView(); } if (onTrends()) window.openTrends?.(); if (page === 'week') window.weekPage?.open(); if (page === 'channel') window.openChannel?.(); if (page === 'howto') window.howTo?.open(id); if (page === 'make' && making()) work(); showPath(); preview();
}
// The tabs of Make: one for each kind of video, and what each one has. The rest stays out of sight.
const DRAWN = ['watch', 'opt-look', 'opt-music', 'opt-more', 'watch-line']; // what every video that is drawn here has
const KINDS_OF = {
  react: ['by-react', 'react-side'],
  trends: ['by-trends', 'row-length', 'opt-voice', 'row-clips', 'face-box', 'go-trends', ...DRAWN],
  topic: ['by-topic', 'facts-topic', 'own-fold', 'row-length', 'opt-voice', 'row-clips', 'face-box', ...DRAWN],
  script: ['by-script', 'own-fold', 'clips-fold', 'opt-voice', 'row-clips', 'face-box', 'facts-more', 'footage-ai', ...DRAWN],
  talk: ['by-talk-part', 'row-clips', 'facts-more', ...DRAWN],
  over: ['own-first', 'by-script', 'opt-voice', 'facts-more', ...DRAWN],
};
const KEPT = ['opt-voice', 'row-clips', 'face-box', 'facts-more', ...DRAWN]; // a video made again with the words it has
const onTrends = () => page === 'make' && picked('from') === 'trends' && !making() && !window.changeIt?.open();
function pickTab(name) { const input = document.querySelector(`input[name=from][value=${name}]`); if (!input || input.checked) return; pickTab.busy = true; input.checked = true; try { input.dispatchEvent(new Event('change', { bubbles: true })); } finally { pickTab.busy = false; } }
function arrangeTab() {
  const from = picked('from'); const keep = window.changeIt?.keeps(); const on = new Set(keep ? KEPT : KINDS_OF[from]); if (keep && from === 'talk') { on.delete('opt-voice'); on.delete('face-box'); on.delete('facts-more'); if (window.changeIt.film()) on.delete('row-clips'); } if (from === 'talk' && window.heyAi?.film()) on.delete('row-clips'); // clips only go behind a voice
  for (const id of new Set(Object.values(KINDS_OF).flat())) if (id !== 'go-trends') $(id).hidden = !on.has(id); $('go').parentElement.classList.toggle('for-trends', on.has('go-trends'));
  put('look-title', from === 'react' ? 'Place and sound' : 'Look and sound'); for (const h of document.querySelectorAll('.controls > .part > h2')) h.hidden = Boolean(window.changeIt?.open()); if (from === 'over') $('by-script').querySelector('h2').hidden = true; const home = $(from === 'over' ? 'own-first' : 'own-last'); if (!home.contains($('own'))) home.append($('own'));
}
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

/* make */
const script = () => state?.about.find((s) => s.file === picked('script'));
const touched = new Set(); // so a better voice that arrives later isn't passed over
function radios(box, name, items, chosen, make) {
  const same = JSON.stringify(items); if (box.dataset.now === same) return; const had = name === 'voice' && !touched.has(name) ? undefined : picked(name); box.dataset.now = same; const usable = items.filter((i) => !i.off); const now = usable.some((i) => i.value === had) ? had : usable.some((i) => i.value === chosen) ? chosen : usable[0]?.value;
  box.replaceChildren(...items.map((i) => make(i, el('input', { type: 'radio', name, value: i.value, checked: i.value === now, disabled: Boolean(i.off) }))));
}
const chip = (i, input) => el('label', { title: i.tip ?? '' }, input, el('span', { textContent: i.text }));
function composer() {
  window.channelsPart?.make.draw();
  const s = state.settings;
  radios($('scripts'), 'script', state.about.map((a) => ({ value: a.file, title: a.title, time: a.seconds, scenes: a.scenes, problem: a.problem, version: a.version, plain: a.plain })), state.about.find((a) => !a.problem)?.file ?? null, (i, input) => el('li', {}, el('label', {}, input, el('span', {}, el('strong', { textContent: i.title }), el('small', { textContent: i.problem ? `${i.title === i.value ? '' : `${i.value}: `}${i.problem}` : `${i.value}, ${i.scenes} ${i.plain ? 'part' : 'scene'}${i.scenes === 1 ? '' : 's'}`, className: i.problem ? 'bad' : '' }), i.time !== null && el('time', { textContent: clock(i.time) })))));
  $('scripts-hint').textContent = state.about.length ? 'These are the .txt and .md files in your my-scripts folder. A new one shows up by itself.' : 'There are no scripts yet. Paste one, or put a .txt file in the my-scripts folder.';
  if (window.lookPicker) { radios($('looks'), 'theme', [window.lookPicker.auto, ...state.looks].map((l) => ({ value: l.id, look: l })), s.theme, (i, input) => { input.setAttribute('aria-label', i.look.name); return el('label', { title: i.look.blurb ?? i.look.name }, input, el('span', { className: 'look-mini' }, i.value === window.lookPicker.auto.id ? el('i', { textContent: 'The bot picks' }) : el('img', { loading: 'lazy', alt: '', src: `/looks/${i.value}-wide.jpg` }), el('b', { textContent: i.look.name }))); }); window.lookPicker.show(); }
  radios($('voices'), 'voice', state.voices.map((v) => ({ value: v, text: voiceName(v), tip: voiceTip(v) })), s.voice, (i, input) => { const play = el('button', { type: 'button', textContent: '\u25B6', onclick: () => listen(i.value, play) }); play.setAttribute('aria-label', `Hear ${i.text}`); return el('span', { className: 'voice' }, chip(i, input), play); });
  if (!state.voices.length) $('voices').replaceChildren(el('a', { href: '#setup/free', textContent: 'No voice is on this PC yet. Get the free ones in Setup.' }));
  radios($('faces'), 'face', state.faces.map((f) => ({ value: f.kind, text: FACE_NAMES[f.kind] + (f.problem ? ', not set up' : ''), off: Boolean(f.problem) })), s.face, chip);
  const shape = picked('format'); if (composer.shape !== shape) { composer.shape = shape; for (const i of $('length').querySelectorAll('input')) i.checked = false; $('length').dataset.now = ''; } radios($('length'), 'length', state.lengths[shape].map((l) => ({ value: l.id, text: l.name })), composer.length?.[shape] ?? { short: '60s', wide: '3min' }[shape], chip); put('looks-many', `${state.looks.length} looks`);
  const saved = JSON.stringify(state.topics); if ($('topics').dataset.now !== saved) { $('topics').dataset.now = saved; $('topics').replaceChildren(...state.topics.map((t) => el('li', {}, el('button', { type: 'button', title: 'Use this one', textContent: t.status === 'used' ? `${t.topic} (made)` : t.topic, onclick: () => { $('topic').value = t.topic; $('angle').value = t.angle ?? ''; sums(); } })))); }
  if (!composer.done) { composer.done = true; document.querySelector(`input[name=format][value=${s.format}]`).checked = true; composer(); }
}
let player = null;
async function listen(voice, button) {
  const label = button.dataset.label ??= button.textContent; const turn = (listen.turn ?? 0) + 1; listen.turn = turn; const again = button.classList.contains('on'); player?.pause(); for (const b of document.querySelectorAll('.voice button.on, #voice-play.on')) { b.classList.remove('on'); b.textContent = b.dataset.label; } if (again) return; $('make-error').textContent = ''; button.classList.add('on'); button.textContent = '...';
  const rest = () => { button.classList.remove('on'); button.textContent = label; };
  try { const blob = await (await ask('/sample', { voice })).blob(); if (turn !== listen.turn) return; player = new Audio(URL.createObjectURL(blob)); player.onended = rest; button.textContent = '\u25A0'; await player.play(); } catch (error) { if (turn !== listen.turn) return; rest(); put(page === 'setup' ? 'voice-error' : 'make-error', error.message); }
}
// The line beside each button: what it is set to right now.
const TAKES = { short: { '30s': 'About 30 seconds', '60s': 'Just under a minute', '90s': 'About 90 seconds', '3min': 'Just under 3 minutes, the most a Short can be' }, wide: { '3min': 'About 3 minutes', '6min': 'About 6 minutes', '8min': 'A little over 8 minutes. From there YouTube can put ads in the middle' } };
function sums() {
  if (!state) return; const s = window.soundPicker?.words(); const files = window.ownFiles?.count?.() ?? 0; const face = picked('face') ?? 'off'; const voice = picked('voice'); const has = (id) => !$(id).hidden; const up = (t) => t[0].toUpperCase() + t.slice(1);
  $('now-voice').classList.toggle('todo', !voice); put('now-voice', voiceName(voice)); put('now-look', window.lookPicker?.name(picked('theme')) ?? ''); put('now-music', s ? up(s.music) : ''); put('now-own', files ? `${files} in this one` : '');
  put('now-more', up([s?.captions && 'captions', 'sound effects', has('face-box') && (face === 'off' ? 'talking face' : 'talking face on'), has('facts-more') && 'fact check'].filter(Boolean).join(', ')));
}
// What this video can't do without. It stands where the button is, so nobody starts something that can't work.
const own_ = (from) => from === 'talk' || from === 'react'; // you speak yourself
function needs() {
  if (!state || !mine) return null; const from = picked('from'); if (from === 'trends' && !window.changeIt?.open()) return null; if (window.changeIt?.keeps()) return !state.voices.length && !own_(from) ? { text: 'A video needs a voice. The free ones run on this PC, and you get them once.', to: 'free', button: 'Get the free voices' } : null;
  if (!own_(from) && !state.voices.length) return { text: 'A video needs a voice. The free ones run on this PC, and you get them once.', to: 'free', button: 'Get the free voices' };
  if (from === 'topic' && !mine.writer) return { text: 'To write from a topic, the bot needs an AI writer. Google\'s key for it is free.', to: 'writer', button: 'Add the free key' }; return null;
}
window.needsWriter = () => Boolean(mine && !mine.writer);
function showNeeds() { const n = needs(); $('needs').hidden = !n; $('go').hidden = Boolean(n); if (n) { put('needs-text', n.text); put('needs-fix', n.button); $('needs-fix').href = `#setup/${n.to}`; } }
// Real frames, drawn by the same code as the video. Only the timing is a guess.
function preview() {
  sums(); showNeeds(); put('go-wait', making() || (needs() && !onTrends()) ? '' : holding());
  window.reaction?.shown(); if (page !== 'make' || !state || making()) return; if (window.reaction?.on()) { $('shape-hint').className = 'hint'; put('shape-hint', window.reaction.note()); $('runtime').textContent = ''; $('go').disabled = Boolean(state.job) || !window.reaction.ready(); return; }
  const old = window.changeIt?.now(); const talk = !old && window.heyAi?.talk(); const topic = ['topic', 'trends'].includes(picked('from')) || talk || Boolean(old); const own = talk || old ? null : window.ownFiles?.look() ?? null; const s = topic || own?.words ? null : script(); const tall = picked('format') === 'short';
  for (const label of document.querySelectorAll('.voice')) label.classList.toggle('picked', label.querySelector('input').checked);
  const many = own?.count ?? s?.scenes ?? old?.scenes ?? 1; const runs = own?.seconds === undefined ? s?.seconds ?? old?.seconds : own.seconds; scene = Math.min(scene, Math.max(0, many - 1)); $('scene').textContent = own?.label?.(scene) ?? (old?.scenes || (s && !topic) ? `Scene ${scene + 1} of ${many}` : 'Sample frame'); $('back').disabled = scene === 0; $('next').disabled = scene >= many - 1; if (talk) { $('runtime').textContent = window.heyAi.seconds() ? clock(window.heyAi.seconds()) : ''; $('shape-hint').className = 'hint'; } else $('runtime').textContent = runs ? `about ${clock(runs)}` : '';
  const long = tall && runs > 175; $('shape-hint').className = long ? 'hint bad' : 'hint'; $('shape-hint').textContent = long ? `This runs about ${clock(runs)}. A Short can be 3 minutes at most, so it may be too long. Wide has no limit.` : own?.note ?? (old ? window.changeIt.ready() ? 'It becomes a new video. The one you have stays until you delete it.' : 'The words are empty. Type or paste them first.' : picked('from') === 'trends' ? 'You get a draft to watch. Nothing goes on YouTube until you approve it.' : topic ? `${TAKES[picked('format')]?.[picked('length')] ?? ''}. If there isn't enough to say, it's shorter and not padded.` : '');
  if (talk) { $('shape-hint').textContent = window.heyAi.note(); $('go').disabled = Boolean(state.job) || !window.heyAi.ready(); }
  $('face-hint').textContent = { heygen: 'You see the price before anything is spent.', local: 'This can take a long time. Your PC does the work.' }[picked('face')] ?? ''; if (!talk) $('go').disabled = old ? Boolean(state.job) || !window.changeIt.ready() : Boolean(state.job) || Boolean(s?.problem) || Boolean(own?.stop || own?.problem) || (!topic && !s && !own?.words);
  if (own?.wait || !picked('theme')) return; // the frame with your files in it is on its way
  const problem = s?.problem ?? own?.problem; const clip = window.footage?.frame(scene); const src = problem ? '' : `${clip ? `${clip}?` : own?.src ? `${own.src}${scene}?` : `/preview/${window.lookPicker.real(picked('theme'))}/${tall ? 'short' : 'wide'}/${scene}/${old?.scenes ? encodeURIComponent(`video~${old.id}`) : s ? encodeURIComponent(s.file) : 'sample'}?v=${s ? Math.round(s.version) : 0}&`}k=${window.lookPicker.mark(window.lookPicker.real(picked('theme')))}${window.soundPicker?.captions() ? `&captions=${window.soundPicker.captions()}` : ''}${window.channelsPart?.make.now() ? `&ch=${encodeURIComponent(window.channelsPart.make.now())}` : ''}`;
  if ($('frame').dataset.src !== src) { $('frame').dataset.src = src; $('frame-note').textContent = problem ?? ''; $('frame-note').className = problem ? 'bad' : ''; $('frame').hidden = !src; if (src) $('frame').src = src; }
}
$('frame').onerror = async () => { const { src } = $('frame').dataset; if (!src) return; let why = 'The preview couldn\'t be drawn.'; try { const r = await fetch(src); if (r.ok) return; why = (await r.json()).error; } catch { /* the bar at the top says so */ } if ($('frame').dataset.src === src) { $('frame').hidden = true; $('frame-note').textContent = why; $('frame-note').className = 'bad'; } };
function changed(event) {
  const what = event?.target?.name; if (what) touched.add(what); if (what === 'script') scene = 0;
  if (what === 'from') { scene = 0; if (window.changeIt?.open() && !pickTab.busy) window.changeIt.stop(); if (page === 'make') { const from = picked('from'); const to = from === 'trends' ? '#trends' : `#make/${from}`; if (location.hash !== to) history.replaceState(null, '', to); } try { localStorage.setItem('make-tab', picked('from')); } catch { /* only a convenience */ } }
  if (what === 'length') { composer.length = { ...composer.length, [picked('format')]: picked('length') }; try { localStorage.setItem('make-length', JSON.stringify(composer.length)); } catch { /* only a convenience */ } }
  arrangeTab(); $('go').textContent = window.changeIt?.now() ? window.changeIt.button() : window.heyAi?.talk() ? 'Go through my recording' : 'Make this video'; window.heyAi?.shown(); if (state) { composer(); preview(); showPath(); if (what === 'from' && onTrends()) window.openTrends?.(); else if (onTrends()) window.openTrends?.draw(); }
}
try { composer.length = JSON.parse(localStorage.getItem('make-length')) ?? {}; const tab = localStorage.getItem('make-tab'); if (KINDS_OF[tab]) document.querySelector(`input[name=from][value=${tab}]`).checked = true; } catch { /* starts with My script */ }
const step = (by) => { scene += by; preview(); }; $('back').onclick = () => step(-1); $('next').onclick = () => step(1); $('make').onchange = changed; $('sources').oninput = $('angle').oninput = sums;
// One of them open at a time. It gets the room of the others, and the button stays where it is.
for (const d of document.querySelectorAll('.opt')) d.addEventListener('toggle', () => { $('opts').classList.toggle('one', Boolean(document.querySelector('.opt[open]'))); $('opts').scrollTop = 0; if (!d.open) return; for (const o of document.querySelectorAll('.opt[open]')) if (o !== d) o.open = false; if (d.id === 'opt-look') window.lookPicker?.show(); });
const choices = () => ({ format: picked('format'), theme: picked('theme'), voice: picked('voice'), face: picked('face'), ...window.footage?.choice(), sound: window.soundPicker?.body(), channel: window.channelsPart?.make.now() });
$('go').onclick = async () => {
  $('make-error').textContent = ''; $('go').disabled = true;
  if (window.changeIt?.now()) { try { await window.changeIt.send(); await refresh(); } catch (error) { $('make-error').textContent = error.message; $('go').disabled = false; } return; }
  if (window.reaction?.on()) { try { await window.reaction.send(); window.changeIt?.stop(); await refresh(); } catch (error) { $('make-error').textContent = error.message; $('go').disabled = false; } return; }
  if (picked('from') === 'topic' && !$('topic').value.trim()) { $('make-error').textContent = 'Type what the video is about first.'; $('go').disabled = false; $('topic').focus(); return; }
  if (window.heyAi?.talk()) { try { await window.heyAi.send(); await refresh(); } catch (error) { $('make-error').textContent = error.message; $('go').disabled = false; } return; }
  try { await api('/make', { ...choices(), ...(picked('from') !== 'topic' ? { script: picked('script') } : { topic: $('topic').value, angle: $('angle').value, sources: $('sources').value.split('\n').map((s) => s.trim()).filter(Boolean), length: picked('length') }), ...window.ownFiles?.body(), ...window.openingPicker?.body() }); window.changeIt?.stop(); await refresh(); } catch (error) { $('make-error').textContent = error.message; $('go').disabled = false; }
};
$('queue').onclick = async () => { $('make-error').textContent = ''; try { const r = await api('/topics', { topic: $('topic').value, angle: $('angle').value }); if (!r.added) $('make-error').textContent = 'That topic is already on the list.'; await refresh(); } catch (error) { $('make-error').textContent = error.message; } };
$('defaults').onclick = async () => { try { await api('/defaults', choices()); await window.soundPicker?.save(); $('defaults').textContent = 'Saved'; setTimeout(() => { $('defaults').textContent = 'Start with these choices every time'; }, 2500); } catch (error) { $('make-error').textContent = error.message; } };

/* the bot at work: everything here comes from the run itself */
async function work() {
  const { job } = state; try { live = await api('/job'); } catch { return; } if (!making()) return;
  const doing = { Starting: 'Starting up', 'Speaking the script': `Speaking the script${job.lines ? `, line ${Math.min(job.lines, (job.line ?? 0) + 1)} of ${job.lines}` : ''}` }[job.step] ?? job.step;
  $('stop-delete').hidden = job.kind === 'Making the talking face'; document.querySelector('.percent').hidden = !measured(job); $('percent').textContent = job.percent; $('making-title').textContent = job.title; $('making-step').textContent = doing; put('making-did', [job.did.energy && `Energy to match: ${job.did.energy}.`, job.did.sources && `Facts from ${job.did.sources}.`].filter(Boolean).join(' ')); $('making-did').hidden = !$('making-did').textContent; $('elapsed').textContent = `Running for ${clock((Date.now() - job.startedAt) / 1000)}`;
  const drawing = job.step === 'Drawing the video'; const img = $('live');
  if (drawing && job.video) { const next = new Image(); next.onload = () => { img.src = next.src; img.hidden = false; $('live-note').textContent = ''; }; next.src = `/files/${encodeURIComponent(job.video)}/making.jpg?t=${Date.now()}`; } else { img.hidden = true; const said = job.step === 'Speaking the script' && job.said; $('live-note').className = said ? 'said' : ''; $('live-note').textContent = said || (['Reading your recording', 'Listening to you'].includes(job.step) ? 'It is listening to your recording, on this PC.' : job.step === 'Getting what you asked for' ? 'It is getting what you asked for. You look it over next.' : job.step === 'Checking the finished file' ? 'Every frame is drawn. Checking the file now.' : 'The picture shows here as soon as it starts drawing.'); }
  const box = $('log'); const last = live.log.at(-1); const stamp = `${live.startedAt}-${last?.at}-${live.log.length}`;
  if (box.dataset.now !== stamp) { const low = box.scrollHeight - box.scrollTop - box.clientHeight < 40; box.dataset.now = stamp; box.replaceChildren(...live.log.map((l) => el('p', {}, el('time', { textContent: clock((l.at - live.startedAt) / 1000) }), el('span', { textContent: l.text })))); if (low) box.scrollTop = box.scrollHeight; }
  const speaking = job.step === 'Speaking the script'; const part = job.percent / 100; document.querySelector('.making .scope').hidden = !live.wave.length; $('scope-note').textContent = speaking ? 'The voice, as it is spoken' : drawing ? 'The voice, and how far the picture has come' : 'The voice'; drawWave($('wave'), live.wave, speaking || !drawing ? 1 : part, speaking ? Math.max(0.02, part) : 1); $('playhead').hidden = !drawing; $('playhead').style.left = `${part * 100}%`;
}
const halt = async () => { await api('/job/stop', {}); for (let i = 0; i < 60; i += 1) { await refresh(); if (!state.job) return; await new Promise((r) => { setTimeout(r, 150); }); } };
const stopping = (question, then = async () => {}) => async () => { await refresh(); if (!state?.job) return; const { startedAt, video } = state.job; if (!confirm(question(video))) return; for (const b of document.querySelectorAll('.stops button')) b.disabled = true; try { await halt(); await then(video ?? (state.lastJob?.startedAt === startedAt ? state.lastJob.video : undefined)); } catch (error) { $('elapsed').textContent = error.message; } for (const b of document.querySelectorAll('.stops button')) b.disabled = false; };
$('stop').onclick = stopping(() => 'Stop this video? Lines that are already spoken are kept.');
$('stop-change').onclick = stopping(() => 'Stop this video, so you can change it and make it again?', async (id) => { if (id) await window.changeIt.start(id); else go(state.lastJob?.trend !== undefined ? '#trends' : '#make'); });
$('stop-delete').onclick = stopping((id) => (id ? 'Stop this video and delete it from this PC? You can\'t get it back.' : 'Stop this video? Nothing of it is on this PC yet, so there is nothing left to delete after that.'), async (id) => { if (id) { await api(`/videos/${encodeURIComponent(id)}/delete`, {}); await refresh(); } });

/* finished videos */
function cards() {
  $('stats').hidden = $('to-channel').hidden = !state.videos.some((v) => v.status === 'uploaded');
  const same = JSON.stringify(state.videos.map((v) => [v.id, v.status, v.needsReview, v.seconds, sending(v.id), busyWith(v)])); if ($('videos').dataset.now === same) return; $('videos').dataset.now = same;
  if (!state.videos.length) { $('videos').replaceChildren(el('li', { className: 'empty' }, el('div', {}, el('h2', { textContent: 'Your finished videos land here' }), el('ol', {}, ...[['Pick a script or type a topic', 'You see real frames of it before anything is made.'], ['Watch the bot work', 'It checks the facts, speaks the script, draws every frame and tests the file.'], ['Watch it and approve it', 'Nothing goes to YouTube before you say so.']].map(([a, b]) => el('li', {}, el('strong', { textContent: a }), b))), el('a', { className: 'cta', href: '#make', textContent: 'Make the first one' })), el('img', { src: `/preview/${state.settings.theme}/wide/0/sample`, alt: 'A sample frame' }))); return; }
  $('videos').replaceChildren(...state.videos.map((v) => {
    const [text, look] = sending(v.id) ? ['Uploading now', ''] : STATES[v.status === 'waiting' ? v.choose ?? v.status : v.status]; const ready = !['making', 'failed', 'waiting'].includes(v.status); const href = `#video/${encodeURIComponent(v.id)}`; const mine_ = busyWith(v) && making(); const note = alarm();
    return el('li', { className: 'video-row' }, el('a', { className: 'thumb', href: mine_ ? '#make' : href, tabIndex: -1 }, ready ? el('img', { loading: 'lazy', alt: '', src: `/files/${encodeURIComponent(v.id)}/thumbnail.jpg` }) : text, ready && v.seconds && el('time', { textContent: clock(v.seconds) })),
      el('div', { className: 'video-says' }, el('a', { className: 'video-title', href: mine_ ? '#make' : href, textContent: v.title }), el('p', { className: `state ${look}`, textContent: `${text}${v.status === 'draft' && v.needsReview ? ', with facts to check' : ''}` }), el('p', { className: 'hint', textContent: rowNote(v) }), note),
      el('div', { className: 'video-acts' }, el('a', { className: 'button plain', href: mine_ ? '#make' : href, textContent: mine_ ? 'Watch it work' : v.status === 'draft' ? 'Watch it' : 'Open it' }), ...acts(v, note)));
  }));
}
const rowNote = (v) => (sending(v.id) ? 'It\'s on its way. Wait until that is done.' : { making: 'It stops first. Change it brings your choices back to Make.', waiting: { asks: 'What you recorded and your list are kept until you delete it.', opening: 'The script is written. Pick the first line and it goes on.' }[v.choose] ?? 'Nothing is spent yet.', draft: 'Change the look, voice, length or words, and make it again.', failed: v.error ?? '', approved: 'You approved it. Upload it from its page.', uploading: 'The upload didn\'t finish. Open it to carry on.', uploaded: 'Change it makes a new video. The one on YouTube stays as it is.' }[v.status] ?? '');
// Change it and Delete, for every stage. One that is being made is stopped first, after the question.
function acts(v, note) {
  if (sending(v.id) || (busyWith(v) && !making())) return []; const quiet = (textContent, onclick, more = '') => el('button', { type: 'button', className: `quiet${more}`, textContent, onclick });
  if (busyWith(v) && making()) return [quiet('Stop and change it', $('stop-change').onclick), state.job.kind === 'Making a video' && quiet('Stop and delete it', $('stop-delete').onclick, ' delete')]; return [window.quitPart?.button(v, note), window.changeIt?.on(v, note, 'quiet'), quiet('Delete', () => { note.textContent = ''; remove(v, note); }, ' delete')];
}
$('stats').onclick = async () => { $('stats-note').textContent = 'Asking YouTube'; try { const r = await api('/stats', {}); $('stats-note').textContent = !r.available ? `Not available: ${r.reason}` : r.videos.length ? `Read ${r.videos.length}. Open a video to see them.` : 'Nothing is uploaded yet, so there are no numbers.'; } catch (error) { $('stats-note').textContent = error.message; } };

/* one video */
const alarm = () => { const p = el('p', { className: 'error' }); p.setAttribute('role', 'alert'); return p; };
function yesNo(name, question, preset, hint) {
  const pick = (value, text) => el('label', {}, el('input', { type: 'radio', name, value, checked: preset === (value === 'yes'), required: true }), el('span', { textContent: text })); const f = el('fieldset', { className: 'ask' }, el('p', { textContent: question }), el('div', { className: 'yn' }, pick('yes', 'Yes'), pick('no', 'No')), hint && el('p', { className: 'hint', textContent: hint })); f.setAttribute('aria-label', question); return f;
}
// A paid step always shows its price first, and the button says what pressing it spends.
function spendForm(v) {
  const q = v.details.quote; const dollars = (q?.dollars ?? v.details.allowed).toFixed(2); const note = alarm(); const b = el('button', { type: 'button', className: 'go', textContent: v.status === 'waiting' ? `Spend about $${dollars} at HeyGen` : `Carry on, up to $${dollars}` });
  b.onclick = async () => { b.disabled = true; note.textContent = ''; try { await api(`/videos/${v.id}/spend`, { dollars: Number(dollars) }); await refresh(); go('#make'); } catch (error) { note.textContent = error.message; b.disabled = false; } };
  return el('div', { className: 'panel' }, el('h2', { textContent: 'Talking face' }), el('p', { textContent: v.status === 'waiting' ? `The voice is ready. HeyGen would charge about $${dollars} for ${q.seconds} seconds of talking face. Nothing is spent yet. Your photo and this narration would be sent to HeyGen.` : 'It picks up where it stopped. A face that was already ordered isn\'t charged twice.' }), b, note);
}
function approveForm(v) {
  const s = state.settings; const note = alarm(); const see = el('div', { className: 'seen' }, ...[['private', 'Only you'], ['unlisted', 'With the link'], ['public', 'Everyone']].map(([value, text], i) => el('label', {}, el('input', { type: 'radio', name: 'privacy', value, checked: i === 0 }), el('span', { textContent: text })))); see.setAttribute('role', 'radiogroup'); see.setAttribute('aria-label', 'Who can see it');
  const at = el('input', { type: 'datetime-local', value: window.weekPage?.slot(v.id) ?? '' }); const later = el('label', { hidden: true, className: 'field' }, 'Go public at (blank for right away)', at); see.onchange = () => { later.hidden = new FormData(form).get('privacy') !== 'public'; };
  const facts = v.facts?.needsReview ? el('label', { className: 'check' }, el('input', { type: 'checkbox', name: 'facts', required: true }), 'I checked the open facts above myself') : null;
  const approve = el('button', { className: 'go', textContent: 'Approve' }); const channel = window.channelsPart?.pick(() => form, approve, v); const u = window.channelsPart?.usual(channel?.querySelector(':checked')?.value) ?? s; const only = !channel && state.youtube && state.channels?.[0]?.name;
  const form = el('form', {}, stage('4', 'Approve it for YouTube'), channel, el('div', {}, el('p', { className: 'label', textContent: 'Who can see it' }), see), window.weekPage?.planned(v.id), later, yesNo('kids', 'Is it made for kids?', u.madeForKids), yesNo('paid', 'Is there a paid promotion in it?', u.paidPromotion), yesNo('ai', 'Does it show realistic AI-made scenes, people or events?', v.details.face ? true : null, v.details.face ? 'The talking face is AI-made, and YouTube wants the label on realistic AI people, so Yes is picked for you.' : 'Drawn graphics, AI help with a script and a copy of your own voice don\'t need the label. A realistic AI picture you added does.'), (v.facts?.basis || v.facts?.off) && el('p', { className: 'unchecked' }, el('strong', { textContent: v.facts.off ? 'The fact check was off. ' : 'No page to check it against. ' }), v.facts.basis ?? 'Listen for anything that sounds wrong before you approve it.'), facts, approve, el('p', { className: 'hint', textContent: `Approving doesn't upload it. That is the next button.${only ? ` It goes to ${only}.` : ''}` }), note);
  form.addEventListener('change', (e) => { if (['kids', 'paid'].includes(e.target.name)) window.channelsPart?.pick.said?.add(e.target.name); });
  form.onsubmit = async (e) => { e.preventDefault(); const d = new FormData(form); note.textContent = ''; const all = d.get('privacy') === 'public'; try { await window.thumbnails?.settle(v.id); await api(`/videos/${v.id}/approve`, { channel: d.get('channel') ?? undefined, privacy: d.get('privacy'), publishAt: all && at.value ? new Date(at.value).toISOString() : null, madeForKids: d.get('kids') === 'yes', paidPromotion: d.get('paid') === 'yes', realisticAi: d.get('ai') === 'yes', factsReviewed: d.get('facts') === 'on' }); await refresh(); } catch (error) { note.textContent = error.message; } };
  return el('div', { className: 'panel' }, form);
}
function uploadPanel(v) {
  const note = alarm(); const b = el('button', { className: 'go', type: 'button', disabled: Boolean(state.job), textContent: v.status === 'uploading' ? 'Carry on uploading' : 'Upload to YouTube' }); b.dataset.idle = ''; b.onclick = async () => { b.disabled = true; note.textContent = ''; try { await api(`/videos/${v.id}/upload`, {}); await refresh(); } catch (error) { note.textContent = error.message; b.disabled = false; } };
  const who = { private: 'only you can see it', unlisted: 'anyone with the link can see it', public: 'everyone can see it' }[v.approval?.privacy]; const link = !state.youtube && v.status === 'approved'; const stop = window.channelsPart?.stop(v); const to = window.channelsPart?.where(v);
  const back = el('button', { type: 'button', className: 'link', textContent: 'Take my approval back', disabled: Boolean(state.job) }); back.dataset.idle = ''; back.onclick = async () => { note.textContent = ''; try { await api(`/videos/${v.id}/unapprove`, {}); await refresh(); } catch (error) { note.textContent = error.message; } };
  return el('div', { className: 'panel' }, sending(v.id) ? el('h2', { textContent: 'Uploading now' }) : stage('5', v.status === 'uploading' ? 'The upload didn\'t finish' : 'Upload it'), el('p', { textContent: link ? 'You approved it. To let the bot upload it, connect YouTube once.' : v.approval?.publishAt ? `It goes up${to ? ` to ${to},` : ''} private${to ? ',' : ''} and turns public at ${new Date(v.approval.publishAt).toLocaleString()}.` : `It goes up${to ? ` to ${to}` : ''} so that ${who}.` }), window.channelsPart?.badge(v), stop,
    link ? el('p', {}, el('a', { className: 'cta', href: '#setup/youtube', textContent: 'Connect YouTube' })) : stop ? null : b, window.weekPage?.inLine(v), link && byHand(v), v.status === 'approved' && !sending(v.id) && el('p', {}, back, el('span', { className: 'hint', textContent: ' Then you can change the thumbnail or your answers.' })), note);
}
// For somebody who puts it on YouTube without the bot.
function byHand(v) {
  const copy = (what, text) => { const b = el('button', { type: 'button', className: 'quiet', textContent: `Copy the ${what}` }); b.onclick = async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Mark it below and press Ctrl+C'; } setTimeout(() => { b.textContent = `Copy the ${what}`; }, 2500); }; return b; };
  return el('details', { className: 'fold' }, el('summary', { textContent: 'Or upload it yourself' }), el('ol', { className: 'steps' }, el('li', {}, web('https://studio.youtube.com', 'Open YouTube Studio'), ', press Create, then Upload videos.'), el('li', { textContent: `Pick video.mp4 from ${v.folder}` }), v.youtube && el('li', {}, 'Paste the text: ', el('span', { className: 'row' }, copy('title', v.youtube.title), copy('description', v.youtube.description), copy('tags', v.youtube.tags.join(', ')))), el('li', { textContent: 'For the thumbnail pick thumbnail.jpg, and for subtitles captions.srt, from the same folder.' })));
}
function goOnButton(v) { const note = alarm(); const b = window.quitPart.button(v, note); b.className = 'go'; b.dataset.idle = ''; return el('div', {}, b, note); }
function againButton(v) { const note = alarm(); const b = el('button', { type: 'button', className: 'go', textContent: 'Make it again', disabled: Boolean(state.job) }); b.dataset.idle = ''; b.onclick = async () => { b.disabled = true; note.textContent = ''; try { await api(`/videos/${encodeURIComponent(v.id)}/again`, {}); await refresh(); go('#make'); } catch (error) { note.textContent = error.message; b.disabled = false; } }; return el('div', {}, el('p', { className: 'hint', textContent: 'It uses the same script, look and voice. Lines that were already spoken are kept.' }), b, note); }
// Asks first, and says what goes. Not while the bot is working on it.
const busyWith = (v) => v.status === 'making' || state.job?.video === v.id;
async function remove(v, note) {
  const up = v.status === 'uploaded'; if (!confirm(`Delete "${v.title}" from this PC?\n\nThis deletes its video file, script, thumbnail and everything else in its folder. You can't get it back.${up ? '\n\nThe video on YouTube stays. To take that down, use YouTube Studio.' : ''}${v.status === 'uploading' ? '\n\nIts upload didn\'t finish. Look in YouTube Studio for a half finished one.' : ''}`)) return;
  const player = $('detail').querySelector('video'); if (player && open === v.id) { player.removeAttribute('src'); player.load(); } /* Windows keeps a file that is playing */
  try { await api(`/videos/${encodeURIComponent(v.id)}/delete`, {}); await refresh(); if (page === 'video') go('#videos'); } catch (error) { note.textContent = error.message; note.scrollIntoView?.({ block: 'nearest' }); }
}
function numbersButton() { const note = el('p', { className: 'hint' }); note.setAttribute('role', 'status'); const b = el('button', { type: 'button', className: 'quiet', textContent: 'Get my numbers' }); b.onclick = async () => { b.disabled = true; note.textContent = 'Asking YouTube'; try { const r = await api('/stats', {}); if (r.available && r.videos.length) { show(open); return; } note.textContent = r.available ? 'YouTube has no numbers for it yet. Try again tomorrow.' : `Not available: ${r.reason}`; } catch (error) { note.textContent = error.message; } b.disabled = false; }; return el('div', {}, b, note); }
// The video is up. What is left is a small step, so this is good news with a button, not an error.
const web = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
function resendButton(v, step) {
  const them = step === 'captions'; const note = alarm(); const b = el('button', { className: 'go', type: 'button', disabled: Boolean(state.job) || !v.seen?.[step], textContent: `Send the ${step} again` }); b.dataset.idle = '';
  b.onclick = async () => { b.disabled = true; note.textContent = ''; try { // the picture may have changed in the chooser since, so ask which one is shown now
    await window.thumbnails?.settle(v.id); const { seen } = await api(`/videos/${encodeURIComponent(v.id)}`); await api(`/videos/${v.id}/resend`, { step, seen: seen[step] }); await refresh(); } catch (error) { note.textContent = error.message; b.disabled = false; } }; if (!v.seen?.[step]) { delete b.dataset.idle; note.textContent = `The ${step} file isn't in the video's folder anymore.`; }
  const file = `/files/${encodeURIComponent(v.id)}/${them ? 'captions.srt' : 'thumbnail.jpg'}?v=${v.seen?.[step]}`; return [them ? el('p', {}, web(file, 'Read the captions it sends')) : el('img', { src: file, alt: 'The thumbnail it sends', className: 'sends' }), b, el('p', { className: 'hint', textContent: `This sends ${them ? 'these captions' : 'this picture'} to the video that is already on YouTube. The video itself isn't sent again.` }), note];
}
function leftOver(v) {
  return v.missing.map((m) => el('div', { className: 'left-over' }, el('p', { textContent: m.text }), m.why === 'phone' && el('p', {}, web('https://www.youtube.com/verify', 'Verify your phone with YouTube'), ' or read ', web('https://support.google.com/youtube/answer/171664', 'YouTube\'s help page about it')), m.why === 'sign_in' && el('p', {}, el('a', { href: '#setup', textContent: 'Open Setup' })),
    m.again && el('p', { className: 'hint', textContent: `Tried again on ${new Date(m.at).toLocaleString()}. The answer above is from then.${m.why === 'phone' ? ' If you verified your phone just now, wait a little and try once more. YouTube\'s help page doesn\'t say how long it can take.' : ''}` }), ...(m.step === 'privacy' ? [el('p', {}, web('https://studio.youtube.com', 'Open YouTube Studio'))] : resendButton(v, m.step))));
}
function soundOf(v, video, box) {
  const canvas = el('canvas'); const head = el('i'); const wave = el('div', { className: 'wave seek' }, canvas, head); wave.setAttribute('aria-hidden', 'true');
  fetch(`/files/${encodeURIComponent(v.id)}/wave.json`).then((r) => (r.ok ? r.json() : null)).then((w) => { if (!w) return; box.append(el('figure', { className: 'scope' }, wave)); const draw = () => { const p = video.currentTime / w.seconds; head.style.left = `${p * 100}%`; drawWave(canvas, w.peaks, p); }; draw(); for (const e of ['timeupdate', 'seeked']) video.addEventListener(e, draw); wave.onclick = (e) => { const r = wave.getBoundingClientRect(); video.currentTime = (e.clientX - r.left) / r.width * w.seconds; }; }).catch(() => {});
}
const stage = (n, text) => el('h2', { className: 'stage-title' }, el('span', { className: 'num', textContent: n }), text);
const fold = (text, open, todo, ...inside) => el('details', { className: `fold${todo ? ' todo' : ''}`, open }, el('summary', { textContent: text }), ...inside);
async function show(id) {
  let v; try { v = await api(`/videos/${encodeURIComponent(id)}`); await loaded; if (!state) return; } catch (error) { $('detail').replaceChildren(el('a', { className: 'back', href: '#videos', textContent: 'All videos' }), el('p', { className: 'bad', textContent: error.message })); return; }
  if (open !== id) return; openVersion = stamp(v); const file = (name) => `/files/${encodeURIComponent(id)}/${name}`; const ready = !['making', 'failed', 'waiting'].includes(v.status); const asks = v.details.choose === 'asks' && ['waiting', 'failed'].includes(v.status); const start = asks || v.openings?.waiting || v.openings?.again; const pay = (v.status === 'waiting' && !start) || (v.status === 'failed' && v.details.allowed);
  const said = alarm(); const out = [el('a', { className: 'back', href: '#videos', textContent: '\u2039 All videos' }), el('div', { className: 'title' }, el('h1', { textContent: v.title }), el('div', { className: 'video-acts' }, ...acts(v, said))), said];
  if (v.status === 'failed') out.push(el('p', { className: 'bad', textContent: v.error }), pay || start ? '' : v.goOn ? goOnButton(v) : v.again ? againButton(v) : el('p', {}, el('a', { className: 'cta', href: v.details?.from ? `#video/${encodeURIComponent(v.details.from.id)}` : '#make', textContent: v.details?.from ? 'Open the long video' : 'Open Make' }))); else if (v.error) out.push(el('p', { className: 'bad', textContent: v.error }));
  if (v.status === 'making') out.push(el('p', {}, 'It\'s being made now. ', making() && el('a', { href: '#make', textContent: 'Watch it work' }))); if (pay) out.push(spendForm(v)); if (asks && window.heyAi) out.push(window.heyAi.panel(v)); else if (start && window.openingPicker) out.push(window.openingPicker.panel(v));
  if (ready) {
    const video = el('video', { controls: true, src: file('video.mp4'), poster: file('thumbnail.jpg'), preload: 'metadata' }); const draft = v.status === 'draft'; const left = el('div', {}, draft ? stage('1', 'Watch it') : null, video); soundOf(v, video, left);
    left.append(el('p', { className: 'meta', textContent: `${v.details.format === 'short' ? 'Short' : 'Wide'}, ${clock(v.details.seconds)}, ${voiceName(v.details.voice)}${v.details.face ? ', with a talking face' : ''}${v.details.sound?.song ? `, music: ${v.details.sound.song}` : ''}${v.details.files ? `, ${v.details.files}` : ''}` }), ...(v.facts?.writing ? [el('p', { className: 'meta', textContent: `What it says: ${v.facts.writing.point}${v.facts.writing.view ? ` It stands on your view: "${v.facts.writing.view}"` : ''}` }), ...(v.facts.writing.thin ? [el('p', { className: 'unchecked', textContent: `This one is thin. ${v.facts.writing.thin} Your own take or a page about it would help the most.` })] : [])] : []), ...(v.details.pages ?? []).map((text) => el('p', { className: 'meta', textContent: text[0].toUpperCase() + text.slice(1) })));
    const thumbs = window.thumbnails?.chooser(v, draft ? stage('3', 'Pick the thumbnail') : null); const n = v.stats.at(-1); const right = v.status === 'draft' ? approveForm(v) : v.status === 'uploaded' ? el('div', { className: 'panel' }, el('h2', { textContent: v.news ? 'Your video is on YouTube.' : 'On YouTube' }), v.news && el('p', { className: 'state todo', textContent: v.news.replace(/^[^.]*\. /, '') }), el('p', {}, window.channelsPart?.badge(v), web(`https://youtu.be/${v.youtube_id}`, 'Open it on YouTube')), ...(v.missing ? leftOver(v) : []), n ? el('p', { textContent: `${n.day}: ${n.views ?? 'no'} views, ${n.likes ?? 'hidden'} likes, ${n.comments ?? 'hidden'} comments${n.watch ? `, ${n.watch.averageViewPercentage.toFixed(0)}% watched on average` : ''}` }) : numbersButton(), !v.missing?.some((m) => m.step === 'thumbnail') && v.approval && el('details', {}, el('summary', { textContent: 'Changed the thumbnail?' }), ...resendButton(v, 'thumbnail'))) : uploadPanel(v);
    const more = el('div', { className: 'more' });
    const rows = [...v.facts.figures.map((f) => [f.status === 'in source' ? `In ${f.source}` : { 'your note': 'Your own words', 'not found': 'Not in any source', 'not checked': 'Source couldn\'t be opened' }[f.status], f.sentence, ['in source', 'your note'].includes(f.status), f.said]), ...v.facts.warnings.map((w) => [`${w.label ?? 'Wording'} ${w.why}`, w.sentence, false])].filter((r, i, all) => all.findIndex((x) => x[0] === r[0] && x[1] === r[1]) === i).sort((a, b) => a[2] - b[2]);
    const table = (list) => el('ul', { className: 'facts' }, ...list.map(([what, text, ok, page]) => el('li', {}, el('span', { className: ok ? 'good' : 'bad', textContent: what }), el('span', {}, text, page && el('small', { className: 'page-says', textContent: `The page says: ${page}` }))))); const unread = v.facts.unreadSources.map((s) => ['Couldn\'t open', `${s.name}: ${s.error}`, false]); const doubt = [...rows.filter((r) => !r[2]), ...unread]; const apart = draft && doubt.length > 0; // open facts come before the approval, the rest is for reading
    const another = v.openings?.another && v.openings.list.length > 1 && window.openingPicker?.another(v); const lines = v.details.listenTo?.length && [el('p', { className: 'hint', textContent: 'Your copied voice may have said a word differently here.' }), table(v.details.listenTo.map((l) => [`Heard: ${l.heard}`, l.text, false]))]; const film = window.footage && v.details.footage && window.footage.about(v);
    if (draft) {
      const fixes = [apart && fold(`Facts to check yourself: ${doubt.length}`, true, true, el('p', { className: 'hint', textContent: v.facts.summary }), table(doubt)), lines && fold(`Lines to listen to: ${v.details.listenTo.length}`, true, true, ...lines), film, another, v.asks?.again && window.heyAi?.again(v)].filter(Boolean);
      out.push(window.shorts?.source(v) ?? '', el('div', { className: 'review' }, left, el('div', { className: 'side' }, el('div', {}, stage('2', 'Fix what matters'), window.boring?.panel(v)))), el('div', { className: 'fixes' }, ...fixes), el('div', { className: 'finish' }, thumbs ?? el('div'), right), window.spanish?.panel(v) ?? '', window.shorts?.panel(v) ?? '', window.sharing?.panel(v) ?? '');
    } else { out.push(window.shorts?.source(v) ?? '', el('div', { className: 'review' }, left, el('div', { className: 'side' }, right, window.shorts?.related(v))), thumbs ?? '', window.spanish?.panel(v) ?? '', window.shorts?.panel(v) ?? '', window.sharing?.panel(v) ?? ''); if (another) more.append(another); }
    const calm = apart ? rows.filter((r) => r[2]) : [...rows, ...unread]; if (calm.length || !apart) more.append(el('div', { className: 'full' }, el('h2', { textContent: apart ? 'The other facts' : 'Fact check' }), !apart && el('p', { textContent: v.facts.summary }), table(calm)));
    if (!draft && lines) more.append(el('div', { className: 'full' }, el('h2', { textContent: 'Lines to listen to' }), ...lines)); if (!draft && film) more.append(film);
    more.append(el('div', { className: 'full' }, el('h2', { textContent: 'Title, description and tags' }), el('pre', { textContent: v.youtube ? `${v.youtube.title}\n\n${v.youtube.description}\n\n${v.youtube.tags.join(', ')}` : 'The files of this video are gone.' })), el('div', { className: 'full' }, el('h2', { textContent: 'Every scene' }), el('img', { src: file('contact-sheet.jpg'), alt: 'One frame from every scene' }), el('p', { className: 'hint', textContent: `Files: ${v.folder}` }))); out.push(more);
  } else if (v.status !== 'making') out.push(el('p', { className: 'hint', textContent: `Files: ${v.folder}` }));
  const old = $('detail').querySelector('video'); const was = old && [old.currentTime, !old.paused]; $('detail').replaceChildren(...out); const now = $('detail').querySelector('video'); if (was?.[0] && now) { now.currentTime = was[0]; if (was[1]) now.play().catch(() => {}); }
}

/* setup */
let mine = null; // what the server says about each part
const KINDS = { 'Getting the free voice': 'free', 'Adding your voice': 'voice', 'Signing in to YouTube': 'youtube', 'Getting the update': 'update' };
// A step is open while it needs you, or when you open it. Otherwise it is one line.
function folds() {
  for (const li of document.querySelectorAll('.stations > li')) {
    const box = li.querySelector('.station'); if (!box) continue; let b = box.querySelector('.opener'); if (!b) { b = el('button', { type: 'button', className: 'link opener', onclick: () => { li.dataset.user = li.hasAttribute('data-shut') ? 'open' : 'shut'; folds(); } }); box.append(b); }
    const shut = li.dataset.user ? li.dataset.user === 'shut' : !/need|busy/.test(li.className); li.toggleAttribute('data-shut', shut); const text = !shut ? 'Close' : li.id === 'st-update' ? 'Open' : /done/.test(li.className) ? 'Change' : 'Set it up'; b.hidden = li.id === 'st-free' && $('free-get').hidden; if (b.textContent === text) continue; b.textContent = text; b.setAttribute('aria-expanded', String(!shut)); b.setAttribute('aria-label', `${text}: ${box.querySelector('h2').firstChild.textContent.trim()}`);
  }
}
function station(id, look, text) { $(`st-${id}`).className = look; put(`${id}-state`, text); }
function stations() {
  if (!mine || !state) { folds(); return; } const busy = state.job && KINDS[state.job.kind]; const doing = state.job && progress(state.job);
  station('channel', mine.channelName ? 'done' : 'need', mine.channelName ? `Saved as ${mine.channelName}` : 'Start here');
  if (busy === 'free') station('free', 'busy', doing); else station('free', mine.freeVoice ? 'done' : mine.myVoice ? '' : 'need', mine.freeVoice ? 'Ready' : 'Needed to make a video, unless you use your own voice'); $('free-get').hidden = mine.freeVoice || busy === 'free';
  if (busy === 'voice') station('voice', 'busy', doing); else station('voice', mine.myVoice ? 'done' : '', mine.myVoice ? 'Ready. Pick My own voice when you make a video.' : 'Your videos can speak in a copy of your voice. The recording stays on this PC.');
  for (const r of document.querySelectorAll('input[name=copier]')) { r.checked = r.value === mine.copier; r.disabled = Boolean(state.job); } put('take-size', mine.toGet ? `It also downloads ${mine.toGet} MB of voice files, once.` : ''); $('voice-files').hidden = !mine.sample || mine.myVoice || busy === 'voice';
  $('voice-has').hidden = !mine.myVoice || busy === 'voice'; $('voice-make').hidden = busy === 'voice' || (mine.myVoice && !stations.again); $('voice-again').hidden = Boolean(stations.again); put('pitch', `Pitch ${mine.pitch > 0 ? '+' : ''}${mine.pitch}`);
  station('writer', mine.writer ? 'done' : '', mine.writer ? `Ready, using ${{ gemini: 'Gemini', ollama: 'Ollama on this PC', openai: 'OpenAI' }[mine.writer] ?? mine.writer}. Paste a new key to change it.` : 'Not set up');
  if (busy === 'youtube') station('youtube', 'busy', state.job.add ? 'Google\'s page is open in your browser. Pick your other channel there and come back.' : 'Google\'s page is open in your browser. Finish there and come back.'); else station('youtube', mine.signedIn ? (window.channelsPart.lost() ? 'need' : 'done') : '', mine.signedIn ? window.channelsPart.connected() : mine.client ? 'The file is in. Now sign in.' : 'Not connected'); $('youtube-steps').hidden = mine.signedIn || busy === 'youtube'; $('verify').hidden = state.videos.some((v) => v.status === 'uploaded' && !v.missing?.some((m) => m.step === 'thumbnail')); const no = window.releaseParts?.agreed() === false; $('signin').disabled = !mine.client || no || Boolean(state.job); if (mine.client) put('drop-text', 'The file is in. Drop another one to replace it.');
  // Every button here that is off says why, right beside it.
  const tick_ = 'Tick the box above first.'; put('take-wait', holding()); put('free-wait', holding()); put('copier-wait', holding(true)); put('signin-wait', !mine.client ? 'It comes on once the file from step 4 is in.' : no ? tick_ : holding()); put('channels-wait', no ? tick_ : holding(true)); put('again-wait', !mine.signedIn || busy === 'youtube' ? '' : no ? tick_ : holding(true)); $('setup-stop').hidden = !busy; $('signin-again').hidden = !mine.signedIn || busy === 'youtube'; for (const id of ['free-button', 'take-use', 'signin-again']) $(id).disabled = Boolean(state.job) || (no && id === 'signin-again'); window.channelsPart?.setup(); const u = state.settings; station('usual', 'done', `${voiceName(u.voice)}, ${u.theme === 'auto' ? 'the bot picks the look' : `${window.lookPicker?.name(u.theme) ?? ''} look`}, ${u.format}`); const ready = mine.freeVoice || mine.myVoice; put('setup-title', mine.channelName && ready ? 'EZSetup' : 'EZSetup: let\'s get you going'); put('setup-note', mine.channelName && ready ? 'You\'re ready to make videos. The rest is optional.' : 'Two steps are needed: your channel and a voice.'); const wait = mine.signedIn && state.videos.find((v) => v.status === 'approved'); $('setup-next').hidden = !(mine.channelName && ready) || Boolean(busy); $('setup-next').href = wait ? `#video/${encodeURIComponent(wait.id)}` : '#make'; put('setup-next', wait ? 'Upload the video you approved' : state.videos.length ? 'Make a video' : 'Make your first video'); folds();
}
async function setup() {
  try { mine = await api('/setup'); } catch (error) { put('setup-note', error.message); return; }
  if (!setup.filled) { setup.filled = true; $('read').textContent = mine.read; $('set-channel').value ||= mine.channelName; $('set-end').value ||= mine.endLine; for (const [name, v] of [['set-kids', mine.madeForKids], ['set-paid', mine.paidPromotion]]) if (typeof v === 'boolean' && !picked(name)) document.querySelector(`input[name=${name}][value=${v ? 'yes' : 'no'}]`).checked = true; }
  stations(); preview();
}
// These have their own step on the left.
const STATIONS = ['Voice', 'Your own voice', 'AI writer', 'YouTube'];
const PLAIN = { ffmpeg: 'Missing. Close the black window and open EZSetup.bat again, and it installs it for you.', 'Free talking face': 'Off. It needs an NVIDIA graphics card and a free program called MuseTalk. The guide says how.', 'HeyGen talking face': 'Off. It costs money and needs your own HeyGen key. The guide says how.' };
async function health() {
  let checks; try { checks = await api('/doctor'); } catch { return; } const need = checks.filter((c) => c.needed && !c.ok); $('setup-count').textContent = need.length + (state && !state.settings.channelName ? 1 : 0) || '';
  $('health').replaceChildren(el('ul', {}, ...[...need, ...checks.filter((c) => !need.includes(c))].filter((c) => !STATIONS.includes(c.name)).map((c) => el('li', { className: c.ok ? 'ok' : c.needed ? 'need' : '' }, el('i'), el('strong', { textContent: c.name }), el('span', { textContent: (!c.ok && PLAIN[c.name]) || c.text.replace(/^[a-z]/, (x) => x.toUpperCase()) })))));
}
$('recheck').onclick = async () => { const b = $('recheck'); b.disabled = true; b.textContent = 'Checking'; await Promise.all([health(), setup()]); b.textContent = 'Checked just now'; b.disabled = false; setTimeout(() => { b.textContent = 'Check again'; }, 2500); };
const attempt = (where, work) => async (e) => { e?.preventDefault?.(); put(where, ''); try { await work(e); await refresh(); await setup(); } catch (error) { put(where, error.message); } };
const chosen = (name) => { const v = picked(name); return v ? v === 'yes' : null; };
$('channel-form').onsubmit = attempt('channel-error', async () => { await api('/setup/channel', { id: window.channelsPart?.shown(), channelName: $('set-channel').value, endLine: $('set-end').value, madeForKids: chosen('set-kids'), paidPromotion: chosen('set-paid') }); });
$('free-button').onclick = attempt('free-error', () => api('/setup/free-voice', {}));
$('writer-form').onsubmit = attempt('writer-error', async () => { const box = $('key'); if (!box.value.trim()) throw new Error('Paste the key first.'); put('writer-state', 'Asking Google if the key works'); try { await api('/setup/gemini', { key: box.value }); box.value = ''; health(); } finally { stations(); } });
window.setupNow = () => mine; window.clientFile = clientFile;
async function clientFile(file) { if (!file) return undefined; if (file.size > 20000) throw new Error('That isn\'t the file from Google. It is called client_secret and ends in .json'); return api('/setup/youtube-file', { text: await file.text() }); }
$('client-file').onchange = attempt('youtube-error', (e) => { const [file] = e.target.files; e.target.value = ''; return clientFile(file); }); for (const e of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(e, (x) => { x.preventDefault(); $('drop').classList.toggle('over', e === 'dragover'); }); $('drop').addEventListener('drop', attempt('youtube-error', (e) => clientFile(e.dataTransfer.files[0])));
$('signin').onclick = $('signin-again').onclick = attempt('youtube-error', () => api('/setup/sign-in', {}));
$('setup-stop').onclick = attempt('setup-note', () => api('/job/stop', {}));

/* recording: the browser's own clean-up is off, because it squeezes a voice */
const secondsNow = () => (Date.now() - taping.from) / 1000;
async function record() {
  if (taping) { taping.recorder.stop(); return; } put('voice-error', ''); let stream;
  try { if (!navigator.mediaDevices) throw new Error(); stream = await window.mics.open({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }); } catch (error) { put('voice-error', { NotAllowedError: 'The browser blocked the mic. Click the mic sign in the address bar, allow it, and press Record again.', NotFoundError: 'No mic was found. Plug one in, or record on your phone and choose that file.', NotReadableError: 'Another program is using the mic. Close it and press Record again.' }[error.name] ?? 'The mic didn\'t start. Record on your phone and choose that file.'); return; }
  try { listenIn(stream); } catch { for (const t of stream.getTracks()) t.stop(); taping = null; put('voice-error', 'The recorder didn\'t start. Record on your phone and choose that file.'); }
}
function listenIn(stream) {
  const sound = new AudioContext(); const ears = sound.createAnalyser(); ears.fftSize = 2048; sound.createMediaStreamSource(stream).connect(ears); const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 256000 }); const parts = []; const wave = new Float32Array(ears.fftSize); let recent = []; let hot = 0; const heard = window.mics.watch(stream, (text) => put('voice-error', text));
  const meter = document.querySelector('.meter');
  const look = () => {
    ears.getFloatTimeDomainData(wave); let top = 0; let sum = 0; for (const v of wave) { top = Math.max(top, Math.abs(v)); sum += v * v; } heard(top); const dB = 20 * Math.log10(Math.sqrt(sum / wave.length) + 1e-6); recent.push(dB); recent = recent.slice(-40); if (top > 0.98) hot = 20; else if (hot) hot -= 1; const loud = [...recent].sort((a, b) => a - b)[Math.floor(recent.length * 0.9)];
    $('level').style.width = `${Math.max(0, Math.min(100, (dB + 60) / 50 * 100))}%`; meter.className = `meter ${hot ? 'hot' : loud < -34 ? 'low' : ''}`; const s = secondsNow(); put('rec-time', clock(s)); put('level-note', hot ? 'Too loud. Move back a little.' : loud < -45 ? 'Very quiet. Move closer to the mic.' : loud < -34 ? 'A bit quiet. Move closer.' : s < 10 ? 'Good level. Keep going.' : s < 30 ? `Good. ${Math.ceil(30 - s)} more seconds.` : 'That\'s enough. Keep going to a minute if you like, or press Stop.'); if (s > 180) recorder.stop();
  };
  recorder.ondataavailable = (e) => parts.push(e.data); recorder.onstop = () => { clearInterval(taping.timer); taping = null; for (const t of stream.getTracks()) t.stop(); sound.close(); $('rec').classList.remove('on'); $('rec').lastElementChild.textContent = 'Record again'; $('level').style.width = '0'; put('level-note', 'Checking it'); take(new Blob(parts, { type: recorder.mimeType })); };
  recorder.start(); taping = { recorder, from: Date.now(), timer: setInterval(look, 80) }; $('take').hidden = true; $('rec').classList.add('on'); $('rec').lastElementChild.textContent = 'Stop';
}
$('rec').onclick = async () => { if (record.asking) return; record.asking = true; try { await record(); } finally { record.asking = false; } }; // one question about the mic at a time
async function take(blob) {
  put('voice-error', ''); $('take').hidden = true; if (take.url) URL.revokeObjectURL(take.url); if (blob.size > 60e6) { put('level-note', ''); put('voice-error', 'That file is over 60 MB. Record sound only, or a shorter clip.'); return; } $('rec').disabled = $('voice-file').disabled = true;
  try {
    const r = await fetch('/api/setup/take', { method: 'POST', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/octet-stream' }, body: blob }); const found = await r.json(); if (!r.ok) throw new Error(found.error); const bad = found.problems.length > 0; take.url = URL.createObjectURL(blob); $('take-play').src = take.url; $('take-mine').checked = false; $('take-from').value = '';
    const line = (text, look) => el('li', { className: look, textContent: text }); $('verdict').replaceChildren(...(bad ? found.problems.map((p) => line(`This one won't work: ${p}.`, 'bad')) : [line(`${Math.round(found.speechSeconds)} seconds of talking${found.tips.length ? '.' : ', at a good level.'}`, 'good'), ...found.tips.map((t) => line(t, 'warn'))])); $('take').hidden = false; for (const n of document.querySelectorAll('#take .check, #take .row')) n.hidden = bad; put('level-note', bad ? 'Record it again.' : 'Listen to it, then use it or record again.');
  } catch (error) { put('level-note', ''); put('voice-error', error.message); } finally { $('rec').disabled = $('voice-file').disabled = false; }
}
$('voice-file').onchange = (e) => { const [file] = e.target.files; e.target.value = ''; if (file) { put('level-note', 'Checking it'); take(file); } };
$('take-use').onclick = attempt('voice-error', async () => { await api('/setup/use-take', { mine: $('take-mine').checked, from: $('take-from').value === '' ? '' : Number($('take-from').value) }); $('take-play').pause(); });
$('copiers').onchange = attempt('voice-error', (e) => api('/setup/copier', { copier: e.target.value })); $('voice-files').onclick = attempt('voice-error', () => api('/setup/copier', { copier: mine.copier }));
$('voice-again').onclick = () => { stations.again = true; stations(); };
$('voice-play').onclick = () => listen('mine', $('voice-play'));
const pitch = (by) => attempt('voice-error', async () => { mine.pitch = Math.max(-6, Math.min(6, mine.pitch + by)); stations(); await api('/setup/pitch', { pitch: mine.pitch }); }); $('pitch-down').onclick = pitch(-1); $('pitch-up').onclick = pitch(1);
$('voice-forget').onclick = attempt('voice-error', async () => { if (confirm('Delete your recording and your copied voice from this PC? Finished videos stay.')) await api('/setup/forget-voice', {}); });

/* the bar at the top: what stopped, for which video, and what to do about it */
function bar(lastJob, job) {
  const j = !job && lastJob?.error && lastJob.startedAt !== bar.closed ? lastJob : null; $('alert').hidden = !j; if (!j) { put('alert-text', ''); return; }
  const page_ = ['no_research', 'needs_page'].includes(j.code); const over = j.kind === 'Making a video' && Boolean(window.factCheck?.stoppedOver(j.code, j.why)); const does = window.factCheck?.does(); const part = { no_voice: 'free', bad_sample: 'voice', bad_download: 'free', no_client: 'youtube', not_signed_in: 'youtube', no_writer: 'writer' }[j.code]; const no = bar.no?.at === j.startedAt ? bar.no.text : '';
  put('alert-text', `${j.kind}${j.title && j.title !== 'Picking a trend' ? `, "${j.title}",` : ''} stopped: ${j.error}`); $('alert-fix').hidden = !part || page === 'setup'; $('alert-fix').href = `#setup/${part ?? ''}`; $('alert-close').hidden = false; const now = `${j.startedAt}|${j.code}|${over}|${does}|${no}`; if ($('alert-acts').dataset.now === now) return; $('alert-acts').dataset.now = now;
  const act = (text, onclick) => el('button', { type: 'button', textContent: text, onclick });
  // With the check off already, the same press only starts it again.
  const anyway = act(does, async (e) => { e.target.disabled = true; bar.no = null; try { await window.factCheck.anyway(j); await refresh(); go(j.weekDay ? '#week' : '#make'); } catch (error) { bar.no = { at: j.startedAt, text: error.message }; delete $('alert-acts').dataset.now; await refresh(); } });
  // When the AI writer itself says no, the words can still be the owner's own.
  $('alert-acts').replaceChildren(...[over && anyway, page_ && act('Paste a page', () => pasteFor(j)), j.code === 'ai_refused' && act('Use My script', () => { go('#make/script'); pickTab('script'); }), no && el('span', { textContent: no })].filter(Boolean));
}
$('alert-close').onclick = () => { bar.closed = state?.lastJob?.startedAt; try { sessionStorage.setItem('closed', bar.closed); } catch { /* it comes back after a reload */ } $('alert').hidden = true; };
try { bar.closed = Number(sessionStorage.getItem('closed')) || undefined; } catch { /* not kept */ }
// To Make, with the subject filled in and the box for the page open.
function pasteFor(j) {
  go('#make/topic'); pickTab('topic'); if (j.title && j.title !== 'Picking a trend') $('topic').value = j.title; sums(); const box = $('sources'); box.scrollIntoView({ block: 'center' }); box.focus();
}

/* the loop */
async function refresh() {
  if (window.quitPart?.off()) return;
  try { state = await api('/state'); window.factCheck?.show(state.settings.factCheck); } catch (error) {
    // fetch throws a TypeError when nothing answers. Anything else is the agent talking.
    const gone = error instanceof TypeError; $('alert-fix').hidden = $('alert-close').hidden = true; $('alert-acts').replaceChildren(); delete $('alert-acts').dataset.now; $('alert-text').textContent = gone ? 'The bot isn\'t running. Its black window was closed or stopped. Double-click After Dark Video Bot on your desktop, then reload this page.' : /Reload the dashboard/.test(error.message) ? 'The bot was started again since this page opened. Reload this page.' : `Something went wrong: ${error.message}`; $('alert').hidden = false; $('tally').className = 'tally off'; $('job').textContent = gone ? 'Not running' : 'Reload the page'; return;
  }
  const { job, lastJob } = state; if (state.settings.channelName) $('channel').textContent = state.settings.channelName; const yours = state.videos.filter(waitsFor).length; $('count').textContent = state.videos.length || '';
  const up = !job && !lastJob?.error ? state.videos.find((v) => v.id === lastJob?.video && v.news) : null;
  $('tally').className = `tally${job ? ' busy' : up || yours ? ' ask' : ''}`; $('tally').href = up ? `#video/${encodeURIComponent(up.id)}` : KINDS[job?.kind] ? '#setup' : job || !yours ? '#make' : '#videos'; put('job', job ? progress(job) : up ? up.news : yours ? `${yours} waiting for you` : 'Ready'); bar(lastJob, job); put('version', `Version ${state.version}`); for (const b of document.querySelectorAll('[data-idle]')) b.disabled = Boolean(job) || Boolean(b.notYet?.()); put('busy-line', job && page === 'video' ? holding().replace('This button comes on by itself', 'The bot does one thing at a time, so the buttons here that start something come on by themselves') : ''); $('busy-line').hidden = !$('busy-line').textContent; document.title = job ? progress(job) : 'After Dark Video Bot';
  if (page === 'setup') stations(); else showNeeds(); if (onTrends()) window.openTrends?.draw(); window.weekPage?.tick(); $('make').hidden = making(); $('making').hidden = !making(); if (making()) { if (page === 'make') work(); } else { composer(); preview(); } showPath(); cards(); window.quitPart?.tick(); window.changeIt?.tick(); window.scriptParts?.tick();
  if (refresh.seen === undefined) refresh.seen = lastJob?.startedAt ?? null; else if (lastJob && lastJob.startedAt !== refresh.seen && !(lastJob.weekDay && state.week?.state === 'making' && (refresh.seen = lastJob.startedAt))) { refresh.seen = lastJob.startedAt; const part = KINDS[lastJob.kind]; if (part) { if (part === 'voice' && lastJob.done !== undefined && !lastJob.error && !lastJob.stopped) { $('take').hidden = true; stations.again = false; } window.releaseParts?.jobEnded(lastJob); put(`${part}-error`, lastJob.error ?? ''); setup(); health(); } if (lastJob.error && lastJob.trend !== undefined && page === 'make' && picked('from') !== 'topic') go('#trends'); if (lastJob.done && lastJob.kind !== 'Uploading' && page === 'make') go(`#video/${encodeURIComponent(lastJob.done)}`); }
  const mine = state.videos.find((v) => v.id === open); if (mine && openVersion && stamp(mine) !== openVersion) show(open);
}
// The other scripts of the page have to be in first.
const loaded = new Promise((r) => { document.addEventListener('DOMContentLoaded', r, { once: true }); }).then(() => { route(); return refresh(); }); window.addEventListener('hashchange', route); loaded.then(() => { if (page !== 'setup') { health(); setup(); } if (state && !location.hash && (!state.voices.some((v) => v !== 'windows') || !state.settings.channelName)) go('#setup'); }); // the first time, start with Setup
 setInterval(() => { if (!document.hidden) refresh(); }, 2000); document.addEventListener('visibilitychange', () => { if (document.hidden) document.title = 'After Dark Video Bot'; else refresh(); });
