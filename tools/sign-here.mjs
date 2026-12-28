// Writes one small file that signs one release on the PC with the key, so nothing else has to be
// copied there. Its owner runs it and sends back the line it prints. That line is public.
import zlib from 'node:zlib';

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
// The same as one line to paste into the black cmd window, for when a downloaded file is hard to
// find. It has no " ! % $ or ` inside, because cmd and PowerShell would change those. The window takes 8,191 letters at most.
export function signPaste(json) {
  const packed = zlib.brotliCompressSync(json, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: json.length } }).toString('base64');
  const line = `node -e "const c=require('crypto'),f=require('fs'),p=require('path'),u=require('zlib').brotliDecompressSync(Buffer.from('${packed}','base64')),k=p.join(require('os').homedir(),'.video-bot-release','signing-key.pem');console.log(c.sign(null,u,c.createPrivateKey(f.readFileSync(k))).toString('base64'))"`;
  if (line.length > 8000 || /["!%$`]/.test(line.slice(9, -1))) throw new Error('The line to paste came out too long or has a letter that Windows changes. Use the file instead.'); return line;
}
// The line that came back, checked against the keys the bot has. Gives the text for update.json.sig.
export function takeSignature(line, json, keys, check) { const sig = `${String(line).trim()}\n`; check(json, sig, keys); return sig; }
