// The looks: the tile on the Make page and the gallery that shows them all, moving. It uses the
// helpers of app.js, which loads first. window.lookPicker.open() also serves the Trends page.
(() => {
  const PARTS = ['back', 'main', 'second']; const NONE = 'x-x-x'; const films = $('gallery-tiles');
  let asked = null; let now = null; let group = ''; let shape = 'wide'; let mix = {}; let own = false; let at = 0; let turn = 0; let timer = null; let stop = null; let blob = ''; let hand = false;
  const looks = () => state?.looks ?? []; const find = (id) => looks().find((l) => l.id === id);
  // "auto": the bot picks when it has the script. This is what it would take now.
  const auto = { id: 'auto', name: 'Let the bot pick', blurb: 'It picks a look that suits the script, and not one of your last few videos.' }; const forNow = () => (picked('from') !== 'topic' && (window.ownFiles?.words?.() ?? null) === null ? script()?.look : null) ?? null; const real = (id) => (id === 'auto' ? forNow()?.id ?? state?.autoLook?.id ?? looks()[0]?.id : id);
  // Only a color that differs from the look's own is worth naming.
  const mixOf = (l, c) => PARTS.map((p) => (c?.[p] && c[p].toLowerCase() !== l.colors[p].toLowerCase() ? c[p].slice(1).toLowerCase() : 'x')).join('-');
  const clip = (l, s, m = mixOf(l, l.mine)) => (m === NONE ? `/looks/${l.id}-${s}.mp4` : `/looks/try/${l.id}/${s}/${m}.mp4`);
  const still = (l, s) => (mixOf(l, l.mine) === NONE ? `/looks/${l.id}-${s}.jpg` : `/preview/${l.id}/${s}/0/sample?k=${mixOf(l, l.mine)}`);
  const run = (v) => { v.play()?.catch?.(() => {}); };

  /* the tile on the Make page */
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)'); const small = $('look-film'); small.muted = true;
  const again = () => { if (!small.src || page !== 'make') return; if (small.ended) small.currentTime = 0; run(small); }; // once through, then it rests
  for (const e of ['mouseenter', 'focus']) $('look-tile').addEventListener(e, () => { if (!calm?.matches) again(); });
  function show() {
    const bot = picked('theme') === 'auto'; const l = find(real(picked('theme'))); if (!l) return; const s = picked('format') === 'short' ? 'short' : 'wide'; const src = clip(l, s); $('look-tile').classList.toggle('tall', s === 'short');
    [...$('looks').children].forEach((x, i) => { x.hidden = i % 4 !== 1 && i > 0 && !x.querySelector('input').checked; }); // a few to start from, the gallery has them all
    put('look-name', bot ? auto.name : l.name); put('look-blurb', bot ? (forNow() ? `For this script: ${forNow().why}.` : auto.blurb) : l.blurb); put('look-all', `See all ${looks().length} looks`); $('look-tile').setAttribute('aria-label', `${bot ? `${auto.name}. Right now: ` : ''}${l.name}. Open the looks`); if (small.dataset.src === src) return;
    const first = small.dataset.src === undefined; small.dataset.src = src; small.poster = still(l, s); small.src = src; if (!first && !calm?.matches) again();
  }
  const swatch = (l) => (l.id === 'auto' ? el('span', { className: 'swatch auto', textContent: 'Auto' }) : el('span', { className: 'swatch' }, ...PARTS.map((p) => { const i = el('i'); i.style.background = (l.mine ?? {})[p] ?? l.colors[p]; return i; })));

  /* the gallery */
  // Only what you can see plays, so a page full of samples stays light on the PC.
  const seen = new Set(); const moving = () => $('gallery').open && $('gallery-moves').checked;
  const watch = window.IntersectionObserver ? new IntersectionObserver((list) => { for (const e of list) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); } roll(); }, { threshold: 0.35 }) : null;
  function roll() { for (const v of films.querySelectorAll('video')) { if (moving() && seen.has(v)) { if (v.paused) run(v); } else if (!v.paused) v.pause(); } const one = $('one-film'); if (one.hasAttribute('src') && (moving() || (hand && $('gallery').open)) && !own) { if (one.paused) run(one); } else one.pause(); $('one-play').hidden = own || moving(); put('one-play', hand ? 'Stop' : 'Play'); }
  const film = (l) => { const v = el('video', { muted: true, loop: true, playsInline: true, preload: 'none', poster: still(l, shape), src: clip(l, shape), tabIndex: -1 }); v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); return v; };
  function tile(l) {
    const input = el('input', { type: 'radio', name: 'gallery-look', value: l.id, checked: l.id === now }); input.setAttribute('aria-label', `${l.name}. ${l.blurb}${l.id === asked.chosen ? '. In use' : ''}`); const v = film(l); watch?.observe(v);
    return el('label', { className: 'tile', ondblclick: use }, input, el('span', { className: 'tile-box' }, v, l.id === asked.chosen && el('b', { textContent: 'In use' })), el('span', { className: 'tile-name' }, el('strong', { textContent: l.name }), swatch(l)), el('span', { className: 'tile-blurb', textContent: l.blurb }));
  }
  function botTile() {
    const input = el('input', { type: 'radio', name: 'gallery-look', value: 'auto', checked: now === 'auto' }); input.setAttribute('aria-label', `${auto.name}. ${auto.blurb}${asked.chosen === 'auto' ? ' In use' : ''}`); const four = [...new Map(looks().map((l) => [l.group, l])).values()].slice(0, 4);
    return el('label', { className: 'tile', ondblclick: use }, input, el('span', { className: 'tile-box bot' }, ...four.map((l) => el('img', { src: still(l, shape), alt: '' })), asked.chosen === 'auto' && el('b', { textContent: 'In use' })), el('span', { className: 'tile-name' }, el('strong', { textContent: auto.name })), el('span', { className: 'tile-blurb', textContent: auto.blurb }));
  }
  function draw() {
    for (const v of films.querySelectorAll('video')) { watch?.unobserve(v); v.pause(); } seen.clear(); const list = looks().filter((l) => !group || l.group === group); films.className = `gallery-tiles ${shape}`; films.replaceChildren(...(asked.auto && !group ? [botTile()] : []), ...list.map(tile)); if (!watch) roll();
    const names = [...new Set(looks().map((l) => l.group))]; const box = $('gallery-groups'); const sign = JSON.stringify([names, looks().length]); if (box.dataset.now !== sign) { box.dataset.now = sign; box.replaceChildren(...['', ...names].map((g) => el('label', {}, el('input', { type: 'radio', name: 'gallery-group', value: g, checked: g === group }), el('span', { textContent: g || `All ${looks().length}` })))); }
  }
  // The one you pressed, larger, with its colors.
  function detail(id) { const l = find(real(id)); if (!l) return; now = id; mix = { ...l.colors, ...l.mine }; own = false; hand = false; at = 0; put('mix-error', ''); for (const p of PARTS) $(`mix-${p}`).value = mix[p]; one(); }
  function one() {
    const bot = now === 'auto'; const l = find(real(now)); $('mix-own').closest('.mix').hidden = bot; const kept = mixOf(l, l.mine); const m = mixOf(l, mix); const s = asked.script ? script() : null; const scenes = s?.scenes ?? 0; at = Math.min(at, Math.max(0, scenes - 1));
    put('one-name', bot ? auto.name : l.name); put('one-blurb', bot ? (forNow() ? `For this script it would take ${forNow().why}.` : auto.blurb) : l.blurb); $('one-screen').className = `screen ${shape}`; $('one-use').textContent = bot ? (asked.chosen === 'auto' ? 'Keep letting it pick' : auto.name) : now === asked.chosen ? 'Keep this look' : 'Use this look';
    $('one-script').hidden = !scenes || Boolean(s.problem); $('one-script').textContent = own ? 'Back to the sample' : 'See it with my script'; $('one-steps').hidden = !own; put('one-scene', `Scene ${at + 1} of ${scenes}`); $('one-back').disabled = at === 0; $('one-next').disabled = at >= scenes - 1;
    $('mix-save').disabled = m === kept; $('mix-own').disabled = m === NONE && kept === NONE; const v = $('one-film'); const img = $('one-frame'); v.hidden = own; img.hidden = !own; img.alt = own ? `Scene ${at + 1} of your script in this look` : '';
    const src = own ? `/preview/${l.id}/${shape}/${at}/${encodeURIComponent(s.file)}?v=${Math.round(s.version)}&c=${m}` : clip(l, shape, m); if ($('one-screen').dataset.src === src) return; $('one-screen').dataset.src = src; turn += 1; clearTimeout(timer); stop?.abort(); const mine = turn; put('one-note', '');
    if (own) { v.pause(); roll(); put('one-note', 'Drawing your scene'); img.onload = () => { if (mine === turn) put('one-note', ''); }; img.onerror = () => { if (mine === turn) put('one-note', 'That scene couldn\'t be drawn.'); }; img.src = src; return; }
    v.muted = true; if (m === NONE) { v.poster = `/looks/${l.id}-${shape}.jpg`; v.src = src; roll(); return; }
    // Your own colors are drawn on this PC the first time. One still frame comes quickly, the moving sample a few seconds later.
    put('one-note', 'Drawing it in your colors'); v.pause(); timer = setTimeout(async () => {
      v.removeAttribute('src'); v.poster = `/preview/${l.id}/${shape}/0/sample?c=${m}`; v.load(); await new Promise((r) => { setTimeout(r, 400); }); if (mine !== turn) return;
      stop = new AbortController(); let text = ''; try { const r = await fetch(src, { signal: stop.signal }); if (!r.ok) throw new Error((await r.json()).error); const got = await r.blob(); if (mine !== turn) return; if (blob) URL.revokeObjectURL(blob); blob = URL.createObjectURL(got); v.src = blob; roll(); } catch (error) { if (mine !== turn) return; text = error instanceof TypeError ? 'The bot isn\'t running. Open EZSetup.bat again, then reload this page.' : error.message; $('one-screen').dataset.src = ''; } put('one-note', text);
    }, 200);
  }
  function close() { $('gallery').close(); }
  function use() { const id = now; const { onUse } = asked; close(); onUse(id); }
  // chosen: the look in use. onUse: gets the one that was picked. from: finds the button to go back to.
  function open({ chosen, format, script: withScript = false, auto: withAuto = false, from, onUse }) {
    if (!looks().length) return; asked = { chosen, script: withScript, auto: withAuto, from, onUse }; shape = format === 'short' ? 'short' : 'wide'; group = ''; $('gallery-groups').dataset.now = ''; $('one-screen').dataset.src = ''; $('gallery-moves').checked = !calm?.matches; document.querySelector(`input[name=gallery-shape][value=${shape}]`).checked = true;
    now = find(chosen) || (withAuto && chosen === 'auto') ? chosen : looks()[0].id; $('gallery').showModal(); draw(); detail(now); const input = films.querySelector('input:checked'); input?.focus({ preventScroll: true }); input?.closest('label').scrollIntoView?.({ block: 'nearest' });
  }
  $('gallery').addEventListener('close', () => { turn += 1; clearTimeout(timer); stop?.abort(); roll(); for (const v of films.querySelectorAll('video')) watch?.unobserve(v); films.replaceChildren(); $('one-film').removeAttribute('src'); $('one-screen').dataset.src = ''; asked.from?.()?.focus(); });
  $('gallery').addEventListener('change', (e) => {
    const { name, value } = e.target; if (name === 'gallery-look') { put('mix-note', ''); detail(value); } if (name === 'gallery-group') { group = value; draw(); films.scrollTop = 0; } if (name === 'gallery-shape') { shape = value; draw(); one(); } if (e.target === $('gallery-moves')) { hand = false; roll(); }
  });
  $('one-play').onclick = () => { hand = !hand; roll(); }; $('gallery-close').onclick = close; $('one-use').onclick = use; $('one-script').onclick = () => { own = !own; one(); }; $('one-back').onclick = () => { at -= 1; one(); }; $('one-next').onclick = () => { at += 1; one(); };
  for (const p of PARTS) $(`mix-${p}`).oninput = (e) => { mix[p] = e.target.value; put('mix-error', ''); put('mix-note', ''); one(); };
  async function keep(colors) {
    const id = now; put('mix-error', ''); put('mix-note', ''); $('mix-save').disabled = $('mix-own').disabled = true;
    try { const said = await api('/looks/colors', { look: id, colors }); state.looks = looks().map((l) => (l.id === id ? { ...l, ...said } : l)); put('mix-note', colors ? 'Saved. This look uses your colors from now on.' : 'This look has its own colors again.'); composer(); if ($('gallery').open) { draw(); if (now === id) { const was = own; detail(id); own = was; one(); } } } catch (error) { put('mix-error', error.message); if ($('gallery').open) one(); }
  }
  $('mix-save').onclick = () => { const l = find(now); const yours = PARTS.filter((p) => mix[p].toLowerCase() !== l.colors[p].toLowerCase()); keep(yours.length ? Object.fromEntries(yours.map((p) => [p, mix[p]])) : null); };
  $('mix-own').onclick = () => { const l = find(now); if (l.mine) keep(null); else { mix = { ...l.colors }; for (const p of PARTS) $(`mix-${p}`).value = mix[p]; one(); } };

  const here = ({ currentTarget }) => open({ chosen: picked('theme'), format: picked('format'), script: picked('from') !== 'topic', auto: true, from: () => currentTarget, onUse: (id) => { const input = document.querySelector(`input[name=theme][value="${id}"]`); if (!input || input.checked) return; input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); } });
  $('look-tile').onclick = here; $('look-all').onclick = here;
  window.lookPicker = { open, show, swatch, find, auto, real, name: (id) => (id === 'auto' ? 'The bot picks' : find(id)?.name ?? ''), mark: (id) => { const l = find(id); return l ? mixOf(l, l.mine) : ''; } };
  if (state) composer();
})();
