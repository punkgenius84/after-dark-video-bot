// Writes one small file that signs one release on the PC with the key, so nothing else has to be
// copied there. Its owner runs it and sends back the line it prints. That line is public.
export function signScript(version, json) {
  return `// Signs After Dark Video Bot ${version} with the key on this PC. Run it:  node sign-${version}.mjs
// It reads your key, prints one line to send back, and changes nothing. The key itself is never shown.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const update = Buffer.from('${json.toString('base64')}', 'base64');
const file = path.join(process.env.RELEASE_KEY_FOLDER ?? path.join(os.homedir(), '.video-bot-release'), 'signing-key.pem');
if (!fs.existsSync(file)) { console.log(\`There is no key on this PC. Run make-key.mjs first. I looked for \${file}\`); process.exit(1); }
const u = JSON.parse(update); const line = crypto.sign(null, update, crypto.createPrivateKey(fs.readFileSync(file))).toString('base64');
console.log(\`\\nSigned version \${u.version}. Zip fingerprint \${u.sha256}\\n\\nSend back this one line. It's safe to share:\\n\\n\${line}\\n\`);
`;
}
// The line that came back, checked against the keys the bot has. Gives the text for update.json.sig.
export function takeSignature(line, json, keys, check) { const sig = `${String(line).trim()}\n`; check(json, sig, keys); return sig; }
