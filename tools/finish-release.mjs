// Puts the signature that came back beside the release, once it's proven right:
//   node tools/finish-release.mjs "folder with update.json" "the line"
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkSigned } from '../utils/update.js';
import { takeSignature } from './sign-here.mjs';

const root = path.resolve(import.meta.dirname, '..'); const [folder, line] = process.argv.slice(2); const { keys, zip } = JSON.parse(fs.readFileSync(path.join(root, 'release-config.json'), 'utf8'));
try {
  const json = fs.readFileSync(path.join(folder, 'update.json')); const u = JSON.parse(json); const data = fs.readFileSync(path.join(folder, zip)); if (crypto.createHash('sha256').update(data).digest('hex') !== u.sha256 || data.length !== u.bytes) throw new Error('The zip isn\'t the one update.json is about. Build the release again.');
  fs.writeFileSync(path.join(folder, 'update.json.sig'), takeSignature(line, json, keys, checkSigned)); console.log(`The signature is good. Put these on the release v${u.version}: ${zip}, update.json, update.json.sig`);
} catch (error) { console.log(`Not finished: ${error.message}`); process.exitCode = 1; }
process.exit();
