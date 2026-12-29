// Sends a finished Short to other places than YouTube. Two ways: by hand, where the bot only gets the
// words and the file ready, or through the owner's own Buffer account.
//
// Three promises. Nothing goes out without a press on that very video, words and place. Never twice: it
// is written down before the post goes, and when an answer gets lost only the owner can say what
// happened. And nothing is sent while this is off, which it is until somebody adds a key.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hasKey, howIsIt, listAccounts, post, sendFile } from './buffer.js';
import { loadSettings } from './config.js';
import { hideSecrets, Logger, UserError } from './logger.js';

const log = new Logger('share'); const MB = 1024 * 1024;
// X counts an address as 23 letters, and an emoji or a Chinese letter as two.
const lettersOnX = (t) => [...t.normalize('NFC').replace(/https?:\/\/\S+/g, 'x'.repeat(23))].reduce((n, c) => { const p = c.codePointAt(0); return n + (p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2); }, 0);
const plain = (t) => t.length; const seen = (t) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(t)].length;
// What each place takes, from Buffer's own help pages, read on December 29, 2026.
export const PLACES = {
  twitter: { name: 'X', letters: 280, count: lettersOnX, least: 0.5, most: 1200, bytes: 512 * MB, about: ({ ai }) => ({ twitter: { isAiGenerated: ai } }) },
  tiktok: { name: 'TikTok', letters: 2200, count: plain, least: 3, most: 600, bytes: 1000 * MB, about: ({ ai, paid }) => ({ tiktok: { isAiGenerated: ai, ...(paid ? { isBrandedContent: true } : {}) } }) },
  instagram: { name: 'Instagram', letters: 2200, count: plain, least: 3, most: 900, bytes: 295 * MB, about: ({ ai }) => ({ instagram: { type: 'reel', shouldShareToFeed: true, isAiGenerated: ai } }) },
  facebook: { name: 'Facebook', letters: 5000, count: plain, least: 3, most: 1200, bytes: 1000 * MB, about: ({ seconds }) => ({ facebook: { type: seconds <= 90 ? 'reel' : 'post' } }) },
  threads: { name: 'Threads', letters: 500, count: seen, least: 1, most: 300, bytes: 1000 * MB },
  linkedin: { name: 'LinkedIn', letters: 3000, count: plain, least: 3, most: 600, bytes: 1000 * MB },
  bluesky: { name: 'Bluesky', letters: 300, count: seen, least: 1, most: 600, bytes: 295 * MB },
};
export const placeOf = (service) => (Object.hasOwn(PLACES, service) ? PLACES[service] : null);

const TABLE = `CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY, video TEXT NOT NULL, service TEXT NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, state TEXT NOT NULL,
  words TEXT NOT NULL, ai INTEGER NOT NULL, file TEXT NOT NULL, post_id TEXT, link TEXT, note TEXT, at INTEGER NOT NULL)`;
// waiting, sending: the file is on its way, and nothing can be seen yet. posting: Buffer is being asked.
// given: Buffer has it and posts it. posted. failed: it isn't there. unsure: only you can tell.
const BUSY = ['waiting', 'sending', 'posting', 'given']; const DONE = [...BUSY, 'posted', 'unsure']; const LOOKS = [4, 6, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1800];

const marks = new Map(); // so a big file is read once
export async function markOf(video) {
  const file = path.join(video.folder, 'video.mp4'); let s; try { s = fs.statSync(file); } catch { throw new UserError('The file of this video is gone.', 'not_found'); } const k = `${file}|${s.size}|${s.mtimeMs}`; if (!marks.has(k)) { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file)) h.update(c); marks.set(k, h.digest('hex').slice(0, 32)); } return marks.get(k);
}
// Null when it can go somewhere, or the reason.
export function whyNotShare(v) { if (['making', 'waiting', 'failed'].includes(v.status)) return 'Finish this video first.'; if (v.details?.format !== 'short') return 'Only Shorts can be sent to other places.'; return fs.existsSync(path.join(v.folder, 'video.mp4')) ? null : 'The file of this video is gone.'; }

