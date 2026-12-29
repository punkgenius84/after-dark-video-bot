// The Make page, pressed in the order a person does it: record, stop, listen, tick, make. And the other
// orders too. Every button that is off has to say why, and come on by itself when that is over.
import { nap, openPage, skip } from './page.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../utils/config.js';

test('your voice in Setup and a recording on Make, while the bot is busy with a voice download', { skip }, async (t) => {
  const p = await openPage('#setup'); t.after(p.shut); const { $, until, press } = p; const tape = async (id) => { press(id); await nap(400); press(id); await until(() => !$('take').hidden && !$('rec').disabled, 'the recording'); };
  p.busy('Getting the free voice'); await until(() => $('take-use').disabled, 'the bot to be busy'); await tape('#rec'); $('take-play').play(); $('take-mine').click(); assert.ok($('take-use').disabled); assert.match($('take-wait').textContent, /^Getting the free voice.*comes on by itself/);
  p.done(); await until(() => !$('take-use').disabled, 'the button to come back'); assert.equal($('take-mine').checked, true, 'the tick stays'); assert.equal($('take-wait').textContent, ''); press('#take-use'); await nap(100); assert.deepEqual(p.sent('/api/setup/use-take'), [{ mine: true, from: '' }]);
  // Ticked before it was played, recorded again, ticked again.
  await tape('#rec'); assert.equal($('take-mine').checked, false, 'a new recording asks again'); $('take-mine').click(); $('take-play').play(); assert.ok(!$('take-use').disabled); press('#take-use'); await nap(100); assert.equal(p.sent('/api/setup/use-take').length, 2);
  p.busy('Adding your voice'); p.w.location.hash = '#make/talk'; await until(() => /Adding your voice/.test($('go-wait').textContent), 'the reason'); press('Record my voice'); await nap(400); press('Stop'); await until(() => p.find('Record my voice again'), 'the recording');
  for (const tab of ['script', 'topic', 'over', 'trends', 'talk']) { p.tab(tab); await nap(30); assert.ok(tab === 'trends' ? $('trends-pick').disabled : !p.on(), tab); assert.match($('needs').hidden || tab === 'trends' ? $('go-wait').textContent : $('needs-text').textContent, tab === 'topic' ? /^Adding your voice|needs an AI writer/ : /^Adding your voice/, tab); }
  p.done(); await until(p.on, 'the button to come back'); assert.equal($('go-wait').textContent, ''); press('#go'); await nap(100); assert.equal(p.sent('/api/talk').length, 1); assert.deepEqual(p.errors, []);
});

