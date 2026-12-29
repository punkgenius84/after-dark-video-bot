// SQLite through Node itself, so there is nothing to compile on Windows.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from '../utils/config.js';
import { writeFor } from '../utils/made-for.js';
import { readOld } from '../utils/youtube-says.js';

// Node 22 prints a warning each time SQLite loads. Hide that one line only.
const emit = process.emitWarning;
process.emitWarning = (warning, ...rest) => { if (!String(warning).startsWith('SQLite is an experimental')) emit.call(process, warning, ...rest); };
const { DatabaseSync } = await import('node:sqlite');
process.emitWarning = emit;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL, folder TEXT NOT NULL,
  written_by TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}', facts TEXT NOT NULL DEFAULT '{}',
  approval TEXT, upload_url TEXT, youtube_id TEXT, error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS topics (
  id INTEGER PRIMARY KEY, topic TEXT NOT NULL UNIQUE, angle TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'waiting', added_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stats (
  youtube_id TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (youtube_id, day));
`;
// making -> draft -> approved -> uploading -> uploaded. "failed" is a video that
// was never finished. An upload that breaks stays "uploading" so it can resume.
const now = () => new Date().toISOString();
const JSON_FIELDS = ['details', 'facts', 'approval', 'missing']; // missing: the small steps that failed after an upload
const read = (row) => row && readOld({ ...row, ...Object.fromEntries(JSON_FIELDS.map((k) => [k, row[k] ? JSON.parse(row[k]) : null])) });

export class Database {
  constructor(file = path.join(paths.data, 'agent.db')) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
    this.db.exec(SCHEMA);
    // Added later, so an older file gets it here. Two programs may start at once, and one of them comes second.
    const has = () => this.db.prepare('PRAGMA table_info(videos)').all().some((c) => c.name === 'missing'); if (!has()) try { this.db.exec('ALTER TABLE videos ADD COLUMN missing TEXT'); } catch (error) { if (!has()) throw error; }
  }
  close() { this.db.close(); }

  createVideo({ title, writtenBy }) {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'video';
    const id = `${now().slice(0, 10)}-${slug}-${crypto.randomBytes(3).toString('hex')}`;
    const folder = path.join(paths.data, 'videos', id);
    this.db.prepare('INSERT INTO videos (id, title, status, folder, written_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, title, 'making', folder, writtenBy, now(), now());
    writeFor(folder); return this.video(id);
  }
  video(id) { return read(this.db.prepare('SELECT * FROM videos WHERE id = ?').get(id)) ?? null; }
  videos() { return this.db.prepare('SELECT * FROM videos ORDER BY created_at DESC, rowid DESC').all().map(read); }
  update(id, changes) {
    const keys = Object.keys(changes);
    const allowed = ['title', 'status', 'details', 'facts', 'approval', 'upload_url', 'youtube_id', 'error', 'missing'];
    if (keys.some((k) => !allowed.includes(k))) throw new Error(`Unknown field in ${keys}`);
    const values = keys.map((k) => (JSON_FIELDS.includes(k) && changes[k] !== null ? JSON.stringify(changes[k]) : changes[k]));
    this.db.prepare(`UPDATE videos SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...values, now(), id);
    return this.video(id);
  }
  // Moves a video on only if it is still where we think it is. Two uploads
  // started at once can't both win.
  move(id, from, to) { return this.db.prepare('UPDATE videos SET status = ?, updated_at = ? WHERE id = ? AND status = ?').run(to, now(), id, from).changes === 1; }

  // The row and its numbers. One that is being made stays.
  deleteVideo(id) { const v = this.video(id); const gone = this.db.prepare("DELETE FROM videos WHERE id = ? AND status <> 'making'").run(id).changes === 1; if (gone && v.youtube_id) this.db.prepare('DELETE FROM stats WHERE youtube_id = ?').run(v.youtube_id); return gone; }

  addTopic(topic, angle = '') { return this.db.prepare('INSERT OR IGNORE INTO topics (topic, angle, added_at) VALUES (?, ?, ?)').run(topic.trim(), angle.trim(), now()).changes === 1; }
  topics() { return this.db.prepare('SELECT * FROM topics ORDER BY id').all(); }
  takeTopic() {
    return this.db.prepare("UPDATE topics SET status = 'used' WHERE id = (SELECT id FROM topics WHERE status = 'waiting' ORDER BY id LIMIT 1) RETURNING *").get() ?? null;
  }
  returnTopic(id) { this.db.prepare("UPDATE topics SET status = 'waiting' WHERE id = ?").run(id); }

  saveStats(youtubeId, data) { this.db.prepare('INSERT OR REPLACE INTO stats VALUES (?, ?, ?)').run(youtubeId, now().slice(0, 10), JSON.stringify(data)); }
  stats(youtubeId) { return this.db.prepare('SELECT day, data FROM stats WHERE youtube_id = ? ORDER BY day').all(youtubeId).map((r) => ({ day: r.day, ...JSON.parse(r.data) })); }
}
