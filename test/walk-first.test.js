// A brand new folder on a PC with nothing in it, the way somebody has it who just downloaded the bot.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LOCKS, nap, skipWalk as skip, walk } from './walk.js';

const NEW = { voice: false, key: false, settings: null, scripts: null }; const PAGES = ['#make/trends', '#make/topic', '#make/script', '#make/talk', '#make/react', '#make/over', '#week', '#videos', '#setup', '#howto', '#channel'];
test('in a new folder every button works, or says why it is off', { skip }, async (t) => {
  const me = await walk(NEW); t.after(me.gone); await me.page(''); assert.equal(me.w.location.hash, '#setup', 'it starts where there is something to do'); const quiet = []; const wrong = [];
  for (const h of PAGES) { await me.go(h); await nap(500); for (const [b, said] of me.off()) if (!said) quiet.push(`${h}: ${b}`); if (/make\/(?:topic|script|over)/.test(h)) assert.match(me.text('#needs'), /needs a voice.*Get the free voices/, h); } assert.deepEqual(quiet, []);
  for (const h of PAGES.slice(1)) wrong.push(...(await me.pressAll(h, { but: /^(?:Get the free voices|Save)$/ })).wrong.map((x) => `${h} ${x}`)); assert.deepEqual(wrong, []); assert.deepEqual(me.errors, []);
});
test('the first setup, from nothing to a finished video', { skip }, async (t) => {
  const me = await walk(NEW); t.after(me.gone); await me.page(''); await me.until(() => /Two steps are needed/.test(me.text('#setup-note')), 'what to do'); me.type('#set-channel', '@NewChannel'); await me.press('#channel-form button'); await me.until(() => /Saved as @NewChannel/.test(me.text('#channel-state')), 'the name');
  // The download can't be reached: it says so in plain words, and the button is there again.
  await me.press('Get the free voices'); await me.settled(); assert.match(me.text('#job, .bar, [role=status], .error'), /download failed/i); assert.equal(me.see('#free-button').disabled, false); const here = path.join(me.home, 'models'); fs.rmSync(here, { recursive: true }); fs.symlinkSync(process.env.MODELS_DIR, here, 'junction');
  await me.press('Check again'); await me.until(() => /ready to make videos/.test(me.text('#setup-note')), 'to be ready'); me.d.querySelector('#st-writer .opener').click(); await nap(200); me.type('#key', 'short'); await me.press('Test and save'); await me.until(() => /doesn't look like a whole key/.test(me.errs()), 'the no'); me.type('#key', `AIza${'x'.repeat(35)}`); await me.press('Test and save'); await me.until(() => /Ready, using Gemini/.test(me.text('#writer-state')), 'the key'); assert.match(fs.readFileSync(me.at('.env'), 'utf8'), /GEMINI_API_KEY=AIzax/);
  await me.press('Make your first video'); assert.match(me.w.location.hash, /^#make/); fs.writeFileSync(me.at('my-scripts', 'locks.md'), LOCKS); await me.go('#videos'); await me.pick('locks.md'); me.d.querySelector('input[name=format][value=short]').click(); await me.press('#go'); const [v] = (await me.settled()).videos; assert.equal(v.status, 'draft', v.error); assert.deepEqual(me.errors, []);
});
