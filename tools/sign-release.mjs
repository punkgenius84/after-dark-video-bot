// Signs a release on the PC that has the key:  node sign-release.mjs "folder with the zip and update.json"
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const stop = (why) => { console.log(`Not signed. ${why}`); process.exit(1); };
const folder = process.argv[2]; if (!folder) stop('Say which folder: node sign-release.mjs "C:\\path\\to\\2.5.0"'); const keyFile = path.join(process.env.RELEASE_KEY_FOLDER ?? path.join(os.homedir(), '.video-bot-release'), 'signing-key.pem');
if (!fs.existsSync(keyFile)) stop(`There is no key on this PC. Run make-key.mjs first. I looked for ${keyFile}`); const jsonFile = path.join(folder, 'update.json'); if (!fs.existsSync(jsonFile)) stop('There is no update.json in that folder.');
const json = fs.readFileSync(jsonFile); const u = JSON.parse(json); const zips = fs.readdirSync(folder).filter((f) => f.endsWith('.zip')); if (zips.length !== 1) stop('There has to be exactly one zip in that folder.');
const zip = fs.readFileSync(path.join(folder, zips[0])); const sha = crypto.createHash('sha256').update(zip).digest('hex'); if (sha !== u.sha256 || zip.length !== u.bytes) stop('The zip isn\'t the one that update.json is about. Build the release again.');
const key = crypto.createPrivateKey(fs.readFileSync(keyFile)); fs.writeFileSync(path.join(folder, 'update.json.sig'), `${crypto.sign(null, json, key).toString('base64')}\n`);
console.log(`Signed version ${u.version}, ${zips[0]}\nSHA-256 ${sha}\n\nPut these three files on the GitHub release, with the tag v${u.version}:\n  ${zips[0]}\n  update.json\n  update.json.sig`);
