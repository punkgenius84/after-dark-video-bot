// Makes the key that signs releases. Run it once, on the owner's own PC:  node make-key.mjs
// The private half stays in a folder in your Windows account and goes nowhere else. The public
// half goes in release-config.json, and every copy of the bot uses it to check updates.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const folder = process.env.RELEASE_KEY_FOLDER ?? path.join(os.homedir(), '.video-bot-release'); const file = path.join(folder, 'signing-key.pem');
const show = (key) => console.log(`\nThe public key. This one is safe to share, and it goes in release-config.json:\n\n${crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64')}\n`);
if (fs.existsSync(file)) { console.log(`You already have a key, so I left it alone: ${file}`); show(crypto.createPrivateKey(fs.readFileSync(file))); } else {
  const { privateKey } = crypto.generateKeyPairSync('ed25519'); fs.mkdirSync(folder, { recursive: true, mode: 0o700 }); fs.writeFileSync(file, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  console.log(`Your private key is here: ${file}\nCopy that file to a USB stick and keep it somewhere safe. Never put it on GitHub, in Discord or in a chat.\nIf you lose it, people have to download the next version by hand once. If somebody else gets it, make a new one and put out a new version right away.`); show(privateKey);
}
