// What YouTube's rules for apps ask for: people agree to the privacy policy and YouTube's
// terms before the bot uses their account, and can take that back in one press.
import express from 'express';
import { forgetNumbers } from './channel.js';
import { aboutChannels, changeChannel, channels, dropAll, dropChannel, FIRST, fillIn, makeMain, nameOf, tokensOf, whoAmI } from './channels.js';
import { loadSettings, saveSettings } from './config.js';
import { afterRemoval, ownNow } from './made-for.js';
import { getAuth, hasEnded, tidyClients } from './youtube-auth.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('youtube'); export const POLICY = '2026-12-29'; // change it when PRIVACY.md changes in a way people have to agree to again
export const agreed = () => loadSettings().agreedPolicy === POLICY;
export const agree = () => saveSettings({ agreedPolicy: POLICY, agreedAt: new Date().toISOString() });
export function needAgreement() { if (!agreed()) throw new UserError('First read the privacy policy and tick the box in Setup, in the YouTube part. In the command window: node cli.js signin --agree yes', 'needs_answer'); }

// What Trends read was asked for with the main channel's sign-in, so it goes with that one.
function forgetTrends(db) { for (const t of ['trend_looks', 'trend_names', 'trend_now']) try { db.db.exec(`DELETE FROM ${t}`); } catch { /* that page was never opened */ }
  try { db.db.exec("UPDATE week_days SET data = json_remove(data, '$.key')"); } catch { /* no week was ever planned */ }
  // Topics that came from the channel's own keywords, and which video a trend draft began with.
  if (loadSettings().trendTopicsBy === 'channel') saveSettings({ trendTopics: [], trendTopicsBy: '' });
  for (const v of db.videos()) { const d = v.details; if (!d?.trend?.key && !d?.plan?.trend?.key) continue; const next = structuredClone(d); delete next.trend?.key; delete next.plan?.trend?.key; db.update(v.id, { details: next }); }
}

// A new short-lived token shows if Google still knows the sign-in. An old one could be good for another hour.
const askGoogle = async (c) => { const auth = getAuth(c); if (auth.credentials.refresh_token) auth.setCredentials({ refresh_token: auth.credentials.refresh_token }); await auth.getAccessToken(); return auth; };
const DAY = 86400000;
// Somebody can also end the permission on Google's own page, and then the bot isn't told. So it
// asks once a day, for each channel. If Google has said no for 25 days, what YouTube told the bot
// about that channel is deleted. Names and pictures are read again once a week.
export async function checkPermission({ db, now = Date.now(), ask = askGoogle, who = whoAmI, fetchImpl }) {
  const said = [];
  for (const c of channels()) {
    let auth; try { auth = await ask(c); } catch (error) {
      if (!hasEnded(error)) { said.push('unknown'); continue; } // no internet, for one
      const lost = Date.parse(c.lostAt ?? (c.file === FIRST ? loadSettings().signInLostAt : '') ?? ''); if (Number.isNaN(lost)) { changeChannel(c.file, { lostAt: new Date(now).toISOString() }); said.push('lost'); continue; }
      if (now - lost < 25 * DAY) { said.push('lost'); continue; }
      forgetNumbers(db, { now, list: channels().filter((x) => x.file !== c.file) }); if (c.main) forgetTrends(db); log.info(`The YouTube sign-in of ${nameOf(c)} ended weeks ago, so the numbers saved with it are deleted.`); said.push('deleted'); continue;
    }
    if (c.lostAt) changeChannel(c.file, { lostAt: null }); if (c.file === FIRST && loadSettings().signInLostAt) saveSettings({ signInLostAt: '' }); said.push('fine');
    if (auth && (!c.id || now - c.asked > 7 * DAY)) try { const me = await who(auth); if (me && (!c.id || me.id === c.id)) await fillIn(c.file, me, { now, ...(fetchImpl ? { fetchImpl } : {}) }); } catch { /* the name it has stays */ }
  }
  return said;
}

async function endAtGoogle(c, fetchImpl) {
  const tokens = tokensOf(c); const token = tokens?.refresh_token ?? tokens?.access_token; if (!token) return false;
  try { const r = await fetchImpl('https://oauth2.googleapis.com/revoke', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) }); return r.ok || /invalid_token/.test(await r.text()); } catch { return false; }
}
// Ends every permission at Google, then deletes the sign-ins and what YouTube told the bot.
export async function disconnect({ db, fetchImpl = fetch }) {
  const list = channels(); let ended = list.length > 0; for (const c of list) if (!(await endAtGoogle(c, fetchImpl))) ended = false;
  dropAll(); tidyClients(); saveSettings({ perChannel: {}, topChannel: '' }); forgetNumbers(db, { list: [] }); forgetTrends(db);
  saveSettings({ agreedPolicy: '', discordPosts: false, signInLostAt: '' }); log.ok('Disconnected from YouTube.'); return { ended };
}
// Takes one channel off and keeps the others. Google can end a permission for the whole account it
// belongs to, so a second channel under the same account may go with it. The others are asked right after.
export async function removeChannel({ db, id, fetchImpl = fetch, ask = askGoogle }) {
  const list = channels(); const c = list.find((x) => x.id && x.id === id); if (!c) throw new UserError('That channel isn\'t signed in here anymore. Reload the page.', 'not_found'); if (list.length === 1) return { ...await disconnect({ db, fetchImpl }), lost: [] };
  const ended = await endAtGoogle(c, fetchImpl); const own = ownNow(); dropChannel(c); afterRemoval(c, own); tidyClients(); forgetNumbers(db); if (c.main) forgetTrends(db); log.ok(`${nameOf(c)} is taken off.`);
  const lost = []; for (const x of channels()) try { await ask(x); } catch (error) { if (hasEnded(error)) { changeChannel(x.file, { lostAt: new Date().toISOString() }); lost.push(nameOf(x)); } }
  return { ended, lost };
}

export function consentRoutes({ db, jobs, fetchImpl = fetch }) {
  const r = express.Router(); r.get('/', (req, res) => { res.json({ agreed: agreed() }); });
  r.post('/agree', (req, res) => { if (req.body?.yes !== true) throw new UserError('Tick the box first.', 'needs_answer'); agree(); res.json({ agreed: true }); });
  r.post('/disconnect', async (req, res) => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); res.json(await disconnect({ db, fetchImpl })); });
  // Several channels: which one is the main one (Trends then reads its keywords), and taking one off.
  const id = (req) => String(req.body?.id ?? ''); r.post('/main', (req, res) => { makeMain(id(req)); try { db.db.exec("DELETE FROM trend_looks WHERE topic = ':channel'"); } catch { /* Trends was never opened */ } res.json({ channels: aboutChannels() }); });
  r.post('/remove', async (req, res) => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); const said = await removeChannel({ db, id: id(req), fetchImpl }); setTimeout(() => { checkPermission({ db }).catch(() => {}); }, 600000).unref(); res.json(said); }); // Google can take a few minutes, so it looks once more
  return r;
}
