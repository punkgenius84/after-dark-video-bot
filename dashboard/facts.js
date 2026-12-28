// The fact check: one setting, shown on Make and on Trends. It is saved as soon as it is pressed.
(() => {
  const SAYS = {
    auto: 'Everyday subjects, like fixing a sink, don\'t need a page. News, money, health, law and anything risky do.',
    on: 'Every subject needs a page to take the facts from. Without one, no video is made.',
    off: 'It doesn\'t look for pages and doesn\'t hold a video up. Only news still needs a page, because the AI can\'t know what happened.'
  };
  const NAMES = [['auto', 'Automatic'], ['on', 'On'], ['off', 'Off']]; let mode = null; let sending = false; const boxes = [...document.querySelectorAll('.fact-switch')];
  const notes = boxes.map((box, i) => {
    const set = el('fieldset', {}, el('legend', { textContent: 'Fact check' }), el('div', { className: 'chips' }, ...NAMES.map(([value, text]) => el('label', {}, el('input', { type: 'radio', name: `fact-check-${i}`, value, onchange: () => save(value) }), el('span', { textContent: text }))))); const hint = el('p', { className: 'hint' }); const error = el('p', { className: 'error' }); error.setAttribute('role', 'alert'); set.append(hint, error); box.append(set); return { hint, error };
  });
  function draw() { boxes.forEach((box, i) => { for (const x of box.querySelectorAll('input')) x.checked = x.value === mode; if (notes[i].hint.textContent !== SAYS[mode]) notes[i].hint.textContent = SAYS[mode] ?? ''; }); }
  async function save(value) {
    const before = mode; mode = value; sending = true; draw(); sums(); for (const n of notes) n.error.textContent = '';
    try { await api('/fact-check', { mode: value }); if (state) state.settings.factCheck = value; } catch (error) { mode = before; draw(); for (const n of notes) n.error.textContent = error.message; } finally { sending = false; sums(); }
  }
  window.factCheck = { set: save, mode: () => mode ?? 'auto', show: (now) => { if (sending || now === mode) return; mode = now; draw(); } };
})();
