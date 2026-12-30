// What goes into a release, and what must never be in it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { badPath, LIST } from '../utils/update-files.mjs';

export const KEY_FOLDER = path.join(os.homedir(), '.video-bot-release'); // outside the project on purpose
export const sum = (data) => crypto.createHash('sha256').update(data).digest('hex');
// The license of the project this was built from. It has to stay, word for word.
const LICENSE_START = 'MIT License\n\nCopyright (c) 2025 YouTube Automation Agent Contributors\n'; const LICENSE_TEXT = '0637d0e4accdfba32d1f8723892a882fe85057ea4860ec35bfcca578782e49a0';

// Only for people who work on the bot. These are in the repo and not in the zip, and neither is scripts/thumbs, which makes the pictures in assets/thumbs.
const NOT_IN_ZIP = new Set(['docs', 'tools', '.github', 'dist', '.gitignore', '.gitattributes', 'HOSTING.md']);
const NEVER = new Set(['node_modules', 'data', 'models', '.update', '.git']);
// Your own scripts live in this folder too, so only these three names are released from it.
const EXAMPLES = new Set(['sim-swap.md', 'quick-test.md', 'README.txt']);
const KINDS = /\.(js|mjs|json|md|txt|html|css|bat|ps1|py|sh|otf|ttf|woff2|svg|png|ico|jpg|webp|yml|example)$|(^|\/)(LICENSE|NOTICE|\.gitignore|\.gitattributes|\.nojekyll)$/;

// Sound and video only from these two places: the look previews the bot drew, and packs with a license beside them.
const MEDIA = /^(?:dashboard\/looks\/[\w-]+\.mp4|assets\/[\w-]+\/(?:[\w .-]+\/)*[\w .-]+\.(?:mp3|ogg|opus|m4a|wav|flac|mp4))$/;

// The face finder: two models and the program that runs them, from the places named in LICENSES.txt.
const LOOK = /^assets\/look\/[\w.-]+\.(?:onnx|wasm)$/;

function walk(folder, base = '') {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((f) => { const name = `${base}${f.name}`; if (!base && NEVER.has(f.name)) return []; if (f.isSymbolicLink()) return [{ name, link: true }]; return f.isDirectory() ? walk(path.join(folder, f.name), `${name}/`) : [{ name }]; });
}
// Every file of the project: { name, data, zip }. "problems" lists what shouldn't be there.
export function collect(root) {
  const files = []; const problems = [];
  for (const { name, link } of walk(root).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const first = name.split('/')[0]; if (name === LIST) continue;
    if (link) { problems.push(`${name}: a link to somewhere else`); continue; }
    if (name === '.env' || (first === 'config' && name !== 'config/README.txt')) { problems.push(`${name}: private. Make the release from a clean copy, not from the folder you use`); continue; }
    if (first === 'my-scripts' && !EXAMPLES.has(name.slice(11))) { problems.push(`${name}: not one of the example scripts. If it should be public, add it to EXAMPLES in tools/release-lib.mjs`); continue; }
    if (!KINDS.test(name) && !MEDIA.test(name) && !LOOK.test(name)) { problems.push(`${name}: a kind of file that isn't released`); continue; }
    if (badPath(name)) { problems.push(`${name}: a name the updater refuses`); continue; }
    files.push({ name, data: fs.readFileSync(path.join(root, ...name.split('/'))), zip: !NOT_IN_ZIP.has(first) && name !== 'test/release-tools.test.js' && !name.startsWith('scripts/thumbs/') });
  }
  return { files, problems };
}

