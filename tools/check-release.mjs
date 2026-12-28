// Looks for anything that must not be public: keys, voice files, own scripts, e-mail addresses,
// private words, missing licenses and unfinished text. Run it before every push and release.
//   node tools/check-release.mjs [folder]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLicenses, checkUnfinished, collect, KEY_FOLDER, privateWords, scan } from './release-lib.mjs';

export function checkAll(root, words = privateWords()) {
  const { files, problems } = collect(root); return { files, problems: [...problems, ...scan(files, words ?? []), ...checkLicenses(files), ...checkUnfinished(files)], words };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..')); const { files, problems, words } = checkAll(root);
  if (!words) console.log(`Note: there is no list of private words, so names aren't looked for. Put one word per line in ${path.join(KEY_FOLDER, 'private-words.txt')}`);
  for (const p of problems) console.log(`STOP  ${p}`); console.log(problems.length ? `\n${problems.length} thing${problems.length === 1 ? '' : 's'} to fix before this can be public.` : `Clean: ${files.length} files, ${files.filter((f) => f.zip).length} of them go in the zip.`); process.exitCode = problems.length ? 1 : 0;
}
