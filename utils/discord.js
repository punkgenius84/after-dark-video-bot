// Posts a video's title and link to a Discord channel once YouTube says it is public.
//
// Two promises. Never early: YouTube is asked each time, and only "public" and processed
// counts, whatever was planned. Never twice: the video is written down before the post goes
// out, and if Discord's answer gets lost it isn't sent again until you say so.
import { youtube as youtubeApi } from '@googleapis/youtube';
import { channels } from './channels.js';
import { getAuth, hasEnded, signedIn } from './youtube-auth.js';
import { loadSettings, saveSettings } from './config.js';
import { hideSecrets, Logger, UserError } from './logger.js';

const log = new Logger('discord'); const EVERY = 10 * 60 * 1000;
const SHAPE = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d{1,2}\/)?webhooks\/(\d{15,22})\/([\w-]{50,120})\/?$/;

// The address is a password for that channel. Anyone who has it can post there.
export function readWebhook(given) {
  const m = SHAPE.exec(String(given ?? '').trim()); if (!m) throw new UserError('That isn\'t a Discord webhook address. In Discord, press Copy Webhook URL and paste all of it. It starts with https://discord.com/api/webhooks/');
  return `https://discord.com/api/webhooks/${m[1]}/${m[2]}`;
}
const saved = () => { try { return readWebhook(process.env.DISCORD_WEBHOOK); } catch { return null; } };
export const hasWebhook = () => saved() !== null;

