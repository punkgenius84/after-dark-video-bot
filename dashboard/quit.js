// The Quit button at the top, what it asks when the bot is in the middle of something, the page you
// see when it's off, and going on with what was kept. It uses the helpers of app.js.
(() => {
  const box = $('quit'); const KEPT = 'kept-text'; let gone = false;

  /* text you typed that nobody has yet */
  const NOT = '#setup, .gallery, #key, [type=password], [type=file], [type=search], [type=number], [type=date], [type=time], [type=color], [type=radio], [type=checkbox], [type=range]';
  const where = () => location.hash || '#make'; const boxes = () => [...document.querySelectorAll('main textarea, main input')].filter((n) => !n.matches(NOT) && !n.disabled && !n.readOnly);
  const nameOf = (n) => n.id || n.name || (n.getAttribute('aria-label') ?? n.closest('label')?.firstChild?.textContent ?? n.placeholder ?? 'text').trim().slice(0, 80); const base = new WeakMap();
  // What stood in it when it came on the page. Text that was there already isn't yours to lose.
  const first = (n) => { if (!base.has(n)) base.set(n, n.value); return base.get(n); }; const seen = (e) => { const n = e.target; if (n?.matches?.('textarea, input')) first(n); }; document.addEventListener('focusin', seen);
  const typed = () => boxes().filter((n) => n.offsetParent !== null && base.has(n) && n.value.trim().length > 2 && n.value !== first(n));
  function keepText() { const list = typed().map((n) => [nameOf(n), n.value.slice(0, 60000)]); try { if (list.length) localStorage.setItem(KEPT, JSON.stringify({ at: where(), list })); else localStorage.removeItem(KEPT); } catch { /* a page that may keep nothing */ } return list.length; }
  const kept = () => { try { return JSON.parse(localStorage.getItem(KEPT)); } catch { return null; } };
  // Back into its boxes when you open that page again. A box that has other words by now is left alone.
  function giveBack() {
    const k = kept(); if (!k) return; if (k.at !== where()) return; const left = k.list.filter(([name, value]) => { const n = boxes().find((x) => nameOf(x) === name); if (!n) return true; if (!n.value.trim() || n.value === n.defaultValue) { first(n); n.value = value; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); } return false; });
    try { if (left.length) localStorage.setItem(KEPT, JSON.stringify({ ...k, list: left })); else localStorage.removeItem(KEPT); } catch { /* it comes back once more */ }
  }

  /* quitting */
  async function off(how) {
    for (const b of box.querySelectorAll('button')) b.disabled = true; put('quit-error', ''); if (how === 'save') keepText();
    try { const r = await api('/quit', { how }); gone = true; if (box.open) box.close(); after(r); } catch (error) { if (error instanceof TypeError) { gone = true; after({ notes: [] }); return; } for (const b of box.querySelectorAll('button')) b.disabled = false; if (box.open) put('quit-error', error.message); else put('make-error', error.message); }
  }
  function after({ notes = [], kept: more = false }) {
    document.title = 'After Dark Video Bot is off'; const tab = state?.window === 'tab';
    const main = document.querySelector('main'); main.hidden = true; main.after(el('main', { className: 'is-off' }, el('section', { className: 'off panel' }, el('h1', { textContent: 'The bot is off' }), el('p', { textContent: `${more ? 'What it was doing is kept, and it offers to go on next time. ' : ''}You can close this ${tab ? 'tab' : 'window'}.` }), el('p', {}, 'To open it again, double-click ', el('b', { textContent: 'After Dark Video Bot' }), ' on your desktop, or EZSetup.bat in its folder.'), ...(notes.length ? [el('ul', {}, ...notes.map((t) => el('li', { textContent: t })))] : []))));
    for (const n of document.querySelectorAll('header nav, .tally, #quit-open, .foot, .update-bar, #alert, #unfinished')) n.hidden = true;
  }
  $('quit-open').onclick = async () => {
    put('quit-error', ''); let doing; try { ({ doing } = await api('/quit')); } catch (error) { if (error instanceof TypeError) { after({ notes: [] }); return; } put('make-error', error.message); return; }
    const text = typed(); const tape = Boolean(window.heyAi?.unsent() || window.reaction?.unsent()) || !$('take').hidden; if (!doing && !text.length && !tape) { off('idle'); return; }
    const lost = 'recording that you haven\'t used yet. Quitting loses it, so make the video first if you want to keep it.'; put('quit-title', doing?.says ?? (text.length ? 'You typed something that isn\'t saved yet' : 'You have a recording that isn\'t used yet')); $('quit-save').hidden = !doing && !text.length; $('quit-says').replaceChildren(...[
      doing && el('p', {}, el('b', { textContent: 'Save and quit: ' }), doing.save), doing && el('p', {}, el('b', { textContent: 'Quit now: ' }), doing.now),
      text.length > 0 && el('p', {}, doing ? 'You also typed something that isn\'t saved yet. ' : '', el('b', { textContent: 'Save and quit' }), ' puts it back in its box when you open this page again. ', el('b', { textContent: 'Quit now' }), ' loses it.'), tape && el('p', { textContent: `${doing || text.length ? 'You also have a' : 'It\'s a'} ${lost}` })].filter(Boolean));
    for (const b of box.querySelectorAll('button')) b.disabled = false; if (box.showModal) box.showModal(); else box.open = true; $($('quit-save').hidden ? 'quit-stay' : 'quit-save').focus();
  };
  $('quit-save').onclick = () => off('save'); $('quit-now').onclick = () => { try { localStorage.removeItem(KEPT); } catch { /* nothing kept */ } off('now'); }; $('quit-stay').onclick = () => box.close();

  /* what was kept */
  async function goOn(go_, from) { from.disabled = true; try { await api('/unfinished', { go: go_ }); await refresh(); if (go_) go('#make'); } catch (error) { from.disabled = false; $('unfinished').append(el('p', { className: 'error', textContent: error.message })); } }
  function shown() {
    if (gone) return; const u = state?.unfinished; const line = $('unfinished'); const k = kept(); const text = k?.list?.length && k.at !== where() ? k : null; const sign = JSON.stringify([u, text?.at]); if (line.dataset.now === sign) return; line.dataset.now = sign; line.hidden = !u && !text; if (line.hidden) { line.replaceChildren(); return; }
    const b = (t, press, className = '') => el('button', { type: 'button', textContent: t, className, onclick: (e) => press(e.target) }); const says = u && { upload: `"${u.title}" was on its way to YouTube when you quit.`, listening: 'It was listening to your recording when you quit.' }[u.kind];
    line.replaceChildren(...(u ? [el('span', { textContent: says ?? `"${u.title}" was being made when you quit.` }), b('Go on with it', (x) => goOn(true, x), 'use'), b(u.kind === 'upload' ? 'Not now' : 'Leave it', (x) => goOn(false, x), 'link')] : []), ...(text ? [el('span', { textContent: 'You typed something before you quit.' }), b('Show it', () => { location.hash = text.at; })] : []));
  }
  // On a video that was stopped halfway.
  function button(v, note) { return v.goOn && idle(el('button', { type: 'button', className: 'quiet', textContent: 'Go on with it', disabled: Boolean(state.job), onclick: async (e) => { e.target.disabled = true; note.textContent = ''; try { await api(`/videos/${encodeURIComponent(v.id)}/goon`, {}); await refresh(); go('#make'); } catch (error) { note.textContent = error.message; e.target.disabled = false; } } })); }
  window.quitPart = { tick() { shown(); giveBack(); }, button, off: () => gone };
})();
