// The Trends page: what people watch on your topics, as cards you can turn into a video with one
// press. It shares $, el, api, put, go, state, refresh and page with app.js, which loads first.
// Titles from YouTube go in as text, never as HTML, and its pictures only show as links to the video.
(() => {
  let t = null; let looking = false; let sending = false; let tried = 0; let named = 0; let asked = false; let next = null; let soon = null;
  const picks = new Set(); const edits = new Map(); const shown = new Map(); // what you picked, what you changed on a card, and the cards on the page
  const GONE = 'The bot isn\'t running. Open EZSetup.bat again, then reload this page.'; const said = (error) => (error instanceof TypeError ? GONE : error.message);
  const thousands = (n) => n.toLocaleString('en-US'); const some = (n, one, many = `${one}s`) => `${thousands(n)} ${n === 1 ? one : many}`;
  const dayOf = (at) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); const hourOf = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const since = (at) => { const m = Math.floor((Date.now() - at) / 60000); return m < 1 ? 'just now' : m < 60 ? `${some(m, 'minute')} ago` : m < 2880 ? `${some(Math.floor(m / 60), 'hour')} ago` : `${Math.floor(m / 1440)} days ago`; };
  const facts = (v) => [v.channel, `${thousands(v.views)} views`, v.subscribers === null ? 'subscribers not known' : `${thousands(v.subscribers)} subscribers`, `posted ${dayOf(v.posted)}`].join(', ');
  const watchAt = (v) => `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`; const FIRST = 4; let all = false; // how many rows show before you ask for the rest
  const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });

  /* making one */
  const busyNow = () => (state?.job ? `The bot is busy: ${state.job.title ? `"${state.job.title}", ` : ''}${progress(state.job)}. It does one thing at a time, so press this again when that is done.` : '');
  async function make(body, say) {
    say(''); if (sending) { say('It\'s starting already. Give it a moment.'); return; } await refresh(); if (busyNow()) { say(busyNow()); return; } if (t?.make && !t.make.ok) { say(t.make.why); return; }
    sending = true; draw(); try { await api('/trends/make', body); await refresh(); } catch (error) { say(said(error)); } finally { sending = false; draw(); }
  }
  // What is set on the right of the page goes for every video made here. "The bot picks" leaves the look to the trend.
  function set() { const { theme, ...rest } = choices(); return { ...rest, length: picked('length'), ...(theme && theme !== window.lookPicker?.auto.id ? { theme } : {}) }; }
  // What you changed on one card counts before that.
  function wanted(r) {
    const e = edits.get(r.key); const body = {}; if (!e) return body; if (e.take === 'own') body.take = e.own.trim(); else if (e.take !== 'auto') body.take = e.take;
    for (const k of ['length', 'format', 'theme']) if (e[k]) body[k] = e[k]; if (e.format && !e.length && e.format !== picked('format')) body.length = composer.length?.[e.format] ?? USUAL[e.format]; const pages = e.sources.split('\n').map((s) => s.trim()).filter(Boolean); if (pages.length) body.sources = pages; return body;
  }
  function makeRow(r) {
    const say = (text) => { put_(shown.get(r.key)?.node.querySelector('.error'), text); }; const e = edits.get(r.key);
    if (e?.take === 'own' && !e.own.trim()) { e.open = true; draw(); say('Type what you want to say, or pick one of the ideas.'); shown.get(r.key).node.querySelector('textarea').focus(); return; } make({ key: r.key, ...set(), ...wanted(r) }, say);
  }
  const put_ = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };

  /* one card */
  const edit = (r) => { if (!edits.has(r.key)) edits.set(r.key, { open: false, take: 'auto', own: '', length: null, format: null, theme: null, sources: '' }); return edits.get(r.key); };
  const touched_ = (r) => Object.keys(wanted(r)).length > 0; const USUAL = { short: '60s', wide: '3min' }; const formatOf = (e) => e.format ?? picked('format') ?? 'wide'; const mine_ = () => { const now = picked('theme'); return now && now !== window.lookPicker?.auto.id ? now : null; }; const themeOf = (r, e) => e?.theme ?? mine_() ?? r.look ?? state?.settings.theme;
  function picture(v) {
    const a = el('a', { className: 'shot', href: watchAt(v), target: '_blank', rel: 'noreferrer', title: 'Watch it on YouTube' }); a.setAttribute('aria-label', `Watch on YouTube: ${v.title}`);
    if (/^https:\/\/i\.ytimg\.com\//.test(v.thumb ?? '')) a.append(el('img', { src: v.thumb, alt: '', loading: 'lazy', onerror: (e) => { e.target.replaceWith(el('span', { textContent: 'Watch it on YouTube' })); } })); else a.append(el('span', { textContent: 'Watch it on YouTube' })); if (v.seconds) a.append(el('time', { textContent: clock(v.seconds) })); return a;
  }
  const energy = (s) => el('span', { className: `tag energy ${['calm', 'steady', 'high'].includes(s.energy) ? s.energy : ''}` }, el('i'), el('i'), el('i'), el('span', { textContent: s.words }));
  const lookTag = (id) => { const l = window.lookPicker?.find(id); return l && el('span', { className: 'tag' }, window.lookPicker.swatch(l), el('span', { textContent: `${l.name} look` })); };
  const choose = (r, what, list, now, set) => { const box = el('div', { className: 'chips' }, ...list.map(([value, text]) => { const input = el('input', { type: 'radio', name: `${what}-${r.key}`, value, checked: value === now, onchange: () => { set(value); draw(); } }); input.dataset.f = `${what}-${value}`; return el('label', {}, input, el('span', { textContent: text })); })); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', { length: 'Length', format: 'Shape' }[what]); return el('div', { className: 'set' }, el('span', { className: 'label', textContent: { length: 'Length', format: 'Shape' }[what] }), box); };
  function change(r, e) {
    const takes = [...new Set([...(r.takes ?? []), ...(['auto', 'own'].includes(e.take) ? [] : [e.take])])] /* the idea you picked stays when new ones come with the name */; const own = el('textarea', { rows: 2, maxLength: 2000, value: e.own, hidden: e.take !== 'own', placeholder: 'Your opinion, prediction or numbers. They go in the way you type them.', oninput: () => { e.own = own.value; } }); own.dataset.f = 'own'; own.setAttribute('aria-label', 'What you say about it');
    const option = (value, text) => { const input = el('input', { type: 'radio', name: `take-${r.key}`, value, checked: e.take === value, onchange: () => { e.take = value; own.hidden = value !== 'own'; if (value === 'own') own.focus(); } }); input.dataset.f = `take-${value}`; return el('label', {}, input, el('span', { textContent: text })); };
    const pages = el('textarea', { rows: 2, value: e.sources, placeholder: 'Leave blank and I\'ll find them', oninput: () => { e.sources = pages.value; } }); pages.dataset.f = 'pages'; const format = formatOf(e); const theme = themeOf(r, e); const l = window.lookPicker?.find(theme);
    const look = button('', () => window.lookPicker.open({ chosen: theme, format, from: () => shown.get(r.key)?.node.querySelector('.look-button'), onUse: (id) => { e.theme = id; draw(); } }), 'look-button'); look.dataset.f = 'look'; if (l) look.append(window.lookPicker.swatch(l), el('span', { textContent: l.name }), el('em', { textContent: 'See all looks' }));
    const list = el('div', { className: 'takes' }, option('auto', 'Whatever the facts show best'), ...takes.map((x) => option(x, x)), option('own', 'My own words'), own); list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', 'What the video says about it');
    return el('div', { className: 'trend-change', id: `change-${r.key}` }, el('div', {}, el('p', { className: 'label', textContent: 'What the video says about it' }), list), el('div', {},
      el('div', { className: 'sets' }, choose(r, 'length', state.lengths[format].map((x) => [x.id, x.name]), e.length ?? (format === picked('format') ? picked('length') : composer.length?.[format] ?? USUAL[format]), (v) => { e.length = v; }), choose(r, 'format', [['wide', 'Wide'], ['short', 'Short']], format, (v) => { e.format = v === picked('format') ? null : v; e.length = null; }), l && el('div', { className: 'set' }, el('span', { className: 'label', textContent: 'Look' }), look)),
      el('label', { className: 'field' }, 'Fact pages to add, one per line', pages)));
  }
  function behind(r) {
    return el('div', { className: 'behind' }, el('p', { className: 'label', textContent: r.count === 1 ? 'The video behind it' : `The ${r.count} videos behind it` }), el('ul', { className: 'proof' }, ...r.examples.map((v) => el('li', {}, el('a', { href: watchAt(v), target: '_blank', rel: 'noreferrer', textContent: v.title }), el('span', { textContent: facts(v) }))), r.count > r.examples.length && el('li', { className: 'hint', textContent: `And ${r.count - r.examples.length} more on this.` })));
  }
  function card(r) {
    const e = edits.get(r.key); const isOpen = Boolean(e?.open); const [v] = r.examples; const mine = r.made && state?.videos.find((x) => x.title === r.made.title)?.id; const go_ = button(r.made?.at ? 'Make another' : 'Make this video', () => makeRow(r), 'make-it'); go_.dataset.f = 'make'; go_.setAttribute('aria-label', `${go_.textContent}: ${r.subject}`); go_.disabled = sending;
    const flip = button(isOpen ? 'Close' : 'Change it first', () => { edit(r).open = !isOpen; draw(); }, 'link'); flip.dataset.f = 'flip'; flip.setAttribute('aria-expanded', String(isOpen)); flip.setAttribute('aria-controls', `change-${r.key}`); const alert_ = el('p', { className: 'error' }); alert_.setAttribute('role', 'alert');
    const doing = el('div', { className: 'trend-do' }, go_, flip, !isOpen && e && touched_(r) && el('span', { className: 'hint', textContent: 'Your changes are kept.' }));
    return el('li', { className: `trend${r.made ? ' covered' : ''}${isOpen ? ' open' : ''}` }, picture(v), el('div', { className: 'trend-say' }, el('h2', { textContent: r.subject }), el('p', { className: 'why', textContent: r.why }), el('p', { className: 'from', title: v.title, textContent: `${v.title}, by ${v.channel}` }),
      el('div', { className: 'tags-row' }, r.off && el('span', { className: 'tag off', textContent: (r.fits ?? 3) < 2 ? 'Not about your channel' : 'Not much to tell' }), r.style?.words && energy(r.style), lookTag(themeOf(r, e))),
      r.made && el('p', { className: r.made.at ? 'made' : 'made later' }, r.made.at ? `You made one on this on ${dayOf(r.made.at)}: ` : 'On your list for later: ', mine ? el('a', { href: `#video/${encodeURIComponent(mine)}`, textContent: r.made.title }) : r.made.title)),
      isOpen && change(r, e), doing, alert_, isOpen && behind(r));
  }
  const isOpenNow = (e) => Boolean(e?.open);
  // A card is drawn again only when something on it changed, and your place on it is kept.
  function list(rows, rest) {
    const box = $('trends-list'); const at = document.activeElement; const spot = box.contains(at) ? [at.closest('li')?.dataset.key, at.dataset.f] : null; const keys = new Set(rows.map((r) => r.key)); for (const k of shown.keys()) if (!keys.has(k)) shown.delete(k);
    const nodes = rows.map((r) => { const e = edits.get(r.key); const sign = JSON.stringify([r, sending, state?.videos.length, e && [e.open, e.length, e.format, e.theme, !e.open && touched_(r)], picked('format'), isOpenNow(e) && picked('length'), themeOf(r, e), window.lookPicker?.mark(themeOf(r, e))]); const old = shown.get(r.key); if (old?.sign === sign) return old.node; const node = card(r); node.dataset.key = r.key; if (old) put_(node.querySelector('.error'), old.node.querySelector('.error').textContent); shown.set(r.key, { sign, node }); return node; });
    const all = [...nodes, ...rest]; if (all.length !== box.children.length || all.some((n, i) => n !== box.children[i])) box.replaceChildren(...all);
    if (spot?.[0] && !box.contains(document.activeElement)) (at.isConnected ? at : [...shown.get(spot[0])?.node.querySelectorAll('[data-f]') ?? []].find((n) => n.dataset.f === spot[1]))?.focus({ preventScroll: true });
  }

  /* the page */
  const keep = new Map(); const once = (box, sign, build) => { const s = JSON.stringify(sign); if (keep.get(box) === s) return; keep.set(box, s); const n = [...box.children].indexOf(document.activeElement?.closest?.(`#${box.id} > *`)); box.replaceChildren(...build()); if (n >= 0) (box.children[Math.min(n, box.children.length - 1)]?.matches('button') ? box.children[Math.min(n, box.children.length - 1)] : box.children[Math.min(n, box.children.length - 1)]?.querySelector('button'))?.focus(); };
  const pickChip = (name) => { const b = button(name, () => { if (picks.has(name)) picks.delete(name); else if (picks.size < (t.max ?? 8)) picks.add(name); draw(); }, 'pick'); b.setAttribute('aria-pressed', String(picks.has(name))); return b; };
  function firstTime() {
    const known = [t.suggest?.topics?.length && { group: t.suggest.from === 'videos' ? 'From your videos' : 'From your channel', topics: t.suggest.topics }, ...(t.starters ?? [])].filter(Boolean); const listed = new Set(known.flatMap((g) => g.topics)); const typed = [...picks].filter((p) => !listed.has(p)); if (typed.length) known.unshift({ group: 'Yours', topics: typed });
    const box = $('trends-starters'); const sign = JSON.stringify(known); if (keep.get(box) !== sign) { keep.set(box, sign); box.replaceChildren(...known.map((g) => { const chips = el('div', { className: 'picks' }, ...g.topics.map(pickChip)); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', g.group); return el('div', { className: 'starter' }, el('h3', { textContent: g.group }), chips); })); }
    for (const b of box.querySelectorAll('.pick')) b.setAttribute('aria-pressed', String(picks.has(b.textContent))); $('trends-show').disabled = !picks.size || looking; put('trends-show', t.problem?.setup ? 'Keep these topics' : 'Show me what\'s trending'); put('trends-count', picks.size ? `${picks.size} of ${t.max ?? 8} picked. You can change them any time.` : `Pick up to ${t.max ?? 8}.`);
  }
  function draw() {
    if (!t) return; const n = t.topics.length; const working = looking || t.busy || Boolean(t.stage); const stage = t.stage ?? (working ? 'asking' : null); const quota = !t.left && !t.problem;
    put('trends-note', { asking: 'Asking YouTube. This can take a minute.', naming: `${t.rows.length ? 'Better names are on their way' : 'Naming the subjects'}${t.pending ? `, ${t.pending} to go` : ''}.${t.rows.length ? ' You can use the list already.' : ''}`, watching: 'Watching for pace and style.' }[stage] ?? ''); put('trends-ago', !working && n && t.looked ? `Looked ${since(t.looked)}` : ''); $('trends-note').classList.toggle('working', working);
    const look_ = $('trends-look'); look_.hidden = !n; look_.textContent = t.looked ? 'Look again' : 'Look now'; look_.disabled = working || !t.left || Boolean(t.problem?.setup);
    put('trends-problem-text', [t.problem?.setup && !t.rows.length ? `${/signed in/.test(t.problem.text) ? t.problem.text : 'This list comes from YouTube, so connect YouTube first. It\'s free, and it takes about ten minutes once.'}${t.make?.setup ? ' It also needs the free Gemini key.' : ''} Your topics are kept until then.` : t.problem?.text, quota && `Today's YouTube searches are used up. They start over at ${hourOf(t.resets)}. ${t.rows.length ? 'You can still make a video from this list.' : ''}`, ...(t.notes ?? [])].filter(Boolean).join(' ')); $('trends-problem').hidden = !$('trends-problem-text').textContent; $('trends-fix').hidden = !t.problem?.setup; const none_ = Boolean(t.problem?.setup && !t.rows.length); $('by-itself').hidden = none_;
    $('trends-first').hidden = n > 0; if (!n) firstTime(); $('trends-add').hidden = !n;
    if (!state?.job) for (const p of $('trends-list').querySelectorAll('.error')) if (/^The bot is busy/.test(p.textContent)) p.textContent = ''; // that is over
    // The one big button.
    if (!state?.job && /^The bot is busy/.test($('ride-stop').dataset.said)) delete $('ride-stop').dataset.said;
    const best = t.rows.find((r) => r.key === t.pick); const none = t.rows.length > 0 && !best && t.fresh; const stop = t.make && !t.make.ok; $('trends-ride').hidden = !n || Boolean(t.problem?.setup && !t.rows.length); $('trends-pick').disabled = sending || (working && !(stage === 'naming' && t.rows.length)) || none || Boolean(stop) || Boolean(state?.job); $('ride-said').hidden = $('trends-ride').hidden; $('trends-pick').textContent = sending ? 'Starting' : 'Pick one and make it';
    put('ride-next', stop ? '' : making() ? `Making now: ${state.job.title}` : best ? `Next up: ${best.subject}` : none ? (t.rows.some((r) => !r.made) ? 'Nothing left here fits your channel. Look again later, or try a topic of two or three words.' : 'You have made one on everything here. Look again later, or add a topic.') : ''); $('ride-stop').hidden = !stop && !$('ride-stop').dataset.said; put('ride-why', stop ? t.make.why : $('ride-stop').dataset.said ?? ''); $('ride-fix').hidden = !(stop && t.make.setup); $('ride-fix').href = `#setup/${state?.voices.length ? 'writer' : 'free'}`;
    once($('trends-topics'), t.topics, () => t.topics.map((name) => { const x = button('\u00D7', () => topics({ remove: name })); x.setAttribute('aria-label', `Remove ${name}`); return el('li', {}, el('span', { textContent: name }), x); }));
    const ideas = n && n < (t.max ?? 8) ? (t.suggest?.topics ?? []).slice(0, 5) : []; once($('trends-suggest'), ideas, () => ideas.map((name) => button(`+ ${name}`, () => topics({ add: name }), 'plus'))); $('trends-auto').hidden = !(n && t.auto);
    const tight = (t.narrow ?? [])[0]; $('trends-narrow').hidden = !tight; if (tight) once($('trends-narrow'), tight, () => [el('span', { textContent: `"${tight.topic}" reads like one video's title, so it finds that same video over and over. ${tight.instead.length ? 'Use a wider topic in its place:' : 'Try two or three words in its place.'} ` }), ...tight.instead.map((w) => button(w, () => topics({ set: t.topics.map((x) => (x === tight.topic ? w : x)) }), 'plus'))]);
    $('trends-stages').hidden = !working || stage === 'watching' || (stage === 'naming' && t.rows.length > 0) || !n; if (working) once($('trends-stages'), [stage, t.pending], () => [['asking', 'Asking YouTube'], ['naming', 'Naming the subjects'], ['done', 'Your list']].map(([k, text], i, all) => { const now = all.findIndex(([x]) => x === stage); return el('li', { className: i < now ? 'done' : i === now ? 'now' : '' }, el('i'), el('span', { textContent: k === 'naming' && t.pending ? `${text}, ${t.pending} to go` : text })); }));
    const rows = [...t.rows]; if (picked('trend-sort') === 'small') rows.sort((a, b) => (a.examples[0].subscribers ?? Infinity) - (b.examples[0].subscribers ?? Infinity) || 0); rows.sort((a, b) => Boolean(a.made?.at) - Boolean(b.made?.at) || Boolean(a.off) - Boolean(b.off)); const many = rows.length; const openRow = rows.findIndex((r) => edits.get(r.key)?.open); if (!all) rows.splice(Math.max(FIRST, openRow + 1)); $('trends-all').hidden = many <= FIRST; $('trends-all').textContent = all ? 'Show fewer' : `Show all ${many}`; $('trends-bar').hidden = rows.length < 2 && !t.hidden?.language; $('trends-bar').firstElementChild.hidden = rows.length < 2;
    put('trends-hidden', t.hidden?.language ? `${some(t.hidden.language, 'video')} in another language ${t.hidden.language === 1 ? 'was' : 'were'} left out.` : '');
    const line = (text) => el('li', { className: 'none', textContent: text }); const rest = [];
    if (n && !rows.length) { if (working) for (let i = 0; i < 4; i += 1) { const g = el('li', { className: 'ghost' }, el('i'), el('div', {}, el('b'), el('b'), el('b'))); g.setAttribute('aria-hidden', 'true'); rest.push(g); } else if (t.looked) rest.push(line('Nothing with 2,000 views or more came up on these topics in the last 7 days. Try a wider topic, like "home security" in place of "door lock brands".')); else if (!t.problem && t.left) rest.push(line('Press Look now to see what people watch on your topics.')); }
    if (rows.length && t.empty.length) rest.push(line(`Nothing with 2,000 views or more this week on: ${t.empty.join(', ')}`)); if (t.later && !working) rest.push(line(t.later)); if (t.looked && t.waiting.length && !working) rest.push(line(`Not looked at yet: ${t.waiting.join(', ')}`));
    const box = $('trends-list'); const same = JSON.stringify([rows.length ? 1 : 0, rest.map((x) => x.outerHTML)]); if (keep.get(box) === same && draw.rest) list(rows, draw.rest); else { keep.set(box, same); draw.rest = rest; list(rows, rest); }
    $('trends-google').hidden = !t.google?.terms.length; if (t.google?.terms.length) { put('trends-google-note', 'These share a word with your topics. Press one to use it as your idea.'); once($('trends-terms'), t.google.terms, () => t.google.terms.map((g) => button(g.size ? `${g.term}, ${g.size} searches` : g.term, () => { $('idea-subject').value = g.term; $('idea-subject').focus(); }))); }
    put('by-day-state', t.daily ? (t.autoDraft ? 'On, with one draft a day' : 'On, it fills the list') : 'Off'); $('trends-daily').checked = t.daily; $('trends-draft').checked = Boolean(t.autoDraft); const rounds = n ? Math.floor(t.left / n) : 0;
    put('trends-gemini', t.watch ? 'When you press Make, Google\'s Gemini watches the public video for its pace and style only. The titles and that link go to Google.' : 'If your writer is Gemini, the titles go to Google so it can name the subjects and match the feel. The videos themselves aren\'t watched.');
    put('trends-left', `${t.left} of ${t.of} YouTube searches left today${n ? `, enough for ${rounds} more look${rounds === 1 ? '' : 's'} at your ${n === 1 ? 'topic' : `${n} topics`}` : ''}. They start over at ${hourOf(t.resets)}.${t.ratios ? ' "Times its subscribers" is worked out by this bot, not by YouTube.' : ''}`); $('idea-form').querySelector('button').disabled = sending;
  }

  /* asking */
  async function look(body) {
    if (looking || !t) return; const first = !t.rows.length; looking = true; if (body.names) named = Date.now(); else tried = named = Date.now(); t = { ...t, problem: null, notes: [], stage: body.names ? 'naming' : 'asking' }; draw();
    // Which stage it is at comes from the agent, while the look itself is still on its way.
    const peek = async () => { try { const now = await api('/trends'); if (looking) { t = first ? { ...now, notes: [], problem: null, stage: now.stage ?? t.stage } : { ...t, stage: now.stage ?? t.stage, pending: now.pending }; draw(); } } catch { /* the answer below says what is wrong */ } if (looking) next = setTimeout(peek, 1200); }; clearTimeout(next); next = setTimeout(peek, 700);
    try { t = await api('/trends/look', body); } catch (error) { t = { ...t, stage: null, busy: false, problem: { text: said(error) } }; } looking = false; clearTimeout(next); draw(); again(300);
  }
  // Names come in by themselves while they are on their way. A late answer may still come after that, so it looks now and then for five minutes.
  function again(ms = 1500) { clearTimeout(next); const soon_ = t.busy || t.stage; if (soon_ || (t.later && Date.now() - named < 300000)) next = setTimeout(() => { if (onTrends()) window.openTrends(); }, soon_ ? ms : 20000); else if (!named) auto(); }
  // Opening the page is enough to get a list. Not twice in ten minutes, in case something is wrong.
  async function auto() {
    if (!onTrends() || !t || looking || t.busy || t.stage || t.problem) return;
    if (!t.topics.length) { if (asked) return; asked = true; try { const got = await api('/trends/suggest', {}); if (t.topics.length) return; t = { ...got, notes: [], problem: null }; draw(); if (t.topics.length) auto(); } catch { /* the choices on the page do without it */ } return; }
    if (!t.fresh) { if (t.left && Date.now() - tried > 600000) look({}); return; }
    if (t.make?.ok && t.rows.some((x) => x.by === 'title') && Date.now() - named > 600000) look({ names: true }); // the writer came later, or didn't answer last time
  }
  async function topics(body, where = 'trends-add-error') {
    put(where, ''); clearTimeout(soon); try { const { problem, notes } = t; t = { ...await api('/trends/topics', body), notes, problem }; draw(); if (!body.remove) { tried = 0; soon = setTimeout(auto, body.set ? 0 : 1500); } return true; } catch (error) { put(where, said(error)); draw(); return false; }
  }
  window.openTrends = async () => {
    const old = t; clearTimeout(next); readOwner();
    try { const got = await api('/trends'); if (looking) return; if (old && old.looked === got.looked && Date.now() - tried < 600000) { got.notes = old.notes; got.problem ??= old.problem?.text === GONE ? null : old.problem; } t = got; } catch (error) { if (t) { t = { ...t, problem: { text: said(error) } }; draw(); } else { put('trends-problem-text', said(error)); $('trends-problem').hidden = false; $('trends-fix').hidden = true; } return; }
    draw(); auto(); if (!looking) again();
  };

  /* what the owner told the writer */
  let mine = null; const lines = (text) => text.split('\n').map((x) => x.trim()).filter(Boolean);
  function showOwner(fill) {
    if (!mine) return; const has = [mine.about && 'what it\'s about', mine.views.length && some(mine.views.length, 'view'), mine.talk && 'how you talk'].filter(Boolean); put('owner-state', has.length ? `Saved: ${has.join(', ')}` : 'Blank, so scripts are written for anybody.');
    if (fill) { $('owner-about').value = mine.about; $('owner-views').value = mine.views.join('\n'); $('owner-talk').value = mine.talk; }
  }
  async function readOwner() { if (mine) return; try { mine = await api('/trends/owner'); showOwner(true); } catch { /* the page works without it */ } }
  $('owner-form').onsubmit = async (e) => {
    e.preventDefault(); put('owner-error', ''); put('owner-said', '');
    try { mine = await api('/trends/owner', { about: $('owner-about').value, views: lines($('owner-views').value), talk: $('owner-talk').value }); showOwner(true); const again = mine.moved && t?.rows.length > 0; put('owner-said', again ? 'Saved. Your list gets sorted again now.' : 'Saved. Every new script uses it.'); if (again) { if (looking || t.busy || t.stage) named = 0; else look({ names: true }); } } catch (error) { put('owner-error', said(error)); }
  };
  window.openTrends.draw = draw;
  $('trends-look').onclick = () => look({ again: true }); $('trends-bar').onchange = draw;
  $('trends-all').onclick = () => { all = !all; draw(); };
  $('trends-pick').onclick = () => make(set(), (text) => { $('ride-stop').dataset.said = text; if (!text) delete $('ride-stop').dataset.said; draw(); });
  $('trends-add').onsubmit = async (e) => { e.preventDefault(); if (t && await topics({ add: $('trends-topic').value })) $('trends-topic').value = ''; };
  $('first-add').onsubmit = (e) => { e.preventDefault(); const name = $('first-topic').value.replace(/\s+/g, ' ').trim(); if (!t || !name || picks.size >= (t.max ?? 8)) return; picks.add(name); $('first-topic').value = ''; draw(); };
  $('trends-show').onclick = () => topics({ set: [...picks] });
  $('idea-form').onsubmit = (e) => { e.preventDefault(); const subject = $('idea-subject').value.trim(); const say = (text) => put('idea-error', text); if (!subject) { say('Type a few words about your idea first.'); return; } make({ subject, ...set() }, (text) => { say(text); $('idea-fix').hidden = !(text && t?.make?.setup); $('idea-fix').firstChild.href = `#setup/${state?.voices.length ? 'writer' : 'free'}`; }); };
  const daily = (id, what) => { $(id).onchange = async () => { put('trends-daily-error', ''); try { const { problem, notes } = t; t = { ...await api('/trends/daily', { [what]: $(id).checked }), notes, problem }; } catch (error) { put('trends-daily-error', said(error)); } draw(); }; }; daily('trends-daily', 'on'); daily('trends-draft', 'draft');
  if (onTrends()) window.openTrends();
})();