const GONE = 'Discord says this webhook doesn\'t exist anymore. Make a new one in the channel\'s settings and paste it here.';
async function call(url, { fetchImpl, body, timeout = 15000 }) {
  let r; try { r = await fetchImpl(url, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'video-bot', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch (error) {
    // These three mean nothing ever reached Discord. After anything else, it may have.
    const never = ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(error.cause?.code); throw Object.assign(new UserError('Discord didn\'t answer. Check your internet.', 'offline'), { sent: never ? 'no' : 'maybe' });
  }
  let said = null; try { said = JSON.parse((await r.text()).slice(0, 100_000)); } catch { /* not every answer has one */ }
  if (r.ok) return said ?? {};
  if ([401, 403, 404].includes(r.status)) throw Object.assign(new UserError(GONE, 'gone'), { sent: 'no' });
  if (r.status === 429) throw Object.assign(new UserError('Discord asks to wait a little. It is tried again by itself.', 'slow'), { sent: 'no' });
  if (r.status >= 500) throw Object.assign(new UserError('Discord has a problem right now.', 'offline'), { sent: 'maybe' });
  throw Object.assign(new UserError(`Discord didn't take the post (${r.status}${said?.message ? `: ${hideSecrets(said.message).slice(0, 120)}` : ''}).`, 'refused'), { sent: 'no' });
}
// Reads the webhook's name. This posts nothing.
export async function askWebhook(url, { fetchImpl = fetch } = {}) { const w = await call(url, { fetchImpl }); return { name: hideSecrets(String(w.name ?? 'your webhook')).slice(0, 80) }; }

// A title is only text: no bold, no hidden links, and no @everyone.
const flat = (title) => String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200).replace(/([\\*_~`|[\]<@])/g, '\\$1');
export const messageFor = ({ title, youtubeId }) => ({ content: `**New video:** ${flat(title)}\nhttps://youtu.be/${youtubeId}`, allowed_mentions: { parse: [] } });
const post = (body, fetchImpl) => { const url = saved(); if (!url) throw new UserError('Paste your webhook address first.', 'no_webhook'); return call(`${url}?wait=true`, { fetchImpl, body }); };
export const sendTest = ({ fetchImpl = fetch } = {}) => post({ content: 'This is a test from After Dark Video Bot. New videos will show up here once they are public.', allowed_mentions: { parse: [] } }, fetchImpl);

const TABLE = `CREATE TABLE IF NOT EXISTS discord_posts (
  youtube_id TEXT PRIMARY KEY, title TEXT NOT NULL, state TEXT NOT NULL, note TEXT, message_id TEXT, at INTEGER NOT NULL)`;
// before: was public before this was turned on, so it isn't posted. sending, posted.
// unsure: it may have arrived, and only you can tell.
export class DiscordPoster {
  constructor({ db, youtube, fetchImpl = fetch, isSignedIn = signedIn, now = Date.now }) { Object.assign(this, { db, youtube, fetchImpl, isSignedIn, now, problem: null, busy: null }); db.db.exec(TABLE); }
  start() { const go = () => this.check().catch((error) => log.error(error.message, error)); setTimeout(go, 5000).unref(); this.timer = setInterval(go, EVERY); this.timer.unref(); return this; }
  stop() { clearInterval(this.timer); }

  row(id) { return this.db.db.prepare('SELECT * FROM discord_posts WHERE youtube_id = ?').get(id); }
  rows() { return this.db.db.prepare('SELECT * FROM discord_posts WHERE state != \'before\' ORDER BY at DESC LIMIT 10').all(); }
  // True for the one that got to write it down first. That one posts.
  claim(id, title, state = 'sending') { return this.db.db.prepare('INSERT INTO discord_posts (youtube_id, title, state, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(id, title, state, this.now()).changes === 1; }
  set(id, state, note = null, message = null) { this.db.db.prepare('UPDATE discord_posts SET state = ?, note = ?, message_id = ?, at = ? WHERE youtube_id = ?').run(state, note, message, this.now(), id); }
  forget(id) { this.db.db.prepare('DELETE FROM discord_posts WHERE youtube_id = ?').run(id); }
  waiting() { return this.db.videos().filter((v) => v.status === 'uploaded' && v.youtube_id && !this.row(v.youtube_id)); }

  // Which of these does YouTube show to everyone right now?
  // Anybody may see that, so it doesn't matter which of your channels asks. The main one does, or the next if that has ended.
  async publicOnes(ids) {
    if (this.youtube) return this.askWith(this.youtube, ids); const all = channels(); const auths = [...all.filter((c) => c.main), ...all.filter((c) => !c.main)]; if (!auths.length) getAuth();
    for (const [i, c] of auths.entries()) try { return await this.askWith(youtubeApi({ version: 'v3', auth: getAuth(c) }), ids); } catch (error) { if (!hasEnded(error) || i === auths.length - 1) throw error; } return [];
  }
  async askWith(youtube, ids) {
    const found = [];
    for (let i = 0; i < ids.length; i += 50) { const { data } = await youtube.videos.list({ part: ['snippet', 'status'], id: ids.slice(i, i + 50), maxResults: 50 }); for (const v of data.items ?? []) if (v.status?.privacyStatus === 'public' && v.status?.uploadStatus === 'processed') found.push({ id: v.id, title: v.snippet?.title ?? '' }); }
    return found;
  }

  // Videos that are public already aren't news, so they are marked and never posted.
  async turnOn() {
    if (!hasWebhook()) throw new UserError('Paste your webhook address first.', 'no_webhook'); this.problem = null; if (loadSettings().discordPosts === true) return; const old = this.waiting();
    if (old.length) { if (!this.isSignedIn()) throw new UserError('Sign in to YouTube first, so I can see which videos are public already.', 'not_signed_in'); let ones; try { ones = await this.publicOnes(old.map((v) => v.youtube_id)); } catch (error) { log.warn(`YouTube didn't answer: ${error.message}`); throw new UserError('YouTube didn\'t answer, so I can\'t tell which videos are public already. Try again in a minute.', 'offline'); } for (const v of ones) this.claim(v.id, v.title, 'before'); }
    saveSettings({ discordPosts: true });
  }

  check() { this.busy ??= this.#check().finally(() => { this.busy = null; }); return this.busy; }
  async #check() {
    // Left over from a crash in the middle of a post. Nobody knows if it arrived.
    for (const r of this.db.db.prepare('SELECT youtube_id FROM discord_posts WHERE state = \'sending\' AND at < ?').all(this.now() - 120000)) this.set(r.youtube_id, 'unsure', 'The bot was closed while it was posting.');
    if (loadSettings().discordPosts !== true || !hasWebhook() || this.problem?.code === 'gone' || !this.isSignedIn()) return []; const left = this.waiting(); if (!left.length) return [];
    let ones; try { ones = await this.publicOnes(left.map((v) => v.youtube_id)); } catch (error) { log.warn(`Couldn't ask YouTube which videos are public: ${error.message}`); return []; }
    const done = []; for (const v of ones) { if (!this.claim(v.id, v.title)) continue; if (await this.#send(v)) done.push(v.id); else if (this.problem) break; } return done;
  }
  async #send({ id, title }) {
    try { const m = await post(messageFor({ title, youtubeId: id }), this.fetchImpl); this.set(id, 'posted', null, String(m.id ?? '')); this.problem = null; log.ok(`Posted to Discord: ${title}`); return true; } catch (error) {
      if (error.sent === 'maybe') { this.set(id, 'unsure', 'Discord didn\'t say if the post arrived.'); log.warn(`The Discord post for "${title}" may or may not have arrived.`); return false; }
      this.forget(id); this.problem = { code: error.code, text: error.message }; log.warn(`Not posted to Discord: ${error.message}`); return false; // safe to try again
    }
  }
  // Your answer about one that may have arrived.
  async settle(id, arrived) {
    const r = this.row(id); if (r?.state !== 'unsure') throw new UserError('That one is settled already.', 'wrong_state'); if (arrived) { this.set(id, 'posted'); return; }
    if (!(await this.publicOnes([id])).length) throw new UserError('YouTube doesn\'t show that video to everyone right now, so I didn\'t post it.', 'wrong_state');
    if (this.db.db.prepare('UPDATE discord_posts SET state = \'sending\', at = ? WHERE youtube_id = ? AND state = \'unsure\'').run(this.now(), id).changes !== 1) return; await this.#send({ id, title: r.title }); if (this.problem) throw new UserError(this.problem.text, this.problem.code);
  }
}
