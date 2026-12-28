// What YouTube's rules for apps ask for: people agree to the privacy policy and YouTube's
// terms before the bot uses their account, and can take that back in one press.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { loadSettings, paths, saveSettings } from './config.js';
import { getAuth, signedIn } from './youtube-auth.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('youtube'); export const POLICY = '2026-12-28-2'; // change it when PRIVACY.md changes in a way people have to agree to again
export const agreed = () => loadSettings().agreedPolicy === POLICY;
export const agree = () => saveSettings({ agreedPolicy: POLICY, agreedAt: new Date().toISOString() });
export function needAgreement() { if (!agreed()) throw new UserError('First read the privacy policy and tick the box in Setup, in the YouTube part. In the command window: node cli.js signin --agree yes', 'needs_answer'); }

function forgetNumbers(db) { db.db.exec('DELETE FROM stats'); for (const t of ['trend_looks', 'trend_names', 'trend_now', 'channel_numbers', 'channel_who']) try { db.db.exec(`DELETE FROM ${t}`); } catch { /* that page was never opened */ }
  try { db.db.exec("UPDATE week_days SET data = json_remove(data, '$.key')"); } catch { /* no week was ever planned */ }
  // Topics that came from the channel's own keywords, and which video a trend draft began with.
  if (loadSettings().trendTopicsBy === 'channel') saveSettings({ trendTopics: [], trendTopicsBy: '' });
  for (const v of db.videos()) { const d = v.details; if (!d?.trend?.key && !d?.plan?.trend?.key) continue; const next = structuredClone(d); delete next.trend?.key; delete next.plan?.trend?.key; db.update(v.id, { details: next }); }
}

// Somebody can also end the permission on Google's own page, and then the bot isn't told. So it
// asks once a day. If Google has said no for 25 days, what YouTube told the bot is deleted.
export async function checkPermission({ db, now = Date.now(), isSignedIn = signedIn, ask = () => getAuth().getAccessToken() }) {
  if (!isSignedIn()) return 'off'; try { await ask(); } catch (error) {
    if (!/invalid_grant/.test(`${error.message} ${JSON.stringify(error.response?.data ?? '')}`)) return 'unknown'; // no internet, for one
    const lost = Date.parse(loadSettings().signInLostAt ?? ''); if (Number.isNaN(lost)) { saveSettings({ signInLostAt: new Date(now).toISOString() }); return 'lost'; }
    if (now - lost < 25 * 86400000) return 'lost'; forgetNumbers(db); log.info('Your YouTube sign-in ended weeks ago, so the numbers saved with it are deleted.'); return 'deleted';
  }
  if (loadSettings().signInLostAt) saveSettings({ signInLostAt: '' }); return 'fine';
}

// Ends the permission at Google, then deletes the sign-in and what YouTube told the bot.
export async function disconnect({ db, fetchImpl = fetch }) {
  const file = path.join(paths.config, 'tokens.json'); let tokens = null; try { tokens = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not signed in, or a damaged file */ } let ended = false; const token = tokens?.refresh_token ?? tokens?.access_token;
  if (token) try { const r = await fetchImpl('https://oauth2.googleapis.com/revoke', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) }); ended = r.ok || /invalid_token/.test(await r.text()); } catch { /* said below */ }
  fs.rmSync(file, { force: true }); fs.rmSync(`${file}.old`, { force: true }); forgetNumbers(db);
  saveSettings({ agreedPolicy: '', discordPosts: false, signInLostAt: '' }); log.ok('Disconnected from YouTube.'); return { ended };
}

export function consentRoutes({ db, jobs, fetchImpl = fetch }) {
  const r = express.Router(); r.get('/', (req, res) => { res.json({ agreed: agreed() }); });
  r.post('/agree', (req, res) => { if (req.body?.yes !== true) throw new UserError('Tick the box first.', 'needs_answer'); agree(); res.json({ agreed: true }); });
  r.post('/disconnect', async (req, res) => { if (jobs.current) throw new UserError(`Still busy: ${jobs.current.kind}. Wait for it to finish.`, 'busy'); res.json(await disconnect({ db, fetchImpl })); });
  return r;
}
