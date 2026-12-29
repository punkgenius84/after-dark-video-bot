// Spanish subtitles on a video's page: turn them on, read them beside the English, fix them,
// approve them. It uses the helpers of app.js. Every text goes in as text, never as HTML.
(() => {
  const JOBS = ['Getting the Spanish translator', 'Writing the Spanish subtitles', 'Sending the Spanish to YouTube']; const WAY = { pc: 'The translator on this PC', gemini: 'Gemini' };
  const busyWith = (v) => (state?.job && JOBS.includes(state.job.kind) && (!state.job.video || state.job.video === v.id) ? state.job : null);

  function panel(v) {
    if (['making', 'waiting', 'failed'].includes(v.status)) return null; const base = `/videos/${encodeURIComponent(v.id)}/spanish`; const root = el('details', { className: 'panel spanish' }); const head = el('summary', {}, el('h2', { textContent: 'Spanish subtitles' }), el('span', { className: 'hint' })); const body = el('div'); const error = alarm(); root.append(head, body, error); const word = head.lastChild; let now = null; let fields = null; let line = Promise.resolve(); let told = '';
    const run = async (work) => { error.textContent = ''; try { return await work(); } catch (e) { error.textContent = e.message; return null; } };
    const load = () => run(async () => { now = await api(base); draw(); });
    const start = (work) => run(async () => { await work(); await refresh(); watch(); });
    // A job runs on its own, so look until it's over and then show what came of it.
    function watch() { const job = busyWith(v); if (!root.isConnected && now) return; if (job) { const text = `${job.step === 'Starting' ? job.kind : job.step}${job.percent ? ` ${job.percent}%` : ''}`; if (text !== told) { told = text; word.textContent = text; body.replaceChildren(el('p', { className: 'state', role: 'status', textContent: text })); } setTimeout(watch, 1000); return; } if (told) { told = ''; const last = state?.lastJob; load().then(() => { if (last?.error && JOBS.includes(last.kind)) error.textContent = last.error.replace(/^It stopped \(exit \d+\)\. /, ''); }); } }

    const way = (id, title, text, ready) => el('div', { className: 'way' }, el('h3', { textContent: title }), el('p', { textContent: text }), ready === false ? el('p', { className: 'hint' }, 'Needs your free key. ', el('a', { href: '#setup', textContent: 'Add it in Setup' })) : el('button', { type: 'button', textContent: now.way === id ? 'In use' : id === 'pc' && !now.pc ? `Get it, ${now.megabytes} MB` : 'Use this', disabled: now.way === id && (id !== 'pc' || now.pc), onclick: () => start(async () => { await api('/spanish/way', { way: id }); now = await api(base); draw(); }) }));
    const ways = () => el('div', { className: 'ways' }, way('gemini', 'Gemini', 'Better Spanish. The words of the video, its title and its description go to Google, which may use them to improve its products. It uses one or a few of your free requests.', now.gemini), way('pc', 'The translator on this PC', 'The one Firefox uses. Nothing is sent anywhere. People can follow it, but some lines come out stiff or odd, so there is more to fix.'));
    const change = () => el('details', { className: 'fold' }, el('summary', { textContent: now.way === 'off' ? 'Who writes them' : `Written by: ${WAY[now.way]}` }), ways(), now.way !== 'off' && el('button', { type: 'button', className: 'link', textContent: 'Turn Spanish subtitles off', onclick: () => start(async () => { await api('/spanish/way', { way: 'off' }); now = await api(base); draw(); }) }));
    const make = (text) => { let sure = false; return idle(el('button', { type: 'button', className: now.made ? 'quiet' : 'go', textContent: text, disabled: Boolean(state?.job), onclick: (e) => { if (now.made?.edited && !sure) { sure = true; e.target.textContent = 'Press again. Your changes will be lost'; return; } start(() => api(`${base}/make`, {})); } })); };

    // Every change is saved when you leave the field. One at a time, in order.
    const save = () => { line = line.then(() => run(async () => { if (!fields) return; now = await api(`${base}/save`, { seen: now.made.seen, lines: fields.lines.map((f) => f.input.value), title: fields.title.input.value, description: fields.description.input.value }); mark(); })); return line; };
    const notes = (list) => list.map((text) => el('p', { className: 'check-note', textContent: text }));
    function field(input, name) { input.setAttribute('aria-label', name); input.lang = 'es'; const box = el('div', { className: 'notes' }); input.onchange = save; return { input, box }; }
    const jump = (t) => { const film = document.querySelector('#detail .review video'); if (!film) return; film.currentTime = Math.max(0, t - 0.3); film.play().catch(() => {}); };
    function mark() {
      const { made } = now; const show = (f, list) => { f.box.replaceChildren(...notes(list)); f.row?.classList.toggle('off', list.length > 0); };
      made.lines.forEach((l, i) => { show(fields.lines[i], l.notes); if (l.slow) fields.lines[i].box.append(el('p', { className: 'hint', textContent: l.slow })); }); show(fields.title, made.title.notes); show(fields.description, made.description.notes);
      fields.count.textContent = made.toCheck ? `${made.toCheck === 1 ? 'One spot doesn\'t' : `${made.toCheck} spots don't`} match the English. ${made.toCheck === 1 ? 'It is' : 'They are'} marked below.` : 'Figures, money, names and web addresses match the English.'; fields.count.className = made.toCheck ? 'state todo' : 'good'; fields.only.parentNode.hidden = !made.toCheck; if (!made.toCheck) { fields.only.checked = false; fields.list.classList.remove('only'); }
      fields.finish.replaceChildren(...finish()); headline();
    }
    const sent = (made) => (made.sent?.problems ?? []).map((text) => el('p', { className: 'state todo', textContent: text }));
    function finish() {
      const { made } = now; const up = v.status === 'uploaded'; const send = async () => { await api(`${base}/send`, { seen: now.made.seen }); };
      if (made.stale) return [el('p', { className: 'state todo', textContent: 'The English changed after this was translated.' }), make('Translate it again')];
      if (made.onYouTube) return [el('p', { className: 'good', textContent: 'On YouTube: the subtitles, the title and the description.' }), el('p', { className: 'hint', textContent: 'YouTube can take a while to show them. If you change something here, you can approve and send it again.' })];
      if (made.approved) return up ? [...sent(made), idle(el('button', { type: 'button', className: 'go', disabled: Boolean(state?.job), textContent: made.sent?.seen === made.seen ? 'Send the rest again' : 'Send the Spanish to YouTube', onclick: () => start(send) })), el('p', { className: 'hint', textContent: 'The video and the English stay as they are.' })] : [el('p', { className: 'good', textContent: 'Approved. It goes to YouTube together with the video.' })];
      const ok = el('input', { type: 'checkbox' }); const b = el('button', { type: 'button', className: 'go', textContent: up ? 'Approve and send to YouTube' : 'Approve the Spanish', disabled: Boolean(made.tooLong), onclick: () => run(async () => { await line; if (error.textContent) return; now = await api(`${base}/approve`, { seen: now.made.seen, anyway: ok.checked }); mark(); if (up) await start(send); }) });
      return [made.tooLong && el('p', { className: 'bad', textContent: made.tooLong }), made.toCheck ? el('label', { className: 'check' }, ok, `I read the marked ${made.toCheck === 1 ? 'spot' : 'spots'}, and the Spanish is right`) : null, b, el('p', { className: 'hint', textContent: up ? 'It adds Spanish subtitles, a Spanish title and a Spanish description. The video and the English stay as they are.' : 'Nothing goes up now. Without this, the video goes up in English only.' })].filter(Boolean);
    }
    function headline() { const m = now.made; word.textContent = now.way === 'off' && !m ? 'Off' : !m ? 'Not written yet' : m.onYouTube ? 'On YouTube' : m.stale ? 'The English changed' : m.approved ? 'Approved' : m.toCheck ? `Read it, ${m.toCheck} to check` : 'Ready for you to read'; }
    function editor() {
      const { made } = now; const area = (text, rows) => el('textarea', { value: text, rows, spellcheck: true }); const only = el('input', { type: 'checkbox', onchange: () => list.classList.toggle('only', only.checked) }); fields = { only, count: el('p'), finish: el('div', { className: 'es-finish' }) };
      const row = (l, i) => { const f = field(area(l.es, Math.max(1, Math.ceil(l.es.length / 46))), `Spanish for: ${l.en}`); const at = el('button', { type: 'button', className: 'spot-at', textContent: clock(l.start), onclick: () => jump(l.start) }); at.setAttribute('aria-label', `Play from ${clock(l.start)}`); f.row = el('li', {}, at, el('p', { textContent: l.en }), el('div', {}, f.input, f.box)); f.input.onfocus = () => { f.row.classList.add('on'); }; f.input.onblur = () => { f.row.classList.remove('on'); }; fields.lines[i] = f; return f.row; };
      fields.lines = []; const list = el('ol', { className: 'es-lines' }, ...made.lines.map(row)); fields.list = list; const title = field(area(made.title.es, 2), 'Spanish title'); const description = field(area(made.description.es, 12), 'Spanish description'); Object.assign(fields, { title, description });
      return [el('p', {}, 'This is a machine translation', el('span', { className: 'hint', textContent: ` by ${made.by}, ${new Date(made.at).toLocaleString()}` }), '. Read it, or let somebody who speaks Spanish read it, before you approve it.'), fields.count, el('label', { className: 'check' }, only, 'Show only the marked ones'), list,
        el('div', { className: 'es-text' }, el('div', {}, el('h3', { textContent: 'Spanish title' }), el('p', { className: 'hint', textContent: made.title.en }), title.input, title.box), el('div', {}, el('h3', { textContent: 'Spanish description' }), description.input, description.box)), fields.finish,
        el('div', { className: 'row' }, el('a', { href: `/files/${encodeURIComponent(v.id)}/captions.es.srt`, target: '_blank', rel: 'noreferrer', textContent: 'Read the subtitle file' }), !made.stale && now.way !== 'off' && make('Translate it again')), change()];
    }
    function draw() {
      fields = null; if (now.problem) { root.hidden = true; return; } headline(); if (now.made && !root.dataset.seen) { root.dataset.seen = 'yes'; root.open = !now.made.onYouTube && !now.made.approved; }
      if (now.made) { body.replaceChildren(...editor().filter(Boolean)); mark(); return; }
      body.replaceChildren(...(now.way === 'off' ? [el('p', { textContent: 'The bot can write Spanish subtitles for your videos, with a Spanish title and description. You read them, fix what you like and approve them. Then they go to YouTube with the video. It\'s a machine translation, and both ways are free.' }), ways()] : now.way === 'pc' && !now.pc ? [el('p', { textContent: 'The translator isn\'t on this PC yet.' }), ways()] : [el('p', { textContent: `${WAY[now.way]} writes them from the words of this video. That takes ${now.way === 'pc' ? 'a few seconds' : 'up to a minute'}. New videos get them by themselves.` }), make('Write the Spanish subtitles'), change()]));
    }
    load().then(() => { if (busyWith(v)) watch(); }); return root;
  }
  window.spanish = { panel };
})();
