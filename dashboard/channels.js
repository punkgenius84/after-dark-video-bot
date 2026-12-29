// The YouTube channels you're signed in to: the list in Setup, and the pick before you approve a
// video. With one channel nothing of this shows but its name.
(() => {
  const all = () => state?.channels ?? []; const many = () => all().length > 1; const name = (c) => c?.name || 'Your channel'; const byId = (id) => all().find((c) => c.id === id);
  const face = (c) => (c.picture ? el('img', { src: `/channel-picture/${encodeURIComponent(c.id)}`, alt: '', onerror: (e) => e.target.replaceWith(letter(c)) }) : letter(c)); const letter = (c) => { const i = el('i', { textContent: name(c).slice(0, 1).toUpperCase() }); i.setAttribute('aria-hidden', 'true'); return i; };
  const says = (c, more) => el('span', { className: 'chan-says' }, el('strong', { textContent: name(c) }), (c.handle || more) && el('small', { textContent: [c.handle, more].filter(Boolean).join(', ') }));

  /* Setup */
  const box = el('div', { id: 'channels' }); const note = el('p', { className: 'hint', id: 'channels-note' }); note.setAttribute('role', 'status'); const rows = el('ul', { className: 'chans' });
  const add = el('button', { type: 'button', id: 'channel-add', textContent: 'Add another channel' }); const why = el('p', { className: 'hint', textContent: 'The main one is already picked when you approve a video, and you can change it there. Trends uses its sign-in.' }); box.append(rows, why, note); $('signin-again').before(box, add);
  add.onclick = attempt('youtube-error', () => api('/setup/sign-in', { add: true }));
  const quiet = (textContent, onclick) => { const b = el('button', { type: 'button', className: 'link', textContent, disabled: Boolean(state.job) }); b.dataset.idle = ''; b.onclick = onclick; return b; };
  const off = (c) => attempt('youtube-error', async () => {
    if (!confirm(`Take ${name(c)} off?\n\nThis ends its sign-in and deletes its saved numbers from this PC. Its videos stay, here and on YouTube.\n\nIf another channel is under the same Google account, Google may end that sign-in too. The bot checks, and tells you if you need to sign in to it again.`)) return;
    const { ended, lost } = await api('/youtube-consent/remove', { id: c.id }); note.textContent = `${name(c)} is off this PC. ${lost.length ? `Google ended the sign-in of ${lost.join(' and ')} with it. Sign in again there.` : 'The others still work.'}${ended ? '' : ' Google didn\'t confirm that the sign-in ended. Remove it yourself at myaccount.google.com/permissions'}`;
  });
  let drawn = '';
  function setup() {
    const list = all(); const job = state.lastJob; const said = !state.job && job?.kind === 'Signing in to YouTube' && !job.error && !job.stopped ? job.said : null; if (said && setup.told !== job.startedAt) { setup.told = job.startedAt; note.textContent = said; }
    const now = JSON.stringify([list, Boolean(state.job)]); add.hidden = $('signin-again').hidden; add.disabled = $('signin-again').disabled; if (now === drawn) return; drawn = now; rows.hidden = why.hidden = !many(); box.hidden = !list.length; put('signin-again', many() ? 'Sign in again to one of them' : 'Sign in again'); if ($('disconnect')) put('disconnect', many() ? 'Disconnect all of them from this PC' : 'Disconnect YouTube from this PC');
    rows.replaceChildren(...list.map((c) => el('li', { className: c.lost ? 'lost' : '' }, face(c), says(c, c.lost ? 'needs you to sign in again' : ''), el('span', { className: 'chan-acts' }, c.main ? el('b', { textContent: 'Main' }) : c.id && quiet('Make it the main one', attempt('youtube-error', () => api('/youtube-consent/main', { id: c.id }))), c.id && quiet('Take it off', off(c))))));
  }
  const connected = () => { const [c] = all(); if (many()) { const lost = all().filter((x) => x.lost); return `${all().length} channels. ${lost.length ? `${lost.map(name).join(' and ')} ${lost.length > 1 ? 'need' : 'needs'} you to sign in again.` : 'Nothing uploads before you approve it.'}`; } return c?.lost ? `The sign-in${c.name ? ` of ${c.name}` : ''} has ended. Sign in again.` : `Connected${c?.name ? ` to ${c.name}` : ''}. Nothing uploads before you approve it.`; };

  /* approve and upload */
  // Nothing with one channel. With more: a pick that the button repeats, so the name is the last thing you read.
  function pick(form, go_) {
    if (!many()) return null; const known = all().filter((c) => c.id); const main = known.find((c) => c.main) ?? known[0]; const group = el('div', { className: 'chan-pick' }, ...known.map((c) => el('label', {}, el('input', { type: 'radio', name: 'channel', value: c.id, checked: c === main, required: true }), el('span', {}, face(c), says(c, c.lost ? 'sign in again first' : '')))));
    group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', 'Which channel it goes to'); const label = () => { go_.textContent = `Approve for ${name(byId(new FormData(form()).get('channel')) ?? main)}`; }; group.onchange = label; go_.textContent = `Approve for ${name(main)}`; return el('div', {}, el('p', { className: 'label', textContent: 'Which channel it goes to' }), group);
  }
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
  window.channelsPart = { setup, connected, lost: () => all().some((c) => c.lost), pick, stop, where, badge, tabs, many, stamp: () => JSON.stringify(all()) };
})();
