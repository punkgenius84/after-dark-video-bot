// The fact check: one setting, shown on Make and on Trends. It is saved as soon as it is pressed.
(() => {
  const SAYS = {
    auto: 'Everyday subjects, like fixing a sink, don\'t need a page. News, money, health, law and anything risky do. When it stops one of those, one button makes it anyway.',
    on: 'Every subject needs a page to take the facts from. Without one it stops, and one button makes the video anyway.',
    off: 'Nothing about a subject holds a video up: not news, money or health, and not a missing page. Without a page it\'s written as commentary, and its page says so.'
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
  // It stopped over its subject: the check goes off and the same one starts again. A day of your week goes through the week.
  async function anyway(j) { if (j.weekDay) { await api('/fact-check', { mode: 'off' }); await api(`/week/days/${j.weekDay}/again`, {}); } else await api('/make-anyway', { startedAt: j.startedAt }); if (state) state.settings.factCheck = 'off'; mode = 'off'; draw(); }
  const stoppedOver = (code, why) => ['no_research', 'needs_page'].includes(code) || (code === 'no_trend' && why === 'content');
  window.factCheck = { anyway, stoppedOver, does: () => (mode === 'off' ? 'Make it again' : 'Turn the fact check off and make it'), set: save, mode: () => mode ?? 'auto', show: (now) => { if (sending || now === mode) return; mode = now; draw(); } };
})();
