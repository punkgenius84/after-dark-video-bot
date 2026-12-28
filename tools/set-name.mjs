// Puts the name, the line under it and the repo everywhere. They are in release-config.json.
//   node tools/set-name.mjs                          uses what is in release-config.json
//   node tools/set-name.mjs --contact https://...    also fills in the contact, once the owner has picked it
// Running it again changes nothing. LICENSE, tools/ and test/ are left alone.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { collect } from './release-lib.mjs';
import { site } from './make-site.mjs';

const root = path.resolve(import.meta.dirname, '..'); const config = JSON.parse(fs.readFileSync(path.join(root, 'release-config.json'), 'utf8'));
const { values } = parseArgs({ options: { name: { type: 'string' }, tagline: { type: 'string' }, repo: { type: 'string' }, contact: { type: 'string' } } }); const v = { name: config.name, tagline: config.tagline, repo: config.repo, contact: config.contact, ...values }; const stop = (why) => { console.log(why); process.exit(1); };
if (!v.name || !v.tagline || !/^[\w-]+\/[\w.-]+$/.test(v.repo ?? '') || (v.contact && !/^https:\/\//.test(v.contact))) stop('I need a name, a tagline and a repo like owner/name. A contact starts with https://');
if (/you-?\s?tube|\byt\b/i.test(`${v.name} ${v.tagline} ${v.repo}`)) stop('YouTube\'s rules don\'t allow its name, or YT, in the name of an app.');
const slug = v.repo.split('/')[1]; const page = `https://${v.repo.split('/')[0].toLowerCase()}.github.io/${slug}/`; let n = 0;
for (const f of collect(root).files) {
  if (f.name === 'LICENSE' || /^(tools|test)\//.test(f.name) || !/\.(js|mjs|json|md|html|bat|txt)$/.test(f.name)) continue; const old = f.data.toString('utf8');
  let text = old.replaceAll('NAME-GOES-HERE', v.name).replaceAll('TAGLINE-GOES-HERE', v.tagline).replaceAll('OWNER/REPO-GOES-HERE', v.repo).replaceAll('https://SITE-GOES-HERE/', page).replaceAll('ZIP-GOES-HERE', `${slug}.zip`).replaceAll('YouTube automation agent 2', v.name).replaceAll('YouTube automation agent', v.name).replaceAll('YouTube agent', v.name).replace(/^title Video bot/m, `title ${v.name}`);
  if (v.contact) text = text.replaceAll('CONTACT-GOES-HERE', v.contact);
  if (f.name === 'release-config.json') text = `${JSON.stringify({ ...config, name: v.name, tagline: v.tagline, repo: v.repo, contact: v.contact ?? '', folder: slug, zip: `${slug}.zip` }, null, 2)}\n`; if (f.name === 'package.json' && JSON.parse(text).name !== slug) text = `${JSON.stringify({ ...JSON.parse(text), name: slug }, null, 2)}\n`;
  if (f.name === 'package-lock.json') { const l = JSON.parse(text); if (l.name !== slug || l.packages[''].name !== slug) { l.name = slug; l.packages[''].name = slug; text = `${JSON.stringify(l, null, 2)}\n`; } } if (text !== old) { fs.writeFileSync(path.join(root, f.name), text); n += 1; }
}
site(root); console.log(`${v.name}: ${n} files changed.${v.contact ? '' : ' The contact is still open, so check-release.mjs won\'t pass yet.'}`);
