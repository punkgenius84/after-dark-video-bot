// Draws the moving sample and the still of every look into dashboard/looks. Run it after a look
// has changed: node scripts/look-samples.mjs   or for some of them: node scripts/look-samples.mjs ink paper
import fs from 'node:fs';
import path from 'node:path';
import { LOOK_IDS, THEMES } from '../utils/looks.js';
import { makeSample } from '../utils/look-sample.js';

const MOST = 150_000; const folder = path.join(import.meta.dirname, '..', 'dashboard', 'looks'); fs.mkdirSync(folder, { recursive: true });
const asked = process.argv.slice(2); const wrong = asked.find((id) => !LOOK_IDS.includes(id)); if (wrong) { console.error(`There is no look "${wrong}". Pick from: ${LOOK_IDS.join(', ')}`); process.exit(1); }
for (const id of asked.length ? asked : LOOK_IDS) for (const format of ['wide', 'short']) {
  const file = path.join(folder, `${id}-${format}.mp4`); let crf = 27; for (; crf <= 42; crf += 3) { await makeSample({ theme: THEMES[id], format, file, still: file.replace(/mp4$/, 'jpg'), crf, preset: 'veryslow' }); if (fs.statSync(file).size <= MOST) break; }
  console.log(`${id} ${format}: ${Math.round(fs.statSync(file).size / 1000)} KB, quality ${crf}`);
}