const SECRETS = [
  ['a Google key', /AIza[\w-]{30,}|\bAQ\.[\w-]{20,}/], ['a Google sign-in', /ya29\.[\w-]{20,}|\b1\/\/[\w-]{30,}|GOCSPX-[\w-]{20,}|\d{9,}-[a-z\d]{20,}\.apps\.googleusercontent\.com/], ['an OpenAI, HeyGen or ElevenLabs key', /\bsk[-_][\w-]{20,}/], ['a GitHub key', /\bgh[pousr]_\w{30,}|github_pat_\w{30,}/],
  ['a Discord webhook', /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d{15,}\/[\w-]{50,}/], ['a Discord bot key', /\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}/], ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['a filled-in key line', /^[ \t]*[A-Z][A-Z_]*(?:API_KEY|TOKEN|SECRET|WEBHOOK)=\S+/m],
  ['a folder with somebody\'s name in it', /[A-Z]:\\Users\\(?!you\b|name\b|<)[\w .-]+|\/home\/(?!you\b)\w+\/|\/Users\/(?!you\b)\w+\//i], ['a card or phone number', /\b(?:\d[ -]?){15}\d\b|\(\d{3}\) ?(?!555-01)\d{3}-\d{4}\b/],
];
// Nobody can own an address that ends in .example, so those are made up.
const MAIL = /[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi; const MAIL_OK = /@(?:example\.(?:com|org)|[\w-]+\.example|users\.noreply\.github\.com)$|^git@github\.com$/i;
const PACKAGE = /^@?[\w-]+@\d/;
// Reads every file for keys, addresses and private words. It says where, never what.
export function scan(files, privateWords = []) {
  const problems = []; const words = privateWords.map((w) => w.trim()).filter((w) => w.length > 2).map((w) => [`a private word (${w[0]}…)`, new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')]);
  for (const { name, data } of files) {
    if (/\.(jpg|png|webp)$/.test(name)) { if (data.includes('Exif\0\0') || data.includes('http://ns.adobe.com/xap') || /tEXt|iTXt|eXIf/.test(data.toString('latin1', 0, 4096))) problems.push(`${name}: the picture has hidden notes in it (camera, place or program). Save it without them`); continue; }
    if (/\.(otf|ttf|woff2)$/.test(name) || MEDIA.test(name) || LOOK.test(name)) continue; const text = data.toString('utf8'); const lines = text.split('\n');
    const test = name.startsWith('test/'); // the tests hold made-up keys on purpose, and those say so
    lines.forEach((line, i) => {
      const l = line.replaceAll('9007199254740992', ''); // the biggest whole number a program counts to, not a card
      for (const [what, find] of [...SECRETS, ...words]) if (find.test(l) && !(test && /made.?up|fake|FAKE|not-real|xxxx/i.test(l))) problems.push(`${name}:${i + 1}: ${what}`);
      if (name !== 'package-lock.json' && !/LICENSE/.test(name)) for (const m of l.match(MAIL) ?? []) if (!MAIL_OK.test(m) && !PACKAGE.test(m)) problems.push(`${name}:${i + 1}: an e-mail address`);
    });
  }
  return problems;
}

// The licenses: ours, and one beside every font, sound or picture pack that somebody else made.
export function checkLicenses(files) {
  const problems = []; const by = new Map(files.map((f) => [f.name, f])); const license = by.get('LICENSE')?.data.toString('utf8').replace(/\r/g, '') ?? '';
  if (!license.startsWith(LICENSE_START) || sum(license.trim()) !== LICENSE_TEXT) problems.push('LICENSE: this has to be the original project\'s license, word for word');
  if (!/darkzOGx\/youtube-automation-agent/.test(by.get('README.md')?.data.toString('utf8') ?? '') && !/darkzOGx\/youtube-automation-agent/.test(by.get('GUIDE.md')?.data.toString('utf8') ?? '')) problems.push('README.md: the credit to the original project is gone');
  for (const folder of new Set(files.filter((f) => f.name.startsWith('assets/') && !/licen[sc]e|notice|readme/i.test(f.name)).map((f) => f.name.split('/').slice(0, 2).join('/')))) if (!files.some((f) => f.name.startsWith(`${folder}/`) && /licen[sc]e|notice/i.test(f.name))) problems.push(`${folder}: there is no license file for what is in it`);
  return problems;
}
export function checkUnfinished(files) { const problems = []; for (const { name, data } of files) if (/\.(md|html|json|js)$/.test(name) && !name.startsWith('tools/') && !name.startsWith('test/') && /GOES-HERE|Draft, not confirmed yet/.test(data.toString('utf8'))) problems.push(`${name}: something still has to be filled in (look for GOES-HERE, or the line that says it's a draft)`); return problems; }

// "## 2.5" in CHANGES.md is version 2.5.0. Its "- " lines are what people read before they update.
export function history(changes) {
  return changes.replace(/\r/g, '').split(/^## /m).slice(1).flatMap((part) => {
    const v = /^(\d+)\.(\d+)(?:\.(\d+))?\s*$/m.exec(part.split('\n')[0]); if (!v) return []; const points = []; for (const l of part.split('\n').slice(1)) { const m = /^\s*- (.+)$/.exec(l); if (m) points.push(m[1]); else if (/^\s{2,}\S/.test(l) && points.length) points[points.length - 1] += ` ${l.trim()}`; }
    return [{ version: `${v[1]}.${v[2]}.${v[3] ?? 0}`, points: points.map((p) => p.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 400)) }];
  });
}
export const privateWords = () => { try { return fs.readFileSync(path.join(KEY_FOLDER, 'private-words.txt'), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')); } catch { return null; } };
