// Builds the release: the zip people download, and update.json, which the Update button reads.
//   node tools/make-release.mjs [--out folder] [--trial]
// It stops on anything check-release.mjs finds. --trial builds without a repo or key, for tests on your own PC.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAll } from './check-release.mjs';
import { history, sum } from './release-lib.mjs';
import { signPaste, signScript } from './sign-here.mjs';
import { LIST } from '../utils/update-files.mjs';
import { readZip, writeZip } from '../utils/zip.js';

export function build(root, { trial = false, words, date = new Date() } = {}) {
  const { files, problems } = checkAll(root, words); const stop = problems.filter((p) => !(trial && /something still has to be filled in/.test(p))); const text = (name) => files.find((f) => f.name === name)?.data.toString('utf8') ?? ''; const say = (p) => stop.push(p);
  const pack = JSON.parse(text('package.json') || '{}'); const lock = JSON.parse(text('package-lock.json') || '{}'); const config = JSON.parse(text('release-config.json') || '{}'); const { version } = pack;
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) say('package.json: the version has to look like 2.5.0'); if (lock.version !== version || lock.packages?.['']?.version !== version) say('package-lock.json: its version isn\'t the one in package.json. Run: npm install --package-lock-only');
  const sorted = (o) => JSON.stringify(Object.entries(o ?? {}).sort()); if (sorted(lock.packages?.['']?.dependencies) !== sorted(pack.dependencies)) say('package-lock.json: its packages aren\'t the ones in package.json. Run: npm install --package-lock-only');
  const past = history(text('CHANGES.md')); if (!past[0] || past[0].version !== version || !past[0].points.length) say(`CHANGES.md: its first part has to be about ${version}, with "- " lines that say what's new`);
  if (!trial && !/^[\w-]+\/[\w.-]+$/.test(config.repo ?? '')) say('release-config.json: "repo" is empty, so nobody would get updates'); if (!trial && !config.keys?.length) say('release-config.json: "keys" is empty. Run tools/make-key.mjs first and put the public key in');
  for (const f of files) if (/\.(bat|ps1)$/.test(f.name) && /(^|[^\r])\n/.test(f.data.toString('latin1'))) say(`${f.name}: Windows needs CRLF line ends in this file`);
  if (stop.length) throw Object.assign(new Error(stop.join('\n')), { problems: stop });
  const inZip = files.filter((f) => f.zip); const list = Buffer.from(`${JSON.stringify({ version, files: Object.fromEntries(inZip.map((f) => [f.name, sum(f.data)])) }, null, 1)}\n`);
  const zip = writeZip([...inZip.map((f) => [`${config.folder}/${f.name}`, f.data]), [`${config.folder}/${LIST}`, list]], date); readZip(zip); // it has to be readable by the updater
  const node = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(pack.engines?.node ?? ''); const json = Buffer.from(`${JSON.stringify({ format: 1, version, date: date.toISOString().slice(0, 10), bytes: zip.length, sha256: sum(zip), minNode: node ? `${node[1]}.${node[2]}.${node[3] ?? 0}` : '22.13.0', history: past.slice(0, 15) }, null, 1)}\n`);
  const notes = `${past[0].points.map((p) => `- ${p}`).join('\n')}\n\n**New here?** Download \`${config.zip}\`, right-click it, pick Extract All, and open \`EZSetup.bat\`.\n**Have it already?** Press Update in Setup. Your keys, voice, scripts and videos stay.\n\nDon't take "Source code" below. That's for programmers.\n\nSHA-256 of the zip: \`${sum(zip)}\`\n`;
  return { version, zip, json, notes, names: { zip: config.zip }, count: inZip.length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const args = process.argv.slice(2); const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : path.join(root, 'dist');
  try {
    const r = build(root, { trial: args.includes('--trial') }); const folder = path.resolve(out, r.version); fs.mkdirSync(folder, { recursive: true }); fs.rmSync(path.join(folder, 'update.json.sig'), { force: true });
    fs.writeFileSync(path.join(folder, r.names.zip), r.zip); fs.writeFileSync(path.join(folder, 'update.json'), r.json); fs.writeFileSync(path.join(folder, 'release-notes.md'), r.notes); if (!args.includes('--trial')) fs.writeFileSync(path.join(folder, `sign-${r.version}.mjs`), signScript(r.version, r.json)); if (!args.includes('--trial')) try { fs.writeFileSync(path.join(folder, 'paste-to-sign.txt'), `${signPaste(r.json)}\n`); } catch (error) { fs.rmSync(path.join(folder, 'paste-to-sign.txt'), { force: true }); console.log(error.message); }
    console.log(`Version ${r.version}: ${r.count} files, ${(r.zip.length / 1e6).toFixed(1)} MB\n${folder}\n${args.includes('--trial') ? 'This is a trial. Don\'t publish it.' : `Next, on the PC with the key: node sign-${r.version}.mjs   Then here: node tools/finish-release.mjs "${folder}" "the line it printed"`}`);
  } catch (error) { console.log(`Not built:\n${error.message}`); process.exitCode = 1; }
}
