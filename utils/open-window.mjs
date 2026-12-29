// Opens the bot's page in a window of its own, without tabs or an address bar, so it feels like an
// app. That takes Chrome or Edge, and every Windows has Edge. Anywhere else, or when you ask for it in
// Setup, it's a tab in your own browser. Uses nothing but Node, because the parts may not be here yet.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function appBrowsers(env = process.env) {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean); return ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].flatMap((p) => roots.map((r) => `${r}\\${p}`));
}
export function wantsTab(root, env = process.env) { try { return JSON.parse(fs.readFileSync(path.join(env.CONFIG_DIR || path.join(root, 'config'), 'settings.json'), 'utf8')).window === 'tab'; } catch { return false; } }
// Answers 'window' or 'tab'. start and there are only given by tests.
export function openPage(url, { root, platform = process.platform, env = process.env, there = fs.existsSync, start = spawn } = {}) {
  const go = (program, args) => { const c = start(program, args, { detached: true, stdio: 'ignore' }); c?.on?.('error', () => {}); c?.unref?.(); };
  if (platform === 'win32') { const browser = wantsTab(root, env) ? null : appBrowsers(env).find((p) => there(p)); if (browser) { go(browser, [`--app=${url}`]); return 'window'; } go('rundll32.exe', ['url.dll,FileProtocolHandler', url]); return 'tab'; }
  go(platform === 'darwin' ? 'open' : 'xdg-open', [url]); return 'tab';
}
