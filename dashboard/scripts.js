// My script: pasting one in, opening the folder, and how a file without marks is cut into parts. You
// see the parts before anything is made, with every line that isn't read out loud. It uses the
// helpers of app.js, which loads first.
(() => {
  const box = $('split'); let now = null; let open = false; let turn = 0; const fail = (error) => put('scripts-error', error.message); const url = (name) => `/scripts/${encodeURIComponent(name)}`;
  const words = (p) => p.text.split(/\s+/).length; const short = (t) => (t.length > 150 ? `${t.slice(0, 148).replace(/\s+\S*$/, '')} ...` : t);

  function left(list) {
    if (!list.length) return null; const d = el('details', { className: 'split-left' }, el('summary', { textContent: `${list.length} ${list.length === 1 ? 'line isn\'t' : 'lines aren\'t'} read out loud` }), el('ul', {}, ...list.map((l) => el('li', {}, el('b', { textContent: l.text }), ` ${l.why}, line ${l.line}`)))); return d;
  }
  function view() {
    box.replaceChildren(el('div', { className: 'head' }, el('h3', { textContent: `Cut into ${now.parts.length} ${now.parts.length === 1 ? 'part' : 'parts'}` }), el('p', { className: 'hint', textContent: 'Your words stay exactly as you wrote them.' }), el('button', { type: 'button', className: 'quiet', textContent: 'Change the parts', onclick: () => { open = true; edit(); } })),
      ...[left(now.left)].filter(Boolean), el('ol', { className: 'split-parts' }, ...now.parts.map((p, i) => el('li', {}, el('button', { type: 'button', className: 'link', textContent: p.heading, title: 'Show this part', onclick: () => { scene = i; preview(); } }), el('span', { textContent: short(p.text) })))));
  }
  function edit() {
    const title = el('input', { value: now.title, maxLength: 100 }); title.setAttribute('aria-label', 'Title'); const list = el('ol', { className: 'split-edit' }); const said = el('p', { className: 'error' }); said.setAttribute('role', 'alert');
    const number = () => { [...list.children].forEach((li, i) => { li.querySelector('.join').hidden = i === 0; }); };
    const row = (p, was) => {
      const head = el('input', { value: p.heading, maxLength: 90 }); head.setAttribute('aria-label', 'On the screen'); const text = el('textarea', { value: p.text, rows: Math.min(9, Math.max(3, Math.ceil(p.text.length / 85))), spellcheck: true }); text.setAttribute('aria-label', 'The words'); const li = el('li', {}, el('div', { className: 'row' }, head, el('button', { type: 'button', className: 'link join', textContent: 'Join with the one above', onclick: () => { const above = li.previousElementSibling; const t = above.querySelector('textarea'); t.value = `${t.value.trim()}\n${text.value.trim()}`; li.remove(); number(); t.focus(); } })), text); li.read = () => ({ heading: head.value, text: text.value, was }); return li;
    };
    list.append(...now.parts.map(row)); number(); const save = el('button', { type: 'button', className: 'use', textContent: 'Keep these parts' });
    save.onclick = async () => { save.disabled = true; said.textContent = ''; try { now = await api(`${url(now.file)}/parts`, { title: title.value, parts: [...list.children].map((li) => li.read()) }); open = false; view(); await refresh(); } catch (error) { said.textContent = error.message; save.disabled = false; } };
    box.replaceChildren(el('div', { className: 'head' }, el('h3', { textContent: 'Change the parts' })), el('p', { className: 'hint', textContent: 'The top line of each part goes on the screen, and the words under it are read out loud. A blank line cuts a part in two. Your file stays as you wrote it.' }), el('label', { className: 'field' }, 'Title', title), list, said,
      el('div', { className: 'row' }, save, el('button', { type: 'button', className: 'link', textContent: 'Leave it as it was', onclick: () => { open = false; view(); } }), ...(now.changed ? [el('button', { type: 'button', className: 'link', textContent: 'Cut it up again for me', onclick: async () => { try { now = await api(`${url(now.file)}/parts`, { again: true }); open = false; view(); await refresh(); } catch (error) { said.textContent = error.message; } } })] : [])));
  }
  // Follows what is picked on the list. Not while you are typing in it.
  async function tick() {
    const s = picked('from') === 'script' && !window.changeIt?.open() ? state?.about.find((x) => x.file === picked('script')) : null; const sign = s?.plain && !s.problem ? `${s.file}|${s.version}` : ''; if (box.dataset.now === sign) return; if (open && sign && now?.file === s.file) return; box.dataset.now = sign; open = false; if (!sign) { box.hidden = true; box.replaceChildren(); now = null; return; }
    const mine = turn += 1; try { const got = await api(url(s.file)); if (mine !== turn) return; now = got; box.hidden = false; view(); } catch { box.dataset.now = ''; box.hidden = true; }
  }
  $('script-folder').onclick = async () => { put('scripts-error', ''); try { await api('/scripts/folder', {}); } catch (error) { fail(error); } };
  const form = $('paste-form'); $('script-paste').onclick = () => { form.hidden = !form.hidden; put('scripts-error', ''); if (!form.hidden) $('paste-text').focus(); }; $('paste-shut').onclick = () => { form.hidden = true; };
  form.onsubmit = async (e) => { e.preventDefault(); put('scripts-error', ''); try { const { file } = await api('/scripts/paste', { text: $('paste-text').value, name: $('paste-name').value }); form.reset(); form.hidden = true; await refresh(); const i = [...document.querySelectorAll('input[name=script]')].find((x) => x.value === file); if (i) { i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); } tick(); } catch (error) { fail(error); } };
  document.addEventListener('change', (e) => { if (['script', 'from'].includes(e.target?.name)) tick(); });
  // Back from Notepad or the folder: look right away.
  window.addEventListener('focus', () => { refresh(); });
  window.scriptParts = { tick };
})();
