// "Your pictures and videos" on the Make page, and your voice over a video. It uses the
// helpers of app.js, which loads first. Names and headings go in as text, never as HTML.
(() => {
  const FRAMES = 8; const TOPIC = '@topic'; const VIDEO = 2 * 1024 ** 3; const PICTURE = 60 * 1024 ** 2;
  let items = []; let arriving = []; let sending = []; let pick = null; // the file you're working on: { id, use }
  let plan = { key: null, sign: '', scenes: [], placed: [], unused: [], problem: '' }; let count = 0; let timer = null; let polling = null; let follow = null; let last = '';
  const kept = (() => { try { const k = JSON.parse(localStorage.getItem('own-files')); return k?.uses && k?.over ? k : null; } catch { return null; } })() ?? { uses: {}, over: { id: null, captions: true, voiceLonger: 'freeze', videoLonger: 'play' } };
  const save = () => { try { localStorage.setItem('own-files', JSON.stringify({ ...kept, uses: Object.fromEntries(Object.entries(kept.uses).filter(([k, v]) => k !== TOPIC && v.length)) })); } catch { /* only a convenience */ } };
  const item = (id) => items.find((m) => m.id === id); const mode = () => { const f = picked('from') ?? 'script'; return f === 'trends' ? 'topic' : f; }; const place = () => (mode() === 'topic' ? TOPIC : picked('script') ?? '');
  const uses = () => (kept.uses[place()] ??= []); const typing = () => mode() === 'over' && picked('own-words') !== 'file';

  /* what is on the page */
  const line = (label, ...rest) => el('div', { className: 'row' }, el('span', { className: 'label', textContent: label }), ...rest);
  const choose = (name, list, now, set) => { const box = el('div', { className: 'chips' }, ...list.map(([value, text]) => { const input = el('input', { type: 'radio', name, value, checked: value === now, onchange: () => set(value) }); input.dataset.f = `${name}-${value}`; return el('label', {}, input, el('span', { textContent: text })); })); box.setAttribute('role', 'radiogroup'); return box; };
  const press = (text, onclick, look = 'link') => { const b = el('button', { type: 'button', className: look, textContent: text, onclick }); b.dataset.f = text; return b; };
  const said = (id, className = 'hint') => { const p = el('p', { className, id }); p.setAttribute('role', className === 'error' ? 'alert' : 'status'); return p; };
  $('own').append(
    el('div', { id: 'by-over', className: 'over-form', hidden: true },
      el('label', { className: 'field' }, 'Title', el('input', { id: 'over-title', maxLength: 100, placeholder: 'What the video is called on YouTube' })),
      choose('own-words', [['type', 'Type the words'], ['file', 'Use one of my scripts']], 'type', () => {}),
      el('label', { className: 'field', id: 'over-typed' }, 'What your voice says. A blank line is a one second pause.', el('textarea', { id: 'over-words', rows: 5, maxLength: 20000, placeholder: 'This is the trail behind my place.\n\nWatch the left side here.' }))),
    el('fieldset', { className: 'own' }, el('legend', { id: 'own-legend' }),
      el('label', { className: 'drop slim', id: 'own-drop' }, el('input', { type: 'file', id: 'own-file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/gif,.heic,.heif,video/mp4,video/quicktime,video/webm,.mov,.m4v,.mkv' }), el('span', { textContent: 'Drop pictures or videos here, or press to choose' })),
      el('ul', { className: 'own-files', id: 'own-files' }), said('own-error', 'error'), said('own-hint'),
      el('ol', { className: 'own-scenes', id: 'own-scenes' }), el('div', { id: 'own-panel' }), el('p', { className: 'hint', textContent: 'Only use pictures and videos you made or have the right to use.' })));
  $('own-files').setAttribute('aria-label', 'Your pictures and videos'); $('own-scenes').setAttribute('aria-label', 'Scenes of this script');

  // Draws a part again only when something in it changed, and keeps your place in it.
  function renew(box, sign, make) { const now = JSON.stringify(sign); if (box.dataset.now === now) return; box.dataset.now = now; const at = box.contains(document.activeElement) ? document.activeElement.dataset.f : null; box.replaceChildren(...make()); if (at) [...box.querySelectorAll('[data-f]')].find((n) => n.dataset.f === at)?.focus(); }
  const fine = () => put('own-error', ''); // what was wrong a moment ago is over
  const point = (e) => { const [m, s] = e.includes(':') ? e.split(':') : ['0', e]; return e.trim() === '' ? NaN : Number(m) * 60 + Number(s); }; const written = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`.replace(/\.0$/, '');
  const thumb = (id) => el('img', { src: `/media/file/${id}/thumb`, alt: '', draggable: false });

  function files() {
    const over = mode() === 'over'; const list = over ? [] : uses(); const order = [...new Set(list.map((u) => u.id))];
    renew($('own-files'), [items, arriving, sending.map((s) => [s.name, s.text, s.bad]), order, pick?.id, kept.over.id, mode()], () => [
      ...sending.map((s) => el('li', { className: 'wait' }, el('strong', { textContent: s.name, title: s.name }), el('span', { className: s.bad ? 'bad' : '', textContent: s.text }), press(s.bad ? 'OK' : 'Stop', () => { s.gone = true; s.stop(); sending = sending.filter((x) => x !== s); draw(); }))),
      ...arriving.filter((a) => !a.done).map((a) => el('li', { className: 'wait' }, el('strong', { textContent: a.name, title: a.name }), el('span', { className: a.error ? 'bad' : '', textContent: a.error ?? `Getting it ready${a.percent === null ? '' : ` ${a.percent}%`}` }), press(a.error ? 'OK' : 'Stop', () => away(a.id)))),
      ...items.map((m) => {
        const input = el('input', { type: 'radio', name: 'own-pick', value: m.id, checked: pick?.id === m.id, onchange: () => { fine(); pick = { id: m.id, use: list.find((u) => u.id === m.id) ?? null }; if (over && m.kind === 'video') talkOver(m.id); const at = plan.placed.find((p) => list[p.n] === pick.use); if (at) scene = at.scene; else if (mode() === 'topic' && pick.use) scene = list.indexOf(pick.use); draw(); } }); input.dataset.f = `pick-${m.id}`; input.setAttribute('aria-label', m.name); const n = order.indexOf(m.id) + 1;
        const tick = el('input', { type: 'checkbox', checked: n > 0, onchange: (e) => { fine(); if (e.target.checked) follow = use(m.id); else kept.uses[place()] = uses().filter((u) => u.id !== m.id); pick = { id: m.id, use: uses().find((u) => u.id === m.id) ?? null }; draw(); } }); tick.dataset.f = `tick-${m.id}`; tick.setAttribute('aria-label', `Use ${m.name}`);
        const li = el('li', { className: over && kept.over.id === m.id ? 'chosen' : '', draggable: !over, ondragstart: (e) => { e.dataTransfer.setData('application/x-own-file', m.id); } }, el('label', { title: m.name }, input, el('span', {}, thumb(m.id), m.kind === 'video' && el('time', { textContent: clock(m.seconds) }))), el('div', {}, !over && el('label', { className: 'tick' }, tick, n > 0 && el('b', { textContent: n })), el('span', { textContent: m.name, title: m.name }))); return li;
      })]);
  }
  function talkOver(id) { if (kept.over.id !== id) for (const k of ['fit', 'sides', 'start', 'end', 'sound']) delete kept.over[k]; kept.over.id = id; }
  const use = (id, at = null) => { const u = { id, scene: at }; uses().push(u); return u; };
  // One file on one scene. What was there before goes back in line for a free one.
  function put_on(u, at) { for (const x of uses()) if (x !== u && x.scene === at && at !== null) x.scene = null; u.scene = at; fine(); pick = { id: u.id, use: u }; if (at !== null) scene = at; draw(); }

  function scenes() {
    const on = mode() === 'script' && uses().length > 0 && plan.scenes.length > 0; $('own-scenes').hidden = !on; if (!on) return; const list = uses();
    renew($('own-scenes'), [plan.scenes, plan.placed, list, scene, items.length], () => plan.scenes.map((s, i) => {
      const u = list[plan.placed.find((p) => p.scene === i)?.n]; const b = el('button', { type: 'button', className: scene === i ? 'on' : '', title: s.heading, onclick: () => { fine(); scene = i; if (u) pick = { id: u.id, use: u }; draw(); } }, el('b', { textContent: i + 1 }), el('span', { textContent: s.heading }), u ? thumb(u.id) : el('i')); b.dataset.f = `scene-${i}`; b.setAttribute('aria-label', `Scene ${i + 1}, ${s.heading}${u ? `, shows ${item(u.id)?.name}` : ''}`);
      const li = el('li', {}, b); const lit = (yes) => (e) => { if (!e.dataTransfer.types.includes('application/x-own-file')) return; e.preventDefault(); b.classList.toggle('over', yes); }; li.ondragover = lit(true); li.ondragleave = lit(false);
      li.ondrop = (e) => { const id = e.dataTransfer.getData('application/x-own-file'); if (!item(id)) return; e.preventDefault(); e.stopPropagation(); b.classList.remove('over'); put_on(list.find((x) => x.id === id) ?? use(id), i); }; return li;
    }));
  }

  // Everything you can choose for the file you pressed.
  function panel() {
    const over = mode() === 'over'; const m = item(over ? kept.over.id : pick?.id); const box = $('own-panel'); const set = over ? kept.over : pick?.use; box.hidden = !m; if (!m) { box.dataset.now = ''; box.replaceChildren(); return; }
    const video = m.kind === 'video'; const at = set && !over ? plan.placed.find((p) => uses()[p.n] === set)?.scene ?? null : null; const film = box.querySelector('video'); const was = film?.dataset.id === m.id ? film : null; // so choosing something doesn't jump back to the start
    const change = (what) => { fine(); Object.assign(set, what); draw(); }; const fit = set?.fit ?? fitFor(m); const [start, end] = [set?.start ?? 0, set?.end ?? m.seconds];
    renew(box, [m, set, at, plan.scenes, over, mode(), plan.voice, plan.video, plan.total, picked('format')], () => {
      const out = [el('div', { className: 'own-name' }, el('strong', { textContent: m.name }), el('span', { textContent: [video && clock(m.seconds), video && !m.sound && 'no sound', m.note].filter(Boolean).join(', ') }), press('Delete from this PC', async () => { if (confirm('Delete this file from the bot? Finished videos keep their own copy, and the file you added it from stays where it is.')) await away(m.id); }))];
      if (!set) { out.push(el('div', { className: 'row' }, press('Use it in this video', () => { fine(); follow = use(m.id); pick = { id: m.id, use: follow }; draw(); }, ''))); return out; }
      if (mode() === 'script' && plan.scenes.length) { const list = el('select', { id: 'own-scene', onchange: (e) => put_on(set, e.target.value === '' ? null : Number(e.target.value)) }, el('option', { value: '', textContent: set.scene !== null ? 'In order, with the others' : at === null ? 'No free scene left' : `In order, now scene ${at + 1}` }), ...plan.scenes.map((s, i) => el('option', { value: i, textContent: `${i + 1}. ${s.heading}, about ${clock(s.seconds)}` }))); list.value = set.scene ?? ''; list.dataset.f = 'scene'; list.setAttribute('aria-label', 'Scene it shows on'); out.push(line('Scene', list, press('Use it on another scene too', () => { const u = { ...set, scene: null }; uses().push(u); follow = u; pick = { id: m.id, use: u }; draw(); }))); }
      out.push(line('Picture', choose('own-fit', [['fill', 'Fill the frame'], ['whole', 'Show all of it']], fit, (v) => change({ fit: v })), fit === 'whole' && choose('own-sides', [['blur', 'Blurred sides'], ['theme', 'Plain sides']], set.sides ?? 'blur', (v) => change({ sides: v }))));
      if (!video) return out;
      const play = was ?? el('video', { src: `/media/file/${m.id}/video`, controls: true, muted: true, preload: 'metadata' }); play.dataset.id = m.id; const from = el('input', { value: written(start), size: 6 }); const to = el('input', { value: written(end), size: 6 });
      from.dataset.f = 'start'; to.dataset.f = 'end'; from.onchange = to.onchange = () => { const [a, b] = [point(from.value), point(to.value)]; const bad = !(a >= 0 && b > 0) ? 'Type the start and the end like 0:05 or 1:20.' : Math.min(b, m.seconds) - a < Math.min(0.5, m.seconds) - 0.01 ? `The end has to be at least half a second after the start. This video is ${written(m.seconds)} long.` : ''; put('own-error', bad); if (!bad) change({ start: a, end: Math.min(b, m.seconds) }); };
      const here = (box_) => () => { box_.value = written(play.currentTime); from.onchange(); };
      out.push(el('div', { className: 'own-cut' }, play, el('div', {}, el('div', { className: 'row' }, el('label', { className: 'field' }, 'Start', from), press('Start where it is now', here(from))), el('div', { className: 'row' }, el('label', { className: 'field' }, 'End', to), press('End where it is now', here(to))))));
      if (m.sound) out.push(line('Its own sound', choose('own-sound', [['off', 'Off'], ['low', 'Low, under the voice'], ['on', 'On']], set.sound ?? 'off', (v) => change({ sound: v }))));
      if (!over) { const room = at === null ? null : plan.scenes[at]?.seconds; if (room === null || room === undefined || room > (end - start) * 0.8) out.push(line('If it ends before the words', choose('own-short', [['freeze', 'Hold the last frame'], ['loop', 'Start it over']], set.short ?? 'freeze', (v) => change({ short: v })))); return out; }
      out.push(line('Captions', choose('own-captions', [['yes', 'On'], ['no', 'Off']], set.captions ? 'yes' : 'no', (v) => change({ captions: v === 'yes' }))));
      if (plan.voice) {
        out.push(el('p', { textContent: `Your voice runs about ${clock(plan.voice)}, a guess from the number of words. The video is ${clock(plan.video)}.` }));
        if (plan.voice > plan.video * 0.85) out.push(line(plan.voice > plan.video * 1.15 ? 'The voice is longer' : 'If the voice is longer', choose('own-voice-longer', [['freeze', 'Hold the last frame'], ['slow', 'Slow the video down, 25% at most'], ['loop', 'Start the video over']], set.voiceLonger, (v) => change({ voiceLonger: v }))));
        if (plan.video > plan.voice * 0.85) out.push(line(plan.video > plan.voice * 1.15 ? 'The video is longer' : 'If the video is longer', choose('own-video-longer', [['play', 'Let it play to the end'], ['voice', 'End with the voice']], set.videoLonger, (v) => change({ videoLonger: v }))));
      }
      return out;
    });
  }
  // The same rule as fitFor in utils/media-plan.js: a tall video in a wide frame shows whole.
  const fitFor = (m) => { const frame = picked('format') === 'short' ? 9 / 16 : 16 / 9; const own = m.w / m.h; return Math.min(frame, own) / Math.max(frame, own) < 0.55 ? 'whole' : 'fill'; };

  /* what is sent */
  function wanted() {
    if (['trends', 'talk'].includes(picked('from'))) return null; // those have no files of yours beside them
    if (mode() === 'over') { const o = kept.over; const m = item(o.id); if (!m) return null; return { over: { id: o.id, fit: o.fit, sides: o.sides, start: o.start, end: o.end, sound: o.sound, captions: o.captions, voiceLonger: o.voiceLonger, videoLonger: o.videoLonger, ...(typing() ? { words: $('over-words').value, title: $('over-title').value } : {}) } }; }
    const list = uses(); return list.length ? { items: list.map((u) => ({ ...u, scene: mode() === 'topic' ? null : u.scene })) } : null;
  }
  // Asks for the lengths, the scenes and a key for the frames, a moment after the last change.
  function check() {
    if (!state) return; if (pick?.use && !uses().includes(pick.use)) pick.use = uses().find((u) => u.id === pick.id) ?? null;
    const media = wanted(); const file = mode() === 'topic' || typing() ? null : script(); const sign = JSON.stringify([mode(), file?.file, file?.version, picked('format'), picked('voice'), media]); if (sign === plan.sign) return; plan.sign = sign; clearTimeout(timer); count += 1; const turn = count;
    if (!media || file?.problem) { plan = { key: null, sign, scenes: [], placed: [], unused: [], problem: '' }; return; }
    plan.waiting = true; timer = setTimeout(async () => { let next; try { next = { problem: '', scenes: [], placed: [], unused: [], ...await api('/media/plan', { script: file?.file, format: picked('format'), media }) }; } catch (error) { next = { key: null, scenes: plan.scenes, placed: plan.placed, unused: [], problem: error.message, again: error instanceof TypeError }; } if (turn !== count) return; plan = { ...next, sign: next.again ? '' : sign }; /* nothing answered, so it asks once more */ if (follow) { const n = uses().indexOf(follow); const at = mode() === 'topic' ? n : plan.placed.find((p) => p.n === n)?.scene; if (at >= 0) scene = at; follow = null; } draw(); }, 250);
  }

  function arrange() {
    if (last !== mode()) { if (last) fine(); last = mode(); }
    const over = mode() === 'over'; $('by-over').hidden = !over; $('over-typed').hidden = !typing(); $('over-title').parentElement.hidden = !typing(); if (over) $('by-script').hidden = typing(); put('own-legend', over ? 'The video your voice goes over' : 'Your pictures and videos'); $('own-drop').querySelector('span').textContent = over ? 'Drop your video here, or press to choose' : 'Drop pictures or videos here, or press to choose';
    const list = over ? [] : uses(); const free = list.some((u) => u.scene !== null); const names = plan.unused.filter(Boolean);
    const text = !items.length ? '' : over ? (item(kept.over.id) ? '' : 'Press the video you want to talk over.') : mode() === 'topic' ? 'Tick the ones you want, in order. They are spread over the scenes once the script is written.' : names.length ? `There are no more scenes for ${names.join(', ')}.` : list.length ? 'They are spread over the scenes in order. To choose the scene yourself, drag one onto it, or press it and pick a scene.' : 'Tick the ones for this video. The numbers are their order.';
    renew($('own-hint'), [text, free && mode() === 'script'], () => [text, free && mode() === 'script' ? ' ' : '', free && mode() === 'script' ? press('Spread them in order', () => { for (const u of uses()) u.scene = null; draw(); }) : ''].filter(Boolean));
  }
  function draw() { save(); check(); preview(); showPath(); }

  /* files coming in */
  async function away(id) { put('own-error', ''); const film = $('own-panel').querySelector('video'); if (film?.dataset.id === id) { film.removeAttribute('src'); film.load(); } try { await api(`/media/${id}/delete`, {}); for (const k of Object.keys(kept.uses)) kept.uses[k] = kept.uses[k].filter((u) => u.id !== id); if (kept.over.id === id) kept.over.id = null; if (pick?.id === id) pick = null; plan.sign = ''; await load(); } catch (error) { put('own-error', error.message); $('own-panel').dataset.now = ''; draw(); } }
  async function load() {
    let r; try { r = await api('/media'); } catch { return; } const fresh = r.arriving.filter((a) => a.done && arriving.some((b) => b.id === a.id && !b.done)); items = r.items; arriving = r.arriving; for (const a of fresh) added(a.done);
    for (const k of Object.keys(kept.uses)) kept.uses[k] = kept.uses[k].filter((u) => item(u.id)); if (kept.over.id && !item(kept.over.id)) kept.over.id = null; if (pick && !item(pick.id)) pick = null; draw();
    clearTimeout(polling); if (arriving.some((a) => !a.done && !a.error)) polling = setTimeout(load, 700);
  }
  function added(id) { const m = item(id); if (!m) return; if (mode() === 'over') { if (m.kind === 'video') talkOver(id); else put('own-error', 'Your voice goes over a video, and that is a picture. Use it with a script or a topic.'); return; } const had = uses().find((u) => u.id === id); follow = had ?? use(id); pick = { id, use: follow }; }
  // One at a time. A file goes over as it is, so a big one is never held in memory.
  function send(s, file) {
    return new Promise((done) => {
      const picture = /^image\//.test(file.type) || /\.hei[cf]$/i.test(file.name); const fail = (text) => { s.text = text; s.bad = true; draw(); done(); }; if (s.gone) { done(); return; } if (file.size > (picture ? PICTURE : VIDEO)) { fail(picture ? 'Over 60 MB. Save a smaller copy and add that.' : 'Over 2 GB. Cut it into parts or make it smaller first.'); return; }
      const x = new XMLHttpRequest(); s.stop = () => x.abort(); x.open('POST', `/api/media?name=${encodeURIComponent(file.name)}`); x.setRequestHeader('X-Agent-Key', key); x.setRequestHeader('Content-Type', 'application/octet-stream');
      x.upload.onprogress = (e) => { if (e.lengthComputable) { s.text = `Reading it ${Math.floor(e.loaded / e.total * 100)}%`; files(); } }; x.onabort = done; x.onerror = () => fail('It didn\'t arrive. Is the black window still open? Try it again.');
      x.onload = async () => { let r = {}; try { r = JSON.parse(x.responseText); } catch { /* said below */ } if (!(r.item || r.arriving)) { fail(r.error ?? 'It didn\'t arrive. Try it again.'); return; } sending = sending.filter((y) => y !== s); if (r.arriving) arriving.push({ id: r.arriving, name: file.name, percent: null, error: null, done: null }); await load(); if (r.item) { added(r.item.id); draw(); } done(); };
      s.text = 'Reading it'; draw(); x.send(file);
    });
  }
  let queue = Promise.resolve();
  const take = (list) => { put('own-error', ''); for (const file of list) { const s = { name: file.name, text: 'Waiting', bad: false, stop() {} }; sending.push(s); queue = queue.then(() => send(s, file)).catch(() => {}); } draw(); };
  $('own-file').onchange = (e) => { const list = [...e.target.files]; e.target.value = ''; take(list); };
  const holds = (e) => e.dataTransfer?.types.includes('Files'); const zone = document.querySelector('.own');
  zone.addEventListener('dragover', (e) => { if (holds(e)) $('own-drop').classList.add('over'); }); zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) $('own-drop').classList.remove('over'); }); zone.addEventListener('drop', (e) => { if (!holds(e)) return; e.preventDefault(); $('own-drop').classList.remove('over'); take(e.dataTransfer.files); });
  // A file dropped beside the box would open in place of this page.
  for (const n of ['dragover', 'drop']) window.addEventListener(n, (e) => { if (!holds(e)) return; e.preventDefault(); if (page === 'make' && ['topic', 'script'].includes(mode())) $('own-fold').open = true; }); // shows where to drop it
  $('own').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not([type=file])')) { e.preventDefault(); e.target.blur(); } }); // Enter here must not start the video
  $('over-title').oninput = $('over-words').oninput = () => { check(); preview(); };

  /* what app.js asks */
  let sent = null;
  window.ownFiles = {
    // A video that is changed: what your voice went over, and how.
    fill: (over, { title, script: file }) => { const { words, title: called, ...rest } = over; if (!item(rest.id)) { rest.id = null; for (const k of ['start', 'end']) delete rest[k]; } for (const k of Object.keys(kept.over)) delete kept.over[k]; Object.assign(kept.over, { id: null, captions: true, voiceLonger: 'freeze', videoLonger: 'play' }, rest); const typed = words !== undefined; const pickWords = document.querySelector(`input[name=own-words][value=${typed || !file ? 'type' : 'file'}]`); if (pickWords) pickWords.checked = true; $('over-words').value = words ?? ''; $('over-title').value = called ?? title ?? ''; if (file) { const i = [...document.querySelectorAll('input[name=script]')].find((x) => x.value === file); if (i) i.checked = true; } plan.sign = ''; draw(); },
    over: () => mode() === 'over',
    media: () => wanted(), count: () => (mode() === 'over' ? 0 : new Set(uses().map((u) => u.id)).size),
    // The line under Script at the top, for words typed here.
    words: () => { if (!typing()) return null; const n = $('over-words').value.trim().split(/\s+/).filter(Boolean).length; return n ? `${n} words of yours` : 'Type your words'; },
    body: () => { sent = { at: Date.now(), topic: mode() === 'topic' }; const media = wanted(); return { ...(media ? { media } : {}), ...(mode() === 'over' ? { face: 'off' } : {}), ...(typing() ? { script: undefined } : {}) }; },
    // How the monitor should look, or null when none of your files are in this video.
    look: () => {
      if (sent?.topic && state.lastJob?.done && state.lastJob.startedAt > sent.at - 5000) { delete kept.uses[TOPIC]; sent = null; pick = null; } // the next topic starts clean
      check(); arrange(); files(); scenes(); panel(); const over = mode() === 'over'; const media = wanted(); const base = { words: typing(), wait: Boolean(plan.waiting), problem: plan.problem, src: plan.key ? `/media/frame/${plan.key}/${window.lookPicker?.real(picked('theme')) ?? picked('theme')}/${picked('format')}/` : null };
      if (over) { const words = !typing() || ($('over-words').value.trim() && $('over-title').value.trim()); return { ...base, count: media ? FRAMES : 1, label: (i) => (media ? `Frame ${i + 1} of ${FRAMES}` : 'Sample frame'), seconds: media && plan.total ? plan.total : null, stop: !media || !words, note: !media ? 'Add the video your voice goes over.' : !words ? (plan.voice ? 'Type a title.' : 'Type the words and a title.') : '' }; }
      if (!media) return null; return mode() === 'topic' ? { ...base, count: media.items.length, label: (i) => `File ${i + 1} of ${media.items.length}, on a sample` } : base;
    },
  };
  load();
})();
