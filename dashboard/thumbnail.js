// The "Thumbnail" part of a video's page. It uses the helpers of app.js, which loads first.
// thumbnails.chooser(video) gives the whole thing, for a draft and for one on YouTube alike.
// thumbnails.onChange(video, answer) is called after each change, if something sets it.
(() => {
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); }); const boxes = new Map(); // one open chooser for each video
  const path = (id) => `/videos/${encodeURIComponent(id)}/thumbnail`; const PICTURE = 60 * 1024 ** 2;

  function chooser(v, title = null) {
    let now = null; let timer = null; let busy = Promise.resolve(); let asked = 0; let bad = ''; let shelf = null; const id = v.id;
    const src = (name) => `/files/${encodeURIComponent(id)}/${name}?v=${now.version}`; const note = el('p', { className: 'hint' }); note.setAttribute('role', 'status'); const error = alarm(); const pictures = el('div', { className: 'thumb-picks' }); pictures.setAttribute('role', 'radiogroup'); pictures.setAttribute('aria-label', 'Thumbnail');
    const typed = el('input', { maxLength: 40, autocomplete: 'off' }); const left = el('small'); const words = el('label', { className: 'field' }, 'Words on it', typed, left); const tick = el('input', { type: 'checkbox' }); const doubt = el('div', { className: 'thumb-doubt', hidden: true }, el('p'), el('label', { className: 'check' }, tick, el('span', { textContent: 'I checked it, and it\'s true for this video.' })));
    const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif,.heic,.heif' }); const add = el('label', { className: 'file' }, file, el('span', { textContent: 'Choose a file' })); const over = el('input', { type: 'checkbox' }); const overBox = el('label', { className: 'check' }, over, el('span', { textContent: 'Put the words over my picture' }));
    const list = el('div', { className: 'thumb-shelf' }); const mine = el('details', { className: 'thumb-own' }, el('summary', { textContent: 'Use my own picture' }), el('div', {}, list, el('p', { className: 'row' }, add, overBox))); const body = el('div', { className: 'thumb-body', hidden: true }, pictures, words, doubt, mine); const root_ = el('section', { className: 'thumbs' }, title ?? el('h2', { textContent: 'Thumbnail' }), body, note, error);

    const count = () => { const n = typed.value.trim().split(/\s+/).filter(Boolean).length; left.textContent = `${typed.value.length} of 40${n > 5 ? '. Five words or fewer read best on a phone.' : ''}`; };
    function draw() {
      const tall = now.format === 'short'; root_.classList.toggle('tall', tall); if (now.locked) { body.hidden = false; body.replaceChildren(el('img', { src: src('thumbnail.jpg'), alt: 'The thumbnail of this video', className: 'thumb-one' })); put_(note, now.locked); return; }
      body.hidden = false; const own = now.own && now.picture; const all = [...(now.choice === null ? [['now', 'As it is now', 'thumbnail.jpg']] : []), ...Object.entries(now.names).map(([n, name]) => [n, name, `thumbnail-${n}.jpg`]), ...(own ? [['own', 'My picture', 'thumbnail-own.jpg']] : [])]; const on = document.activeElement?.name === `thumb-${id}` ? document.activeElement.value : null;
      pictures.replaceChildren(...all.map(([value, name, f]) => el('label', {}, el('input', { type: 'radio', name: `thumb-${id}`, value, checked: value === (now.choice ?? 'now'), onchange: () => { if (value !== 'now') send({ choice: value }); } }), el('span', {}, el('img', { src: src(f), alt: name }), el('b', { textContent: name }))))); if (on) pictures.querySelector(`input[value="${on}"]`)?.focus();
      if (document.activeElement !== typed && !timer) typed.value = now.words; count(); doubt.hidden = !now.doubts.length || (now.choice === 'own' && !now.over); doubt.classList.toggle('ok', now.checked); doubt.firstChild.textContent = `The video doesn't say this: ${now.doubts.map((d) => `"${d}"`).join(', ')}. YouTube can take a video down when its thumbnail promises something that isn't in it.`; tick.checked = now.checked; over.checked = now.over; overBox.hidden = !own;
      put_(note, now.pending ? 'Not used yet. Change the words, or tick the box if they\'re true.' : `${v.status === 'uploaded' ? 'Saved on this PC. YouTube still has the one it was sent.' : 'This one goes to YouTube with the video.'}${tall ? ' It\'s tall, the shape YouTube asks for on a Short. In the Shorts feed the video just plays, so people see the thumbnail in search and on your channel. YouTube only takes it once the Short is processed, so it can need sending again after the upload.' : ''}`); note.classList.toggle('todo', now.pending);
      for (const i of list.querySelectorAll('button')) i.classList.toggle('on', now.choice === 'own' && i.dataset.id === now.picture?.id);
    }
    const put_ = (p, text) => { if (p.textContent !== text) p.textContent = text; };
    // The other pictures of this video on the page: its card and the still of the player.
    function elsewhere() { for (const i of document.querySelectorAll('#videos img')) if (i.getAttribute('src')?.startsWith(`/files/${encodeURIComponent(id)}/thumbnail.jpg`)) i.src = src('thumbnail.jpg'); for (const i of document.querySelectorAll('#detail img.sends')) i.src = src('thumbnail.jpg'); const film = root_.isConnected && document.querySelector('#detail .review video'); if (film && !film.currentTime && film.paused) film.poster = src('thumbnail.jpg'); }
    function send(what) { asked += 1; const turn = asked; error.textContent = ''; bad = ''; root_.classList.add('busy'); busy = busy.then(async () => { try { now = await api(path(id), what); if (turn === asked) { draw(); elsewhere(); } window.thumbnails.onChange?.(v, now); } catch (e) { bad = e.message; if (turn === asked) { error.textContent = e.message; if (now) draw(); } } finally { if (turn === asked) root_.classList.remove('busy'); } }); return busy; }
    const flush = () => { if (!timer) return; clearTimeout(timer); timer = null; const text = typed.value.trim(); if (text && text !== now.words) send({ words: text }); else if (text) { bad = ''; error.textContent = ''; } };
    typed.oninput = () => { count(); clearTimeout(timer); timer = setTimeout(flush, 700); if (!typed.value.trim()) { bad = 'Type the words for the thumbnail first.'; } }; typed.onblur = flush; typed.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); flush(); } };
    tick.onchange = () => send({ checked: tick.checked }); over.onchange = () => send({ over: over.checked, choice: 'own' });

    /* your own pictures */
    async function pictures_() { shelf = (await api('/media')).items.filter((m) => m.kind === 'picture'); list.replaceChildren(...shelf.map((m) => { const b = el('button', { type: 'button', title: m.name, onclick: () => send({ picture: m.id, choice: 'own' }) }, el('img', { src: `/media/file/${m.id}/thumb`, alt: m.name })); b.dataset.id = m.id; b.classList.toggle('on', now.choice === 'own' && now.picture?.id === m.id); return b; })); }
    mine.ontoggle = () => { if (mine.open) pictures_().catch((e) => { error.textContent = e.message; }); };
    async function take(f) {
      if (f.size > PICTURE) throw new Error('Over 60 MB. Save a smaller copy and add that.'); const r = await fetch(`/api/media?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/octet-stream' }, body: f }); const got = await r.json(); if (!r.ok) throw new Error(got.error); let item = got.item;
      while (!item) { await wait(400); const all = await api('/media'); const mineNow = all.arriving.find((a) => a.id === got.arriving); if (mineNow?.error) throw new Error(mineNow.error); if (mineNow?.done) item = all.items.find((m) => m.id === mineNow.done); if (!mineNow) throw new Error('That picture didn\'t arrive. Try it again.'); }
      if (item.kind !== 'picture') throw new Error('That is a video. Choose a picture for the thumbnail.'); await pictures_(); await send({ picture: item.id, choice: 'own' });
    }
    file.onchange = async () => { const [f] = file.files; file.value = ''; if (!f) return; error.textContent = ''; root_.classList.add('busy'); put_(note, 'Reading your picture'); try { await take(f); } catch (e) { error.textContent = e.message; draw(); } finally { root_.classList.remove('busy'); } };

    boxes.set(id, { root: root_, async settle() { flush(); await busy; if (!root_.isConnected || !now) return; if (bad) throw new Error(`Thumbnail: ${bad}`); if (now.pending) throw new Error('The words on the thumbnail say something the video doesn\'t. Change them, or tick the box under them.'); } });
    note.textContent = 'Getting the thumbnails'; busy = api(path(id)).then((r) => { now = r; draw(); }, (e) => { note.textContent = ''; error.textContent = e.message; body.hidden = false; body.replaceChildren(el('img', { src: `/files/${encodeURIComponent(id)}/thumbnail.jpg`, alt: 'The thumbnail of this video', className: 'thumb-one' })); });
    return root_;
  }
  // Approving waits for this, so words typed a moment ago are the ones that get approved.
  window.thumbnails = { chooser, settle: async (id) => { await boxes.get(id)?.settle(); }, onChange: null };
})();
