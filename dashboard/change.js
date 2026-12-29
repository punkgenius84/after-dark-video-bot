// "Change it" on a video: Make opens with what it was made with filled in. You change what you want
// and make it again. The old one stays until you delete it. It uses the helpers of app.js.
(() => {
  let c = null; let keep = false; let text = null; let starting = 0; // c: what the server says about the video. text: the words, once you typed in them
  const set = (name, value) => { const i = [...document.querySelectorAll(`input[name=${name}]`)].find((x) => x.value === value); if (i && !i.disabled) { i.checked = true; touched.add(name); } };
  const TABS = { topic: 'topic', script: 'script', over: 'over', talk: 'talk', react: 'react' }; const can = () => c && ['topic', 'script'].includes(c.kind);

  async function start(id, say = (t) => put('make-error', t)) {
    say(''); const turn = starting += 1; let got; try { got = await api(`/videos/${encodeURIComponent(id)}/choices`); } catch (error) { say(error.message); return false; } if (turn !== starting) return false;
    if (got.no) { say(got.no); return got; } c = got; keep = can(); text = null; scene = 0;
    composer.length = { ...composer.length, ...(c.length ? { [c.format]: c.length } : {}) }; go(`#make/${TABS[c.kind]}`); pickTab(TABS[c.kind]); set('format', c.format); composer(); for (const k of ['theme', 'voice', 'face', 'footage']) if (c[k]) set(k, c[k]); for (const k of ['music', 'volume', 'captions']) if (c.sound[k]) set(k, c.sound[k]); $('effects').checked = Boolean(c.sound.effects); if (c.length) set('length', c.length);
    if (c.kind === 'topic') { $('topic').value = c.topic || c.title; $('angle').value = c.take; $('sources').value = c.pages.join('\n'); } if (c.kind === 'script' && c.script) set('script', c.script); if (c.kind === 'react') window.reaction.fill(c); if (c.kind === 'over') window.ownFiles.fill(c.over, { title: c.title, script: c.script }); draw(); window.channelsPart?.make.set(state?.videos.find((v) => v.id === id)?.madeFor); changed(); $('changing').scrollIntoView?.({ block: 'nearest' }); return got;
  }
  function stop() { if (!c) return; if (c.kind === 'react') window.reaction?.leave(); c = null; keep = false; text = null; starting += 1; draw(); }
  const chips = (now, list, press) => { const box = el('div', { className: 'chips' }, ...list.map(([value, label]) => el('label', {}, el('input', { type: 'radio', name: 'change-words', value, checked: value === now, onchange: () => press(value) }), el('span', { textContent: label })))); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'The words'); return box; };
  function draw() {
    const box = $('changing'); box.hidden = !c; if (!c) { box.replaceChildren(); return; } const quit = el('button', { type: 'button', className: 'quiet', textContent: 'Leave it as it is', onclick: () => { stop(); changed(); } });
    const words = keep && el('textarea', { id: 'change-text', rows: 14, spellcheck: true, value: text ?? c.text, oninput: () => { text = words.value; preview(); } }); if (words) words.setAttribute('aria-label', 'The words of this video');
    box.replaceChildren(...[el('div', { className: 'head' }, el('h2', {}, el('b', { className: 'step-no', textContent: '1' }), `Change "${c.title}"`), quit),
      can() && chips(keep ? 'keep' : 'new', [['keep', 'Keep its words'], ['new', c.kind === 'topic' ? 'Write it new' : 'Use a script from my folder']], (v) => { keep = v === 'keep'; scene = 0; draw(); changed(); }),
      keep && el('details', { className: 'fold', open: text !== null }, el('summary', { textContent: 'Read the words, or change some' }), el('p', { className: 'hint', textContent: 'A line with ## starts a scene, and the words under it are spoken. Lines in square brackets say what kind of picture it is, so leave those.' }), words),
      c.kind === 'topic' && !keep && el('p', { className: 'hint', textContent: 'The AI writes a new script about it. Change the topic, your take or the length below.' }),
      c.kind === 'react' && el('p', { textContent: 'Both videos are kept. Stand somewhere else, change the size, or add a move.' }),
      c.kind === 'talk' && el('p', { textContent: c.typed ? 'Your script and what you asked for in it are kept. Change the look and the sound, then look over your list again.' : 'Your recording and what you asked for are kept. Change the look and the sound, then look over your list again.' }),
      c.gone && el('p', { className: 'hint todo', textContent: 'The video you talked over isn\'t with your files here any more. Add it again below.' }),
      c.status === 'uploaded' && el('p', { className: 'hint', textContent: 'The one on YouTube stays as it is. This becomes a new video.' })].filter(Boolean));
  }
  async function send() {
    if (c.kind === 'talk') { const { id } = c; const { voice, ...rest } = choices(); await api(`/videos/${encodeURIComponent(id)}/choices`, { ...rest, ...(c.typed ? { voice } : {}) }); stop(); changed(); await refresh(); go(`#video/${encodeURIComponent(id)}`); return; }
    await api('/make', { ...choices(), again: { id: c.id, ...(text === null ? {} : { text }) } }); stop(); changed();
  }
  // On a card and on a video's page.
  function button(v, note, className = '') {
    const b = el('button', { type: 'button', className, textContent: 'Change it', title: `Change "${v.title}" and make it again` });
    b.onclick = async () => { b.disabled = true; note.replaceChildren(); let said = ''; const got = await start(v.id, (t) => { said = t; }); b.disabled = false; if (said) { note.replaceChildren(said, ...(got?.open ? [' ', el('a', { href: `#video/${encodeURIComponent(got.open)}`, textContent: 'Open the long video' })] : [])); note.scrollIntoView?.({ block: 'nearest' }); } }; return b;
  }
  // now: a video goes out as it is, in other clothes. A new script or another video of yours goes the normal way.
  const now = () => (c && (keep || c.kind === 'talk') ? c : null);
  // One that was deleted meanwhile can't be made again.
  const tick = () => { if (c && state && !state.videos.some((v) => v.id === c.id)) { stop(); changed(); } };
  window.changeIt = { start, tick, stop: () => { stop(); }, open: () => Boolean(c), now, keeps: () => Boolean(now()), film: () => Boolean(c?.film), ready: () => Boolean(c) && (c.kind === 'talk' || (text ?? c.text).trim() !== ''), button: () => (c?.kind === 'talk' ? 'Look over my list' : 'Make it again'), send, on: button };
})();