test('My recording in every order', { skip }, async (t) => {
  const p = await openPage('#make/talk'); t.after(p.shut); const { $, d, until, press } = p; const again = 'Record my voice again'; const tape = async (name) => { press(name); await until(() => p.find('Stop'), 'the recorder'); assert.ok(!p.on(), 'it would send the old one'); assert.match($('shape-hint').textContent, /Press Stop/); await nap(300); press('Stop'); await until(() => p.find(again), 'the recording'); };
  assert.ok(!p.on()); assert.match($('shape-hint').textContent, /Record yourself or pick a file/); await tape('Record my voice'); assert.ok(p.on());
  const player = d.querySelector('#by-talk audio'); player.play(); press('input[name=format][value=short]'); $('effects').click(); assert.equal(d.querySelector('#by-talk audio'), player, 'ticking a box stopped what you listen to');
  p.type('talk-title', 'Mine'); const button = p.find(again); p.leave('talk-title'); assert.ok(button.isConnected, 'a press right after typing would be lost'); await tape(again); assert.ok(p.on());
  for (const tab of ['script', 'topic', 'over', 'trends', 'talk']) p.tab(tab); assert.ok(p.on()); assert.ok(d.querySelector('#by-talk audio')); p.w.location.hash = '#setup'; await nap(150); p.w.location.hash = '#make'; await nap(150); assert.ok(p.on());
  press(again); await until(() => p.find('Stop'), 'the recorder'); p.tab('script'); assert.ok(p.on()); p.tab('talk'); assert.ok(!p.on()); await nap(300); press('Stop'); p.tab('topic'); await nap(1500); p.tab('talk'); await until(p.on, 'what came in meanwhile');
  // A recording that nobody used yet isn't thrown away by Quit without a question.
  press('#quit-open'); await until(() => $('quit').open, 'the question'); assert.match($('quit').textContent, /recording that isn't used yet/); assert.ok($('quit-save').hidden); press('#quit-stay');
  press('#go'); await nap(100); assert.equal(p.sent('/api/talk')[0].title, 'Mine'); assert.ok(!p.on(), 'it is on its way'); assert.deepEqual(p.errors, []);
});

test('Voice over, your scripts, and changing a video', { skip }, async (t) => {
  const p = await openPage('#make/over'); t.after(p.shut); const { $, d, until, press, type } = p; const post = (to, body) => p.w.fetch(to, { method: 'POST', headers: { 'X-Agent-Key': p.KEY, 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' }, body: Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  type('over-title', 'My trail'); type('over-words', 'One line. Two lines.'); assert.ok(!p.on()); assert.match($('shape-hint').textContent, /Add the video/); p.tab('script'); assert.ok(p.on());
  press('#script-paste'); $('paste-text').value = 'The first thing is about locks.\n\nThe second one is about keys.'; $('paste-name').value = 'Locks'; $('paste-form').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true })); await until(() => p.find('Change the parts'), 'the parts'); assert.ok(p.on()); assert.equal(d.querySelector('input[name=script]:checked').value, 'locks.txt'); press('Change the parts'); assert.ok(p.on()); press('Keep these parts'); await until(() => p.find('Change the parts'), 'the parts'); assert.ok(p.on());
  fs.writeFileSync(path.join(paths.scripts, 'empty.txt'), ''); p.tick(); const empty = await until(() => d.querySelector('input[name=script][value="empty.txt"]'), 'the empty file'); empty.click(); assert.ok(!p.on()); assert.match($('frame-note').textContent, /empty/); d.querySelector('input[name=script][value="sim-swap.md"]').click(); assert.ok(p.on());
  const v = p.db.createVideo({ title: 'An older one', writtenBy: 'Gemini' }); fs.mkdirSync(v.folder, { recursive: true }); fs.copyFileSync(path.join(paths.scripts, 'sim-swap.md'), path.join(v.folder, 'script.md')); fs.writeFileSync(path.join(v.folder, 'video.mp4'), 'x'); p.db.update(v.id, { status: 'draft', details: { seconds: 60, format: 'wide', voice: 'am_michael', theme: 'cork', face: 'off', pages: [] } }); p.tick(); await nap(300);
  await p.w.changeIt.start(v.id); await nap(200); assert.equal($('go').textContent, 'Make it again'); assert.ok(p.on()); type('change-text', ''); assert.ok(!p.on()); assert.match($('shape-hint').textContent, /empty/); type('change-text', '## One\nSome other words.'); assert.ok(p.on()); press('#go'); await until(() => !p.w.changeIt.open(), 'it to be sent'); assert.equal(p.sent('/api/make').at(-1).again.id, v.id); assert.equal($('go').textContent, 'Make this video'); assert.ok(p.on());
  await p.w.changeIt.start(v.id); await nap(200); await post(`/api/videos/${v.id}/delete`, {}); p.tick(); await until(() => !p.w.changeIt.open(), 'the deleted one to go'); assert.equal($('go').textContent, 'Make this video'); assert.deepEqual(p.errors, []);
});

// Without a stand-in browser too: a button that waits for the bot has to come on again.
test('no button is switched off for good because the bot was busy once', () => {
  const folder = path.join(paths.root, 'dashboard'); for (const f of fs.readdirSync(folder).filter((x) => x.endsWith('.js'))) { const text = fs.readFileSync(path.join(folder, f), 'utf8'); for (const m of text.matchAll(/disabled: Boolean\(state\??\.job\)/g)) { const around = text.slice(Math.max(0, m.index - 260), m.index + 420); assert.ok(/idle\(|dataset\.idle/.test(around), `${f}: ${text.slice(m.index - 90, m.index + 60)}`); } }
});

test('Setup says why, beside every button that is off while the bot makes a video', { skip }, async (t) => {
  fs.mkdirSync(paths.config, { recursive: true }); const at = (f) => path.join(paths.config, f); fs.writeFileSync(at('client_secret.json'), '{"installed":{"client_id":"a","client_secret":"b"}}'); fs.writeFileSync(at('tokens.json'), '{"refresh_token":"made-up"}'); t.after(() => { for (const f of ['client_secret.json', 'tokens.json']) fs.rmSync(at(f), { force: true }); });
  const p = await openPage('#setup'); t.after(p.shut); const { $, d, until, press } = p; const add = await until(() => $('channel-add') && !$('channel-add').hidden && $('channel-add'), 'the button'); const off = () => [...d.querySelectorAll('#st-free button, #st-youtube button, #channels > button, #copiers input, #take-use, #update-get, #update-back')].filter((b) => b.disabled && !b.closest('[hidden]'));
  // The new privacy box isn't ticked yet: that is the reason, and a finished video doesn't change it.
  await until(() => add.disabled && $('channels-wait').textContent === 'Tick the box above first.', 'the box as the reason'); assert.ok(!$('consent').hidden); $('agree').click(); await until(() => !add.disabled, 'the buttons'); assert.equal($('channels-wait').textContent, ''); assert.match($('channel-keeps').textContent, /You keep the channel you have, and you don't sign out/);
  p.busy('Making a video'); await until(() => add.disabled, 'the bot to be busy'); assert.match($('channels-wait').textContent, /^Making a video, 40%\. These buttons come on by themselves/); assert.ok($('signin-again').disabled); assert.ok(off().length >= 2); for (const b of off()) assert.match([...b.closest('.station').querySelectorAll('.holding')].map((x) => (x.closest('[hidden]') ? '' : x.textContent)).join(''), /^Making a video/, b.id || b.name);
  assert.match($('free-wait').textContent, /^Making a video.*This button comes on/); assert.ok(d.querySelector('input[name=copier]').disabled); assert.match($('copier-wait').textContent, /^Making a video/);
  p.done(); await until(() => !add.disabled, 'the buttons to come back'); for (const id of ['channels-wait', 'free-wait', 'copier-wait', 'signin-wait', 'again-wait']) assert.equal($(id).textContent, '', id); assert.equal(off().length, 0);
  // Not connected yet: the first sign-in says it too.
  fs.rmSync(at('tokens.json')); fs.rmSync(at('client_secret.json')); press('#recheck'); await until(() => /file from step 4/.test($('signin-wait').textContent), 'the missing file'); await until(() => $('channels-wait').hidden && $('channel-keeps').hidden, 'the channel part to go'); fs.writeFileSync(at('client_secret.json'), '{"installed":{"client_id":"a","client_secret":"b"}}'); p.busy('Making a video'); press('#recheck'); await until(() => /^Making a video/.test($('signin-wait').textContent), 'the reason'); assert.ok($('signin').disabled); p.done(); assert.deepEqual(p.errors, []);
});
