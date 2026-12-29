// Updates, the Discord post and the privacy parts of the page. It shares $, el, api, put and
// attempt with app.js, which loads first. Everything from outside goes in as text.
(() => {
  let up = null; let disc = null; let waiting = false; let barSays = '';
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
  const step = (id, title, ...inside) => el('li', { id: `st-${id}` }, el('i'), el('div', { className: 'station' }, el('h2', {}, title, id === 'discord' ? el('small', { textContent: ' optional' }) : ''), el('p', { className: 'state', id: `${id}-state` }), ...inside, el('p', { className: 'error', id: `${id}-error`, role: 'alert' })));
  const button = (id, text, className = '') => el('button', { type: 'button', id, textContent: text, className });
  const when = (at) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  const day = (d) => { const at = new Date(`${d}T12:00:00`); return Number.isNaN(at.getTime()) ? d : at.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); };

  /* put the parts on the page */
  const bar = el('div', { className: 'update-bar', id: 'update-bar', hidden: true, role: 'status' }); document.querySelector('header').after(bar);
  document.querySelector('.stations').append(
    step('discord', 'Post to Discord',
      el('div', { id: 'discord-make' }, el('p', { textContent: 'When a video goes public, the bot can post its title and link in your Discord channel.' }),
        el('ol', { className: 'steps' }, el('li', { textContent: 'In Discord, open Server Settings, then Integrations, then Webhooks.' }), el('li', { textContent: 'Press New Webhook, click it, and pick the channel for your videos.' }), el('li', { textContent: 'Press Copy Webhook URL, and paste it here.' })),
        el('form', { id: 'discord-form' }, el('div', { className: 'row' }, el('input', { type: 'password', id: 'discord-url', autocomplete: 'off', spellcheck: false, ariaLabel: 'Webhook address', placeholder: 'Paste the webhook address' }), el('button', { textContent: 'Save and turn on' })), el('p', { className: 'hint', textContent: 'Anyone who has this address can post in that channel, so don\'t share it. It stays on this PC and is never shown again.' }))),
      el('div', { id: 'discord-has', hidden: true }, el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'discord-on' }), el('span', { textContent: 'Post each video once, when YouTube shows it to everyone. Private, unlisted and scheduled videos are left alone until then.' })),
        el('p', { className: 'hint', textContent: 'The bot looks every 10 minutes while its window is open. If your PC is off when a scheduled video comes out, the post goes out the next time you open the bot.' }),
        el('ul', { className: 'posts', id: 'discord-posts', ariaLabel: 'Posts to Discord' }), el('div', { className: 'row' }, button('discord-test', 'Send a test message'), button('discord-new', 'Use another channel', 'link'), button('discord-remove', 'Remove it from this PC', 'link')))),
    step('update', 'Updates and the desktop icon',
      el('div', { id: 'update-new', hidden: true }, el('div', { className: 'whats-new', id: 'whats-new', tabIndex: 0, role: 'region', ariaLabel: 'What\'s new' }), el('div', { className: 'row' }, button('update-get', 'Update'), el('a', { id: 'update-page', target: '_blank', rel: 'noreferrer', textContent: 'Read it on GitHub' })),
        el('p', { className: 'hint', textContent: 'It takes a minute or two, and the bot starts again by itself. Your keys, voice, sign-in, scripts, videos and settings stay as they are.' })),
      el('div', { className: 'row' }, button('update-look', 'Look for a new version'), button('update-back', '', 'link')), el('p', { className: 'holding', id: 'update-wait', role: 'status' }), el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'update-daily' }), el('span', { textContent: 'Look for a new version by itself. It asks GitHub for the newest version number and sends nothing about you.' })),
      el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'update-auto' }), el('span', { textContent: 'Put new versions in by itself. Each one is checked against the maker\'s public key and tried first. The bot starts again by itself only right after you opened it, and never while it works, you record or you type. At any other time the new version waits until you open the bot again.' })),
      el('div', { className: 'row' }, button('icon-put', 'Put the icon on my desktop'), el('p', { className: 'hint', id: 'icon-note', role: 'status', textContent: 'Double-click it to open the bot. Did you delete it? This brings it back, and it\'s in your Start menu too.' })),
      el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'own-window' }), el('span', { textContent: 'Open the bot in a window of its own. Without the tick, it opens as a tab in your browser. Closing the window doesn\'t quit the bot. The Quit button at the top does.' })),
      el('details', {}, el('summary', { textContent: 'Update by hand' }), el('ol', { className: 'steps' }, el('li', {}, 'Get the newest zip from ', el('a', { id: 'update-site', target: '_blank', rel: 'noreferrer', textContent: 'the download page' }), '.'), el('li', { textContent: 'Close the black window. Right-click the zip and pick Extract All.' }), el('li', {}, 'Copy everything inside the new folder into your bot\'s own folder, and choose Replace. On this PC that is ', el('code', { id: 'update-folder' })), el('li', { textContent: 'Open EZSetup.bat. It gets any new parts by itself.' })))));
  const consent = el('div', { id: 'consent' }, el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'agree' }), el('span', {}, 'I read the ', el('a', { href: '/privacy', target: '_blank', textContent: 'privacy policy' }), ' and I agree to it and to ', out('https://www.youtube.com/t/terms', 'YouTube\'s Terms of Service'), '.')), el('p', { className: 'hint', id: 'consent-why' }));
  $('signin').before(consent); $('signin-again').after(button('disconnect', 'Disconnect YouTube from this PC', 'link'));
  document.querySelector('main').after(el('footer', { className: 'foot' }, el('a', { href: '/privacy', target: '_blank', textContent: 'Privacy policy' }), out('https://github.com/punkgenius84/after-dark-video-bot/issues', 'Questions and problems'), out('https://www.youtube.com/t/terms', 'YouTube\'s terms'), out('https://policies.google.com/privacy', 'Google\'s privacy policy'), el('span', { textContent: "After Dark Video Bot, Wayne's World After Dark's free AI video maker. It uses YouTube API Services. YouTube didn't make it." })));

  $('own-window').onchange = attempt('update-error', async () => { const on = $('own-window').checked; await api('/window', { window: on ? 'window' : 'tab' }); put('icon-note', on ? 'From the next start it has a window of its own.' : 'From the next start it opens in your browser.'); });
  $('icon-put').onclick = attempt('update-error', async () => { await api('/setup/desktop-icon', {}); put('icon-note', 'It\'s on your desktop now: After Dark Video Bot.'); });

  /* updates */
  const getting = () => (state?.job?.kind === 'Getting the update' ? state.job : null);
  // The line is only drawn again when it says something else, so its button stays put and nothing is read out twice.
  function barFor() {
    const r = up.result; const job = getting(); const n = up.latest?.newer ? up.latest : null; const sign = JSON.stringify([waiting, r, job?.update, job?.auto, up.itself, up.ready, n?.version, up.current, up.restarts, barSays]); if (bar.dataset.now === sign) return; bar.dataset.now = sign;
    const say = (text, ...more) => bar.replaceChildren(el('span', { textContent: text }), ...more); bar.className = 'update-bar'; bar.hidden = false;
    if (waiting) { say(waiting); return; }
    if (r) {
      bar.classList.add(r.what === 'failed' ? 'bad' : 'good'); const b = button('', 'OK'); b.onclick = attempt('update-error', async () => { up = await api('/update/seen', {}); draw(); });
      const more = [r.yours?.length && `You had changed ${r.yours.join(', ')}. Your copies are in ${up.yours}`, r.kept?.length && `You changed ${r.kept.join(', ')}, so I kept yours.`].filter(Boolean).join(' '); say(`${r.text} ${more}`.trim(), b); return;
    }
    if (job) { say(`Getting version ${job.update} and checking it. ${!job.auto ? 'Then the bot starts again by itself.' : up.itself.soon ? 'Then the bot starts again by itself, unless you\'re in the middle of something.' : 'You can go on. It goes in the next time you open the bot.'}`); return; }
    if (up.ready) {
      const b = button('', 'Put it in now'); b.onclick = async () => { barSays = ''; try { await putIn(); } catch (error) { barSays = error.message; } draw(); }; say(barSays || `Version ${up.ready} is ready. It goes in the next time you open the bot${up.restarts ? ', or press here' : ''}.`, up.restarts && b); return;
    }
    if (n) { say(`Version ${n.version} is out. You have ${up.current}.${up.itself.next ? ' The bot gets it by itself.' : ''}`, el('a', { href: '#setup', textContent: up.itself.next ? 'See what\'s new' : 'See what\'s new and update', onclick: () => setTimeout(() => $('st-update').scrollIntoView({ block: 'center' }), 60) })); return; }
    bar.hidden = true;
  }
  function draw() {
    if (!up) return; const busy = Boolean(getting()); const n = up.latest?.newer ? up.latest : null; barFor(); $('st-update').className = busy || waiting ? 'busy' : n ? 'need' : up.latest ? 'done' : '';
    put('update-state', waiting || (busy ? progress(state.job) : up.ready ? `Version ${up.ready} is ready. It goes in the next time you open the bot, or when you press the button.` : n ? `Version ${n.version} is out${n.date ? `, from ${day(n.date)}` : ''}. You have ${up.current}.${up.itself.next ? ' The bot gets it by itself.' : up.itself.was === 'back' ? ' You went back from it, so it only goes in when you press Update.' : up.itself.was ? ` It didn't go in, so it only tries again when you press Update. ${up.itself.why}` : ''}` : up.latest ? `You have the newest version, ${up.current}.` : up.problem?.text ?? (up.on ? `You have version ${up.current}.` : `You have version ${up.current}. This copy has no download page set yet, so it can't look for updates.`)));
    $('update-new').hidden = !n; if (n) { const key = JSON.stringify(n.news); if ($('whats-new').dataset.now !== key) { $('whats-new').dataset.now = key; $('whats-new').replaceChildren(...n.news.map((v) => el('div', {}, el('h3', { textContent: `New in ${v.version}` }), el('ul', {}, ...v.points.map((p) => el('li', { textContent: p })))))); } $('update-get').textContent = up.ready === n.version ? 'Put it in now' : `Update to ${n.version} (${n.megabytes} MB)`; $('update-page').href = n.page; }
    if (document.activeElement !== $('own-window')) $('own-window').checked = state?.window !== 'tab';
    for (const id of ['update-get', 'update-back']) idle($(id), () => Boolean(waiting)).disabled = Boolean(state?.job) || Boolean(waiting); $('update-look').hidden = !up.on || Boolean(n); $('update-look').disabled = up.looking || Boolean(waiting); $('update-back').hidden = !up.back; put('update-wait', busy || waiting || !(n || up.back) ? '' : holding(Boolean(n && up.back))); put('update-back', up.back ? `Go back to version ${up.back}` : ''); $('update-daily').checked = up.daily; $('update-auto').checked = up.auto; $('update-auto').disabled = !up.daily; for (const id of ['update-daily', 'update-auto']) $(id).closest('label').hidden = !up.on; $('update-site').href = up.site || up.page || '#setup'; put('update-folder', up.folder);
  }
  // The bot closes, the files are swapped, and it starts again with a new key for the page.
  async function comeBack(text, stay = false) {
    const from = up.current; waiting = text; draw(); const began = Date.now(); const mineNow = document.querySelector('meta[name=agent-key]').content;
    for (;;) {
      await new Promise((r) => { setTimeout(r, 1500); });
      try { const r = await fetch('/', { cache: 'no-store' }); if (r.ok && !(await r.text()).includes(mineNow)) { if (!stay) location.hash = '#setup'; location.reload(); return; } } catch { /* closed right now */ }
      if (Date.now() - began > 180000) { waiting = `This is taking longer than it should. Look at the black window. If it's closed, open EZSetup.bat, then reload this page. You had version ${from}.`; draw(); return; }
    }
  }
  async function install(path, text) { const r = await api(path, {}); if (r.restarting) comeBack(text); else { put('update-error', r.text); } }
  const putIn = () => install('/update/install', 'Putting in the new version. The bot starts again by itself, and this page comes back.');
  $('update-get').onclick = attempt('update-error', async () => { if (up.ready === up.latest.version) await putIn(); else await api('/update/get', { version: up.latest.version }); });
  $('update-look').onclick = attempt('update-error', async () => { put('update-state', 'Asking GitHub'); up = await api('/update/look', {}); draw(); });
  $('update-back').onclick = attempt('update-error', async () => { if (confirm(`Go back to version ${up.back}? Your videos, keys, voice and settings stay.`)) await install('/update/back', `Putting version ${up.back} back. The bot starts again by itself.`); });
  $('update-daily').onchange = attempt('update-error', async (e) => { up = await api('/update/daily', { on: e.target.checked }); draw(); });

  $('update-auto').onchange = attempt('update-error', async (e) => { up = await api('/update/auto', { on: e.target.checked }); draw(); });

  /* what this page tells the bot, so a restart never gets in somebody's way */
  const me = Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 10).padEnd(4, '0')).join('-'); let touched = false; let lately = 0;
  // Anything filled in or picked counts until the page is loaded again. The switches of the updates don't.
  for (const kind of ['input', 'change']) document.addEventListener(kind, (e) => { if ((e.isTrusted || kind === 'input') && !e.target.closest?.('#st-update')) touched = true; }, true);
  for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, () => { lately = Date.now(); }, true);
  const recording = () => Boolean(taping || window.heyAi?.unsent() || window.reaction?.unsent()) || !$('take').hidden; const playing = () => [...document.querySelectorAll('video, audio')].some((m) => m.paused === false && !m.ended);
  const inUse = () => touched || Date.now() - lately < 45000 || recording() || playing() || Boolean(document.querySelector('dialog[open]'));
  async function here() {
    if (waiting || window.quitPart?.off()) return; let r; try { r = await api('/update/here', { id: me, busy: inUse(), recording: recording() }); } catch { return; } // app.js says when the bot is gone
    if (r.going) comeBack(`Putting in version ${r.going}. The bot starts again by itself, and this page comes back.`, true); else if (up && r.ready !== up.ready) load();
  }
  loaded.then(here); setInterval(here, 4000); window.addEventListener('pagehide', () => { fetch('/api/update/here', { method: 'POST', keepalive: true, headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: me, bye: true }) }).catch(() => {}); });

  /* Discord */
  let again = false;
  function drawDiscord() {
    if (!disc) return; const ask = disc.posts.some((p) => p.state === 'unsure'); $('st-discord').className = disc.problem || ask ? 'need' : disc.on ? 'done' : ''; put('discord-state', disc.problem ?? (ask ? 'One post may not have arrived. Tell me below.' : !disc.saved ? 'Off' : disc.on ? `On, using "${disc.name ?? 'your webhook'}"` : 'Off. The address is saved.'));
    $('discord-make').hidden = disc.saved && !again; $('discord-has').hidden = !disc.saved; $('discord-on').checked = disc.on; $('discord-new').hidden = again;
    $('discord-posts').replaceChildren(...disc.posts.map((p) => (p.state === 'unsure' ? el('li', { className: 'ask-me' }, el('span', { textContent: `"${p.title}" may not have arrived. Is it in your channel?` }), settle(p.id, true, 'Yes, it\'s there'), settle(p.id, false, 'No, post it')) : el('li', {}, el('span', { textContent: `${p.state === 'posted' ? 'Posted' : 'Posting'}: ${p.title}` }), el('span', { className: 'hint', textContent: when(p.at) })))));
  }
  const settle = (id, arrived, text) => { const b = button('', text); b.onclick = attempt('discord-error', async () => { b.disabled = true; try { disc = await api('/discord/settle', { id, arrived }); } catch (error) { disc = await api('/discord'); drawDiscord(); throw error; } drawDiscord(); }); return b; };
  const discord = (path, body, after) => attempt('discord-error', async (e) => { try { disc = await api(`/discord/${path}`, typeof body === 'function' ? body(e) : body); after?.(); } finally { drawDiscord(); } });
  $('discord-form').onsubmit = discord('save', () => { if (!$('discord-url').value.trim()) throw new Error('Paste the address first.'); const url = $('discord-url').value; return { url }; }, () => { $('discord-url').value = ''; again = false; });
  $('discord-on').onchange = discord('switch', (e) => ({ on: e.target.checked })); $('discord-test').onclick = discord('test', {}, () => put('discord-error', '')); $('discord-new').onclick = () => { again = true; drawDiscord(); $('discord-url').focus(); };
  $('discord-remove').onclick = (e) => { if (confirm('Remove the webhook address from this PC? Posts stop. To end it for good, delete the webhook in Discord too.')) discord('remove', {})(e); };

  /* YouTube's consent */
  let agreed = null; async function drawConsent() { ({ agreed } = await api('/youtube-consent')); $('consent').hidden = agreed; $('disconnect').hidden = !state?.youtube; $(state?.youtube ? 'signin-again' : 'signin').before($('consent')); put('consent-why', state?.youtube ? 'You\'re connected, so nothing changes now. YouTube wants you to agree to this before you sign in again or add a channel.' : 'YouTube asks every program that uses its service to show you these first.'); if (page === 'setup') stations(); }
  $('agree').onchange = attempt('youtube-error', async (e) => { if (e.target.checked) { await api('/youtube-consent/agree', { yes: true }); await drawConsent(); } });
  $('disconnect').onclick = attempt('youtube-error', async () => { if (!confirm('Disconnect YouTube? This deletes the sign-in, your saved numbers and the Trends list from this PC. Your videos stay, here and on YouTube.')) return; const { ended } = await api('/youtube-consent/disconnect', {}); $('agree').checked = false; await drawConsent(); if (!ended) throw new Error('The sign-in is deleted from this PC, but Google didn\'t confirm that it ended. Remove the app yourself at myaccount.google.com/permissions'); });

  /* the loop */
  async function load() { try { [up, disc] = await Promise.all([api('/update'), api('/discord')]); draw(); drawDiscord(); await drawConsent(); } catch { /* app.js says when the bot is gone */ } }
  window.releaseParts = { agreed: () => agreed, jobEnded: async (job) => { if (job.kind !== 'Getting the update') { load(); return; } await load(); if (!job.auto && !job.error && !job.stopped && up?.ready) try { await putIn(); } catch (error) { put('update-error', error.message); } } };
  window.addEventListener('hashchange', () => { if (location.hash === '#setup') load(); }); loaded.then(load); setInterval(() => { if (document.hidden || waiting) return; if (page === 'setup') draw(); else if (up) barFor(); }, 1000); setInterval(() => { if (!document.hidden && !waiting) load(); }, 60000); setTimeout(load, 6000);
})();
