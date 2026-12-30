// One small logger: readable lines on screen, JSON lines in data/logs/agent.log.
import fs from 'node:fs';
import path from 'node:path';
import { styleText } from 'node:util';
import { paths } from './config.js';

const SECRET = /((?<=webhooks\/\d{15,22}\/)[\w-]{20,}|ya29\.[\w-]+|1\/\/[\w-]{20,}|AIza[\w-]{20,}|AQ\.[\w-]{20,}|sk[-_][\w-]{16,}|GOCSPX-[\w-]+|([?&](?:key|code|access_token|upload_id)=)[^&\s"']+)/g;
const mine = () => ['BUFFER_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].map((k) => process.env[k]?.trim() ?? '').filter((k) => k.length >= 20); // these have no shape to go by
export const hideSecrets = (text) => mine().reduce((t, k) => t.replaceAll(k, '[hidden]'), String(text)).replace(SECRET, (_, all, prefix) => `${prefix ?? ''}[hidden]`);

const COLORS = { info: 'cyan', ok: 'green', warn: 'yellow', error: 'red' };

export class Logger {
  constructor(name) { this.name = name; }
  #write(level, message, detail) {
    const text = hideSecrets(message);
    const more = detail instanceof Error ? hideSecrets(detail.stack ?? detail.message) : detail ? hideSecrets(JSON.stringify(detail)) : undefined;
    console.log(`${styleText(COLORS[level], level.toUpperCase().padEnd(5))} ${styleText('gray', this.name)} ${text}`);
    try {
      const file = path.join(paths.data, 'logs', 'agent.log');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > 5_000_000) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), level, name: this.name, text, more })}\n`);
    } catch { /* a full disk must not stop the job because of a log line */ }
  }
  info(m, d) { this.#write('info', m, d); }
  ok(m, d) { this.#write('ok', m, d); }
  warn(m, d) { this.#write('warn', m, d); }
  error(m, d) { this.#write('error', m, d); }
}

// An expected stop with a message meant for the person: no stack trace needed.
export class UserError extends Error {
  constructor(message, code = 'user_error') { super(message); this.name = 'UserError'; this.code = code; }
}
