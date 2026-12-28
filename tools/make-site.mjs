// Writes docs/privacy.html from PRIVACY.md, so the page online and the one in the bot say the same.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plainPage } from '../utils/plain-page.js';

export function site(root) { fs.writeFileSync(path.join(root, 'docs', 'privacy.html'), plainPage(fs.readFileSync(path.join(root, 'PRIVACY.md'), 'utf8'), { head: '<link rel="stylesheet" href="style.css"><link rel="icon" href="icon.png">', bodyClass: 'paper', back: '<p><a href="./">Back to the download page</a></p>' })); }
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) site(path.resolve(import.meta.dirname, '..'));
