// The YouTube channels you're signed in to: the list in Setup, and the pick before you approve a
// video. With one channel nothing of this shows but its name.
(() => {
  const all = () => state?.channels ?? []; const many = () => all().length > 1; const name = (c) => c?.name || 'Your channel'; const byId = (id) => all().find((c) => c.id === id);
  const face = (c) => (c.picture ? el('img', { src: `/channel-picture/${encodeURIComponent(c.id)}`, alt: '', onerror: (e) => e.target.replaceWith(letter(c)) }) : letter(c)); const letter = (c) => { const i = el('i', { textContent: name(c).slice(0, 1).toUpperCase() }); i.setAttribute('aria-hidden', 'true'); return i; };
  const says = (c, more) => el('span', { className: 'chan-says' }, el('strong', { textContent: name(c) }), (c.handle || more) && el('small', { textContent: [c.handle, more].filter(Boolean).join(', ') }));

  /* Setup: all of it stands at the top, under Your channel */
  const line = (...parts) => el('p', { className: 'hint' }, ...parts); const site = (href, textContent) => el('a', { href, textContent, target: '_blank', rel: 'noreferrer' }); const strong = (textContent) => el('b', { textContent });
  const box = el('div', { id: 'channels' }); const note = el('p', { className: 'hint', id: 'channels-note' }); note.setAttribute('role', 'status'); const rows = el('ul', { className: 'chans' }); const wrong = el('p', { className: 'error', id: 'channels-error' }); wrong.setAttribute('role', 'alert');
  const add = el('button', { type: 'button', id: 'channel-add', textContent: 'Add another channel' }); const why = line('The main one is already picked when you make or approve a video, and you can change it there. Trends uses its sign-in.'); const wait = el('p', { className: 'holding', id: 'channels-wait' }); wait.setAttribute('role', 'status'); const keeps = el('p', { className: 'hint', id: 'channel-keeps', textContent: 'You keep the channel you have, and you don\'t sign out of it. Is the other one under the same Google account? Pick that account again on Google\'s page, and then the other channel.' });
  // The way out when Google only ever shows the first one. What is certain comes from Google's and YouTube's own pages.
  const file = el('input', { type: 'file', accept: '.json,application/json', id: 'other-file' }); const drop = el('label', { className: 'drop', id: 'other-drop' }, file, el('span', { textContent: 'Drop the new client_secret file here, or click to find it in Downloads' }));
  const other = el('details', { id: 'other-project' }, el('summary', { textContent: 'Google doesn\'t show my other channel' }),
    line('A Google project of the personal kind lets in only the account that made it. A second channel under the same Google account often has an account of its own, called a Brand Account, and then that project most likely keeps it out. A project in Testing can let it in. The price: Google ends those sign-ins after 7 days, so you sign in again every week.'),
    el('ol', { className: 'steps' },
      el('li', {}, site('https://console.cloud.google.com/projectcreate', 'Make a new Google project'), '. Any name works. Check that it\'s the one picked at the top of Google\'s pages from here on.'),
      el('li', {}, 'Press Enable on ', site('https://console.cloud.google.com/apis/library/youtube.googleapis.com', 'YouTube Data API v3'), ' and on ', site('https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com', 'YouTube Analytics API'), '.'),
      el('li', {}, 'Open ', site('https://console.cloud.google.com/auth/overview', 'Google Auth Platform'), ' and press ', strong('Get started'), '. Type a name and your email, and pick ', strong('External'), ', not personal use. Google\'s rules for apps are on that page too, for you to read and agree to.'),
      el('li', {}, 'Open ', site('https://console.cloud.google.com/auth/audience', 'Audience'), '. Under Test users, press ', strong('Add users'), ' and type the Google address you use for YouTube. Leave it on ', strong('Testing'), '.'),
      el('li', {}, 'Open ', site('https://console.cloud.google.com/auth/clients', 'Clients'), ', press ', strong('Create client'), ', pick ', strong('Desktop app'), ' and press ', strong('Download JSON'), '.'),
      el('li', {}, drop), el('li', {}, 'Press ', strong('Add another channel'), '. If Google says it hasn\'t checked this app, press ', strong('Continue'), ', since the app is yours. Then pick the other channel.')),
    line('Your first channel stays signed in the way it is. YouTube\'s rules do want one project for one app, so once the new one works, press ', strong('Sign in again'), ' under YouTube for your first channel too. It moves over, and then it also needs a new sign-in every week.'));
  const own = el('p', { className: 'label', id: 'own-for' }); let shown = null; // whose name, last line and answers are in the form
  box.append(rows, why, note, add, wait, wrong, keeps, other); const form = $('channel-form'); form.before(box); form.prepend(own);
  add.onclick = attempt('channels-error', () => api('/setup/sign-in', { add: true }));
  const take = attempt('channels-error', async (e) => { const [f] = e.dataTransfer?.files ?? e.target.files; if (e.target === file) file.value = ''; if (!f) return; const { kept } = await window.clientFile(f); note.textContent = kept ? 'The new file is in, and the channels you have stay signed in. Now press Add another channel.' : 'The file is in.'; });
  file.onchange = take; for (const e of ['dragover', 'dragleave', 'drop']) drop.addEventListener(e, (x) => { x.preventDefault(); drop.classList.toggle('over', e === 'dragover'); }); drop.addEventListener('drop', take);
  const quiet = (textContent, onclick) => { const b = el('button', { type: 'button', className: 'link', textContent, disabled: Boolean(state.job) }); b.dataset.idle = ''; b.onclick = onclick; return b; };
  const off = (c) => attempt('channels-error', async () => {
    if (!confirm(`Take ${name(c)} off?\n\nThis ends its sign-in and deletes its saved numbers from this PC. Its videos stay, here and on YouTube.\n\nIf another channel is under the same Google account, Google may end that sign-in too. The bot checks, and tells you if you need to sign in to it again.`)) return;
    const { ended, lost } = await api('/youtube-consent/remove', { id: c.id }); note.textContent = `${name(c)} is off this PC. ${lost.length ? `Google ended the sign-in of ${lost.join(' and ')} with it. Sign in again there.` : 'The others still work.'}${ended ? '' : ' Google didn\'t confirm that the sign-in ended. Remove it yourself at myaccount.google.com/permissions'}`;
  });
  // Puts one channel's own words in the form. What you typed and didn't save stays until you pick another.
  function fill(id) {
    const o = window.setupNow()?.own?.[id]; if (!o) return; shown = id; $('set-channel').value = o.channelName; $('set-end').value = o.endLine; for (const [n, v] of [['set-kids', o.madeForKids], ['set-paid', o.paidPromotion]]) for (const i of document.querySelectorAll(`input[name=${n}]`)) i.checked = typeof v === 'boolean' && i.value === (v ? 'yes' : 'no'); drawn = '';
  }
  let drawn = '';
  function setup() {
    const list = all(); const job = state.lastJob; const said = !state.job && job?.kind === 'Signing in to YouTube' && !job.error && !job.stopped ? job.said : null; if (said && setup.told !== job.startedAt) { setup.told = job.startedAt; note.textContent = said; if (/On your list already|is on your list already/i.test(said)) other.open = true; } const failed = !state.job && job?.kind === 'Signing in to YouTube' && job.add && job.error; if (failed && setup.failed !== job.startedAt) { setup.failed = job.startedAt; note.textContent = job.error; }
    const signing = state.job?.kind === 'Signing in to YouTube'; add.hidden = !list.length; keeps.hidden = wait.hidden = other.hidden = add.hidden; add.disabled = $('signin-again').disabled || signing; if (signing && state.job.add) put('channels-wait', 'Google\'s page is open in your browser. Pick your other channel there and come back.');
    if (many() ? !list.some((c) => c.id === shown) : shown) { const [first] = list; if (many()) fill((list.find((c) => c.main && c.id) ?? first).id); else { shown = null; if (first?.id) fill(first.id); shown = null; } }
    const now = JSON.stringify([list, Boolean(state.job), shown]); if (now === drawn) return; drawn = now; rows.hidden = why.hidden = own.hidden = !many(); box.hidden = !list.length; put('own-for', many() ? `For videos on ${name(byId(shown))}` : ''); put('signin-again', many() ? 'Sign in again to one of them' : 'Sign in again'); if ($('disconnect')) put('disconnect', many() ? 'Disconnect all of them from this PC' : 'Disconnect YouTube from this PC');
    rows.replaceChildren(...list.map((c) => { const edit = c.id && el('button', { type: 'button', className: 'link', textContent: c.id === shown ? 'Shown below' : 'Its name and last line', disabled: c.id === shown, onclick: () => { $('st-channel').dataset.user = 'open'; $('st-channel').removeAttribute('data-shut'); fill(c.id); setup(); $('set-channel').focus(); } }); return el('li', { className: [c.lost && 'lost', c.id === shown && 'on'].filter(Boolean).join(' ') }, face(c), says(c, c.lost ? 'needs you to sign in again' : ''), el('span', { className: 'chan-acts' }, c.main ? el('b', { textContent: 'Main' }) : c.id && quiet('Make it the main one', attempt('channels-error', () => api('/youtube-consent/main', { id: c.id }))), edit, c.id && quiet('Take it off', off(c)))); }));
  }

  /* Make and Week: which channel it is for. Nothing with one channel. */
  let wants = null; const known = () => all().filter((c) => c.id); const forNow = () => (many() ? (known().find((c) => c.id === wants) ?? known().find((c) => c.main) ?? known()[0])?.id : undefined);
  const chooser = (home, group, label, onPick) => () => {
    const now = many() ? JSON.stringify([known(), forNow()]) : ''; home.hidden = !now; if (home.dataset.now === now) return; home.dataset.now = now; if (!now) { home.replaceChildren(); return; }
    const chips = el('div', { className: 'chips' }, ...known().map((c) => el('label', {}, el('input', { type: 'radio', name: group, value: c.id, checked: c.id === forNow(), onchange: () => { wants = c.id; onPick(); } }), el('span', { textContent: name(c) })))); chips.setAttribute('role', 'radiogroup'); chips.setAttribute('aria-label', 'Which channel it is for'); home.replaceChildren(label, chips);
  };
  const row = el('div', { className: 'opt-row', id: 'row-channel', hidden: true }); $('opts').prepend(row); const onMake = chooser(row, 'for-channel', el('span', { className: 'opt-name', textContent: 'Channel' }), () => changed());
  const make = { draw: onMake, now: forNow, set: (id) => { wants = id ?? null; onMake(); }, week: (home, again) => chooser(home, 'week-channel', el('p', { className: 'label', textContent: 'Which channel' }), again) };

  const connected = () => { const [c] = all(); if (many()) { const lost = all().filter((x) => x.lost); return `${all().length} channels. ${lost.length ? `${lost.map(name).join(' and ')} ${lost.length > 1 ? 'need' : 'needs'} you to sign in again.` : 'Nothing uploads before you approve it.'}`; } return c?.lost ? `The sign-in${c.name ? ` of ${c.name}` : ''} has ended. Sign in again.` : `Connected${c?.name ? ` to ${c.name}` : ''}. Nothing uploads before you approve it.`; };

  /* approve and upload */
  // Nothing with one channel. With more: a pick that the button repeats, so the name is the last thing you read.
  function pick(form, go_, v = {}) {
    pick.said = new Set(); if (!many()) return null; const list = known(); const main = list.find((c) => c.id === v.madeFor) ?? list.find((c) => c.main) ?? list[0]; const group = el('div', { className: 'chan-pick' }, ...list.map((c) => el('label', {}, el('input', { type: 'radio', name: 'channel', value: c.id, checked: c === main, required: true }), el('span', {}, face(c), says(c, c.lost ? 'sign in again first' : '')))));
    group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', 'Which channel it goes to'); const other_ = el('p', { className: 'hint todo', hidden: true }); const label = (first) => {
      const f = first === true ? null : form(); const c = byId(f && new FormData(f).get('channel')) ?? main; go_.textContent = `Approve for ${name(c)}`; const made = byId(v.madeFor); other_.hidden = !made || made === c; if (made) other_.textContent = `This one was made for ${name(made)}, so its name and last line are in it.`;
      if (f) for (const [n, a] of [['kids', usual(c.id).madeForKids], ['paid', usual(c.id).paidPromotion]]) if (!pick.said?.has(n)) for (const i of f.querySelectorAll(`input[name=${n}]`)) i.checked = typeof a === 'boolean' && i.value === (a ? 'yes' : 'no'); // yours stay
    }; group.onchange = label; label(true); return el('div', {}, el('p', { className: 'label', textContent: 'Which channel it goes to' }), group, other_);
  }
  // The two usual answers of the channel a video goes to.
  const usual = (id) => state.settings.own?.[id] ?? { madeForKids: state.settings.madeForKids, paidPromotion: state.settings.paidPromotion };
  const to = (v) => { const a = v.approval?.channel; return a?.id ? byId(a.id) ?? { ...a, gone: true } : many() ? null : all()[0] ?? null; };
  // What stands in the way of sending this one, or null.
  function stop(v) {
    if (!state.youtube) return null; const a = v.approval?.channel; const c = to(v); if (c?.gone && all().length === 1 && !all()[0].id) return null; if (c && !c.gone && !c.lost) return null;
    return el('p', { className: 'bad' }, c ? `${a?.name ?? name(c)} isn't signed in here${c.lost ? ' anymore' : ''}, so nothing is sent. ` : 'You approved this before you picked a channel. Take your approval back and approve it again. ', c && el('a', { href: '#setup/youtube', textContent: `Sign in to ${name(c)}` }), c && !c.lost && v.status === 'approved' && ', or take your approval back and pick another channel.');
  }
  const where = (v) => { const c = to(v); return c?.name ? c.name : null; };
  const badge = (v) => { const c = many() && v.approval ? to(v) : null; return c ? el('p', { className: 'chan-to' }, c.gone ? letter(c) : face(c), el('strong', { textContent: name(c) })) : null; };

  /* the Channel page */
  function tabs(now, onPick) { if (!many()) return ''; const g = el('div', { className: 'chan-pick row-pick' }, ...all().filter((c) => c.id).map((c) => el('label', {}, el('input', { type: 'radio', name: 'channel-shown', value: c.id, checked: c.id === now }), el('span', {}, face(c), says(c, c.lost ? 'sign in again' : ''))))); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Which channel to show'); g.onchange = (e) => onPick(e.target.value); return g; }
  window.channelsPart = { setup, make, shown: () => (many() ? shown : undefined), usual, connected, lost: () => all().some((c) => c.lost), pick, stop, where, badge, tabs, many, stamp: () => JSON.stringify(all()) };
})();