export class Sharer {
  constructor({ db, fetchImpl = fetch, pause = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); }) }) { Object.assign(this, { db, fetchImpl, pause, line: Promise.resolve(), accounts: null, watched: new Set(), percent: null, over: false }); db.db.exec(TABLE); }
  // The bot was closed in the middle. While the file was on its way nothing was posted. After that nobody knows.
  start() { this.#run("UPDATE shares SET state = 'failed', note = 'The bot was closed before it was sent. Nothing was posted.' WHERE state IN ('waiting', 'sending')"); this.#run("UPDATE shares SET state = 'unsure', note = 'The bot was closed just when it was sent.' WHERE state = 'posting'"); if (hasKey()) for (const r of this.#all("SELECT * FROM shares WHERE state = 'given'")) this.#watch(r.id); return this; }
  stop() { this.over = true; }
  #run(sql, ...v) { return this.db.db.prepare(sql).run(...v); } #all(sql, ...v) { return this.db.db.prepare(sql).all(...v); } row(id) { return this.db.db.prepare('SELECT * FROM shares WHERE id = ?').get(id); } rows(video) { return this.#all('SELECT * FROM shares WHERE video = ? ORDER BY id DESC', video); }
  // For the page: what is new, also when it stopped looking a while ago.
  now(video) { if (hasKey()) for (const r of this.rows(video)) if (r.state === 'given') this.#watch(r.id); return this.rows(video); }
  // At Quit. A file that is on its way is cut off, which posts nothing. A post that just left gets a moment for its answer.
  async calm() { this.over = true; for (let i = 0; i < 70 && this.#all("SELECT id FROM shares WHERE state = 'posting'").length; i += 1) await new Promise((r) => { setTimeout(r, 500); }); }
  busy() { return this.#all("SELECT id FROM shares WHERE state IN ('waiting', 'sending', 'posting')").length > 0; }
  #set(id, state, more = {}) { const now = { ...this.row(id), ...more }; this.#run('UPDATE shares SET state = ?, note = ?, post_id = ?, link = ?, at = ? WHERE id = ?', state, now.note ?? null, now.post_id ?? null, now.link ?? null, Date.now(), id); }

  async list({ fresh = false } = {}) { if (!hasKey()) return []; if (fresh || !this.accounts || Date.now() - this.accounts.at > 600000) this.accounts = { at: Date.now(), list: await listAccounts({ fetchImpl: this.fetchImpl }) }; return this.accounts.list; }
  forget() { this.accounts = null; }

  // The press. video: the row. to: [{ account, words }]. file: the mark of the video that was on the page.
  async send(video, { to, ai, file, factsReviewed = false }) {
    const no = whyNotShare(video); if (no) throw new UserError(no, 'wrong_state'); if (!hasKey() || loadSettings().shareOn !== true) throw new UserError('This is off. Turn it on in Setup first.', 'wrong_state'); if (!Array.isArray(to) || !to.length || to.length > 10) throw new UserError('Tick at least one place.');
    if (typeof ai !== 'boolean') throw new UserError('Answer this first, yes or no: Should the post say that it was made with AI?', 'needs_answer'); if (video.facts?.needsReview && !video.approval?.factsReviewed && factsReviewed !== true) throw new UserError('The fact check left open points. Read them, and tick that you checked them yourself.', 'needs_answer');
    if (await markOf(video) !== file) throw new UserError('The video changed after this page showed it. Reload the page, watch it again, and press Send again.', 'wrong_state'); const known = await this.list(); const { size } = fs.statSync(path.join(video.folder, 'video.mp4')); const seconds = video.details?.seconds ?? 0; const ready = [];
    for (const t of to) {
      const a = known.find((x) => x.id === t?.account); const p = a && placeOf(a.service); if (!p) throw new UserError('That account isn\'t linked in Buffer any more. Reload the page.', 'not_found'); if (a.off) throw new UserError(`Buffer lost its link with ${a.name} on ${p.name}. Open Buffer and connect it again.`, 'wrong_state'); if (ready.some((r) => r.a.id === a.id)) throw new UserError('One place is on that list twice.'); const words = String(t.words ?? '').replace(/\r\n?/g, '\n').replace(/[\p{Cc}--\n]/gv, ' ').trim();
      const n = p.count(words); if (n > p.letters) throw new UserError(`The words for ${p.name} are ${n} letters long, and ${p.letters} fit. Make them shorter.`); if (seconds < p.least || seconds > p.most) throw new UserError(`${p.name} takes videos of ${p.least < 1 ? 1 : p.least} seconds to ${Math.floor(p.most / 60)} minutes through Buffer, so this one can't go there.`); if (size > p.bytes) throw new UserError(`This file is ${Math.ceil(size / MB)} MB, and ${p.name} takes ${Math.round(p.bytes / MB)} at most.`);
      const had = this.rows(video.id).find((r) => r.account === a.id && DONE.includes(r.state)); if (had) throw new UserError(had.state === 'unsure' ? `This one may be on ${p.name} already. Look there, and tell me below.` : `This one went to ${a.name} on ${p.name} already.`, 'wrong_state'); ready.push({ a, words });
    }
    const add = this.db.db.prepare("INSERT INTO shares (video, service, account, name, state, words, ai, file, at) VALUES (?, ?, ?, ?, 'waiting', ?, ?, ?, ?)"); const ids = ready.map(({ a, words }) => Number(add.run(video.id, a.service, a.id, a.name, words, ai ? 1 : 0, file, Date.now()).lastInsertRowid));
    this.line = this.line.then(() => this.#work(video.id, ids, new Map(ready.map(({ a }, i) => [ids[i], a])))).catch((error) => log.error(error.message, error)); return ids;
  }
  // The file goes up once for each organization at Buffer, and then each post on its own.
  async #work(id, ids, accounts) {
    const files = new Map(); const video = this.db.video(id);
    for (const n of ids) {
      const a = accounts.get(n); const row = this.row(n); if (row?.state !== 'waiting' || this.over) continue; if (!video || !hasKey()) { this.#set(n, 'failed', { note: 'It was taken off before it was sent. Nothing was posted.' }); continue; }
      try { this.#set(n, 'sending'); if (!files.has(a.org)) { if (await markOf(video) !== row.file) throw new UserError('The video changed before it was sent. Nothing was posted.'); files.set(a.org, await sendFile(path.join(video.folder, 'video.mp4'), { org: a.org, fetchImpl: this.fetchImpl, pause: this.pause, onProgress: (p) => { this.percent = Math.round(p * 100); } })); } } catch (error) { this.percent = null; this.#set(n, 'failed', { note: this.#said(error) }); continue; }
      this.percent = null; if (this.over) return; this.#set(n, 'posting');
      try { const post_id = await post({ account: a.id, text: row.words, file: files.get(a.org), metadata: placeOf(a.service).about?.({ ai: Boolean(row.ai), paid: video.approval?.paidPromotion === true, seconds: video.details?.seconds ?? 0 }), fetchImpl: this.fetchImpl }); this.#set(n, 'given', { post_id }); log.ok(`Buffer has "${video.title}" for ${placeOf(a.service).name}`); this.#watch(n); } catch (error) { this.#set(n, error.sent === 'maybe' || !(error instanceof UserError) ? 'unsure' : 'failed', { note: this.#said(error) }); }
    }
  }
  #said(error) { if (error instanceof UserError) { log.warn(`Not sent: ${error.message}`); return error.message; } log.error(error.message, error); return `Something broke: ${hideSecrets(error.message).slice(0, 160)}`; }
  // Buffer posts it in its own time. This only looks, and it stops looking after a while.
  async #watch(id) {
    if (this.watched.has(id)) return; this.watched.add(id);
    try { for (const s of LOOKS) { await this.pause(s * 1000); if (this.over || this.row(id)?.state !== 'given') return; if (await this.look(id)) return; } } finally { this.watched.delete(id); }
  }
  // True when it's settled.
  async look(id) {
    const r = this.row(id); if (r?.state !== 'given') return true; let now; try { now = await howIsIt(r.post_id, { fetchImpl: this.fetchImpl }); } catch (error) { return ['old_key', 'less', 'no_key'].includes(error.code); }
    if (now.status === 'sent') { this.#set(id, 'posted', { link: now.link }); return true; } if (now.status === 'error') { this.#set(id, 'failed', { note: `${placeOf(r.service).name} didn't take it${now.why ? `: ${now.why}` : '.'}` }); return true; } if (['draft', 'needs_approval'].includes(now.status)) { this.#set(id, 'posted', { note: 'Buffer keeps it as a draft, because that account wants an approval there. Open Buffer to let it go.' }); return true; } return false;
  }
  // You looked, and say if it is there. Or you posted it by hand.
  settle(id, there) { const r = this.row(id); if (r?.state !== 'unsure') throw new UserError('That one is settled already.', 'wrong_state'); this.#set(id, there ? 'posted' : 'failed', { note: there ? null : 'You said it isn\'t there. You can send it again.' }); }
  byHand(video, service, on) { if (!placeOf(service)) throw new UserError('Pick a place from the list.'); this.#run("DELETE FROM shares WHERE video = ? AND service = ? AND account = 'hand'", video.id, service); if (on) this.#run("INSERT INTO shares (video, service, account, name, state, words, ai, file, at) VALUES (?, ?, 'hand', 'by hand', 'posted', '', 0, '', ?)", video.id, service, Date.now()); }
  drop(video) { this.#run('DELETE FROM shares WHERE video = ?', video); }
  clear(id) { const r = this.row(id); if (r?.state !== 'failed') throw new UserError('Only one that didn\'t go can be taken off this list.', 'wrong_state'); this.#run('DELETE FROM shares WHERE id = ?', id); }
}
