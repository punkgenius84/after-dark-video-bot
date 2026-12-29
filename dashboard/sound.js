// Music, effects and captions on the Make page. It uses the helpers of app.js, which loads
// first. Names of your songs go in as text, never as HTML.
(() => {
  let list = null; let busy = false; const calm = matchMedia('(prefers-reduced-motion: reduce)'); const VOLUME = { soft: 'Soft', normal: 'Normal', loud: 'Louder' };
  const said = (id, className) => { const p = el('p', { id, className }); p.setAttribute('role', className === 'error' ? 'alert' : 'status'); return p; };
  $('sound').append(
    el('fieldset', {}, el('p', { className: 'hint', textContent: 'The bot writes a new song for every video, so no two are the same. Press a mood if you want to pick how it feels, and \u25B6 to hear it.' }), el('div', { className: 'chips voices', id: 'songs' }), el('p', { className: 'hint', id: 'song-about' }),
      el('div', { className: 'row sound-row' }, el('span', { className: 'label', id: 'volume-label', textContent: 'Under your voice' }), el('div', { className: 'chips', id: 'volumes' })),
      el('details', { id: 'song-add' }, el('summary', { textContent: 'Use a song of mine' }), el('div', { className: 'song-form' },
        el('label', { className: 'field' }, 'Credit line, if its license asks for one', el('input', { id: 'song-credit', maxLength: 300, placeholder: 'Song by Artist, license, link' })),
        el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'song-mine' }), el('span', { textContent: 'I\'m allowed to use this song in videos that earn money.' })),
        el('label', { className: 'drop slim' }, el('input', { type: 'file', id: 'song-file', accept: 'audio/*,.mp3,.wav,.m4a,.flac,.ogg' }), el('span', { id: 'song-drop', textContent: 'Drop a music file here, or press to choose' })), said('song-error', 'error'),
        el('p', { className: 'hint', textContent: 'YouTube Studio has free music that is safe to use, under Audio Library. Download a song there and add it here.' })))));
  $('effects-box').append(el('label', { className: 'check' }, el('input', { type: 'checkbox', id: 'effects', name: 'effects' }), el('span', { textContent: 'Small sounds when something new comes on screen' })));
  $('captions').append(el('fieldset', {}, el('legend', { textContent: 'Captions' }), el('div', { className: 'caption-styles', id: 'caption-styles' })));
  $('songs').setAttribute('role', 'radiogroup'); $('songs').setAttribute('aria-label', 'Music'); $('volumes').setAttribute('role', 'radiogroup'); $('volumes').setAttribute('aria-labelledby', 'volume-label');

  async function hear(id, button) {
    const label = button.dataset.label ??= button.textContent; const again = button.classList.contains('on'); const turn = (listen.turn ?? 0) + 1; listen.turn = turn; player?.pause(); for (const b of document.querySelectorAll('.voice button.on, #voice-play.on')) { b.classList.remove('on'); b.textContent = b.dataset.label; } if (again) return; put('song-error', ''); button.classList.add('on'); button.textContent = '...'; const rest = () => { button.classList.remove('on'); button.textContent = label; };
    try { const blob = await (await ask(`/sound/play/${id}`)).blob(); if (turn !== listen.turn) return; player = new Audio(URL.createObjectURL(blob)); player.volume = 0.7; player.onended = rest; button.textContent = '\u25A0'; await player.play(); } catch (error) { if (turn !== listen.turn) return; rest(); $('song-add').open = true; put('song-error', error.message); }
  }
  function songs() {
    const none = list.songs.filter((s) => s.id === 'off'); const all = [...[...list.songs.filter((s) => s.id !== 'off')].map((s) => ({ value: s.id, text: s.name, about: s.about, play: !['auto', 'off'].includes(s.id) })), ...list.own.map((s) => ({ value: `own:${s.id}`, text: s.name, about: s.credit ? `Yours. The description gets: ${s.credit}` : 'Yours, with no credit line', play: true, own: s.id })), ...none.map((s) => ({ value: s.id, text: s.name, about: s.about, play: false }))];
    radios($('songs'), 'music', all, list.now.music, (i, input) => {
      if (!i.play) return chip(i, input); const play = el('button', { type: 'button', textContent: '\u25B6', onclick: () => hear(i.own ?? i.value, play) }); play.setAttribute('aria-label', `Hear ${i.text}`); return el('span', { className: 'voice' }, chip({ ...i, tip: i.about }, input), play, i.own && remove(i)); });
  }
  function remove(i) { const b = el('button', { type: 'button', className: 'gone', textContent: '\u00D7', onclick: async () => { if (!confirm(`Delete "${i.text}" from this PC? Finished videos keep it.`)) return; try { await api(`/sound/songs/${i.own}/delete`, {}); await load(); } catch (error) { $('song-add').open = true; put('song-error', error.message); } } }); b.setAttribute('aria-label', `Delete ${i.text}`); return b; }
  function look() {
    const now = picked('music'); const s = [...list.songs, ...list.own.map((o) => ({ id: `own:${o.id}`, about: o.credit ? `The description gets: ${o.credit}` : 'Your own song' }))].find((x) => x.id === now); put('song-about', s?.about ?? ''); $('volumes').parentElement.classList.toggle('quiet-music', now === 'off'); for (const b of document.querySelectorAll('#songs .voice')) b.classList.toggle('picked', b.querySelector('input').checked);
    for (const l of document.querySelectorAll('#caption-styles label')) { const img = l.querySelector('img'); if (!img) continue; const move = !calm.matches && (l.matches(':hover') || l.querySelector('input').checked); const src = `/captions/${img.dataset.style}.${move ? 'webp' : 'jpg'}`; if (!img.src.endsWith(src)) img.src = src; }
  }
  async function load() {
    list = await api('/sound'); songs(); radios($('volumes'), 'volume', list.volumes.map((v) => ({ value: v, text: VOLUME[v] })), list.now.volume, chip);
    radios($('caption-styles'), 'captions', list.captions.map((c) => ({ value: c.id, text: c.name, about: c.about })), list.now.captions, (i, input) => { const pic = !['look', 'off'].includes(i.value); const img = pic && el('img', { src: `/captions/${i.value}.jpg`, alt: '', width: 200, height: 45 }); if (img) img.dataset.style = i.value; return el('label', { title: i.about, onmouseenter: look, onmouseleave: look }, input, el('span', {}, img || el('em', { textContent: i.about }), el('strong', { textContent: i.text }))); });
    if (!load.done) { load.done = true; $('effects').checked = list.now.effects; } look(); preview();
  }
  $('song-file').onchange = async () => {
    const file = $('song-file').files[0]; if (!file || busy) return; put('song-error', ''); if (!$('song-mine').checked) { put('song-error', 'Tick the box first. It has to be music you\'re allowed to use in videos that earn money.'); $('song-file').value = ''; return; }
    busy = true; $('song-drop').textContent = `Adding ${file.name}`;
    try { const q = new URLSearchParams({ name: file.name, credit: $('song-credit').value, mine: 'yes' }); const r = await fetch(`/api/sound/songs?${q}`, { method: 'POST', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/octet-stream' }, body: file }); const got = await r.json(); if (!r.ok) throw new Error(got.error); await load(); const input = [...document.querySelectorAll('input[name=music]')].find((x) => x.value === `own:${got.id}`); if (input) { input.checked = true; look(); } $('song-credit').value = ''; $('song-mine').checked = false; $('song-add').open = false; } catch (error) { put('song-error', error.message); }
    busy = false; $('song-file').value = ''; $('song-drop').textContent = 'Drop a music file here, or press to choose';
  };
  for (const id of ['sound', 'captions']) $(id).addEventListener('change', (e) => { if (['music', 'captions'].includes(e.target.name)) look(); });
  // How it is set, in words, for the closed parts of the page.
  const words = () => { if (!list) return null; const m = picked('music'); const c = picked('captions'); return { music: m === 'off' ? 'no music' : m === 'auto' ? 'new song, the bot picks the mood' : `${list.songs.some((x) => x.id === m) ? 'new song, ' : ''}"${[...list.songs, ...list.own.map((o) => ({ ...o, id: `own:${o.id}` }))].find((x) => x.id === m)?.name ?? ''}"`, effects: $('effects').checked ? 'small sound effects' : null, captions: { off: 'no captions', look: 'captions that match it' }[c] ?? `"${list.captions.find((x) => x.id === c)?.name}" captions` }; };
  window.soundPicker = { words, body: () => (list ? { music: picked('music'), volume: picked('volume'), effects: $('effects').checked, captions: picked('captions') } : undefined), captions: () => (list ? picked('captions') : null), save: async () => { if (list) await api('/sound/defaults', window.soundPicker.body()); } };
  load().catch((error) => put('song-about', error.message));
})();
