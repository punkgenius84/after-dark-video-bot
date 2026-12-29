/* The skin picker in Setup. A press changes the page at once, and the bot keeps it in its settings. */
(() => {
  const at = document.getElementById('st-skin'); if (!at) return; const root = document.documentElement;
  const key = document.querySelector('meta[name=agent-key]').content;
  const make = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'data') Object.assign(n.dataset, v); else n[k] = v; n.append(...kids); return n; };
  const ask = async (body) => { const r = await fetch('/api/skins', body ? { method: 'POST', headers: { 'X-Agent-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { 'X-Agent-Key': key } }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
  const $ = (id) => at.querySelector(`#${id}`); let list = null; let saved = ''; let timer = 0;
  const of = (id) => { const c = list.categories.find((x) => x.skins.some((s) => s.id === id)); return [c, c.skins.find((s) => s.id === id)]; };
  const wear = (id) => { root.dataset.cat = of(id)[0].id; root.dataset.skin = id; const [c, s] = of(id); $('skin-state').textContent = `${c.name}, ${s.name}`; };
  // A tiny page: bar, tabs, two boxes, the big button.
  const mini = (cat, id) => make('span', { className: 'mini', data: { cat, skin: id }, ariaHidden: 'true' }, ...['m-bar', 'm-tab on', 'm-tab', 'm-tab', 'm-left', 'm-right', 'm-go', 'm-art'].map((className) => make('i', { className })));
  const keep = (id) => { clearTimeout(timer); timer = setTimeout(async () => { try { saved = (await ask({ skin: id })).skin; $('skin-error').textContent = ''; } catch (error) { wear(saved); show(of(saved)[0].id); $('skin-error').textContent = `The skin wasn't kept: ${error.message}`; } }, 250); };
  function show(cat) {
    const c = list.categories.find((x) => x.id === cat); $('skin-about').textContent = c.about;
    for (const i of $('skin-cats').querySelectorAll('input')) i.checked = i.value === cat;
    $('skin-tiles').replaceChildren(...c.skins.map((s) => make('label', { className: 'skin' }, make('input', { type: 'radio', name: 'skin', value: s.id, checked: s.id === root.dataset.skin }), mini(cat, s.id), make('b', { textContent: s.name }))));
  }
  $('skin-cats').onchange = (e) => show(e.target.value);
  $('skin-tiles').onchange = (e) => { wear(e.target.value); keep(e.target.value); };
  ask().then((got) => { list = got; saved = got.skin; $('skin-cats').replaceChildren(...list.categories.map((c) => make('label', {}, make('input', { type: 'radio', name: 'skin-cat', value: c.id }), make('span', { textContent: c.name })))); wear(saved); show(of(saved)[0].id); }).catch((error) => { $('skin-error').textContent = error.message; });
})();
