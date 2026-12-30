// Downloads for the voices. Each file is checked against the one that was tested,
// and only the parts that are used get unpacked.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { paths } from './config.js';
import { run } from './ffmpeg.js';
import { UserError } from './logger.js';

const RELEASE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
export const PACKS = {
  kokoro: { name: 'offline voice', folder: 'kokoro-multi-lang-v1_0', url: `${RELEASE}/tts-models/kokoro-multi-lang-v1_0.tar.bz2`, sha256: '554078e536e7f426be00f3bda601307dbc26b3baa3607af962abe61fe167c25c', mb: 334, needs: ['model.onnx', 'voices.bin', 'tokens.txt', 'lexicon-us-en.txt', 'espeak-ng-data', 'LICENSE'] },
  // Two sizes of the same copier. The full one sounds more like its owner, the small one is quicker.
  copy: { name: 'voice copier', folder: 'sherpa-onnx-pocket-tts-2026-01-26', url: `${RELEASE}/tts-models/sherpa-onnx-pocket-tts-2026-01-26.tar.bz2`, sha256: 'cb2eab02aa70db813129d6d601cd5134ab0fcf55b557d0ee12460f2332200321', mb: 168, needs: ['lm_flow.onnx', 'lm_main.onnx', 'encoder.onnx', 'decoder.onnx', 'text_conditioner.onnx', 'vocab.json', 'token_scores.json', 'LICENSE'] },
  copyfast: { name: 'quicker voice copier', folder: 'sherpa-onnx-pocket-tts-int8-2026-01-26', url: `${RELEASE}/tts-models/sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2`, sha256: 'f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293', mb: 94, needs: ['lm_flow.int8.onnx', 'lm_main.int8.onnx', 'encoder.onnx', 'decoder.int8.onnx', 'text_conditioner.onnx', 'vocab.json', 'token_scores.json', 'LICENSE'] },
  listener: { name: 'listen-back checker', folder: 'sherpa-onnx-whisper-base.en', url: `${RELEASE}/asr-models/sherpa-onnx-whisper-base.en.tar.bz2`, sha256: '475bc7052ce299c007f6d5d5407ba8601f819a2867f6eecee510ed17df581542', mb: 199, needs: ['base.en-encoder.int8.onnx', 'base.en-decoder.int8.onnx', 'base.en-tokens.txt'] },
  // Says when each word is spoken, for "hey AI". From NVIDIA, CC BY 4.0. Its archive starts every name with "./".
  timer: { name: 'word timer', folder: 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8', url: `${RELEASE}/asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2`, sha256: 'f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b', mb: 108, dot: './', needs: ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt'] },
};
export const packFile = (key, name) => path.join(paths.models, PACKS[key].folder, name);
export const hasPack = (key) => PACKS[key].needs.every((f) => fs.existsSync(packFile(key, f)));

export async function installPack(key, { fetchImpl = fetch, print = console.log, onProgress = () => {}, runImpl = run } = {}) {
  const pack = PACKS[key]; if (hasPack(key)) { print(`The ${pack.name} is already installed.`); return; }
  fs.mkdirSync(paths.models, { recursive: true }); const disk = fs.statfsSync(paths.models); const need = pack.mb * 4e6;
  if (disk.bavail * disk.bsize < need) throw new UserError(`The ${pack.name} needs about ${(need / 1e9).toFixed(1)} GB free while it installs, in ${paths.models}. Set MODELS_DIR in .env to a folder on another drive, like D:\\yta-models`, 'no_space');
  const archive = path.join(paths.models, `${key}-download.tar.bz2`); const half = path.join(paths.models, `${key}-unpacking`);
  fs.rmSync(half, { recursive: true, force: true });
  try {
    print(`Downloading the ${pack.name} (${pack.mb} MB) to ${paths.models}`);
    const response = await fetchImpl(pack.url); if (!response.ok) throw new UserError(`The download failed: GitHub answered ${response.status}. Try again later.`, 'bad_download');
    const total = Number(response.headers.get('content-length')) || 0; const hash = crypto.createHash('sha256'); let seen = 0; let shown = -1;
    const meter = new Transform({ transform(chunk, _, next) { hash.update(chunk); seen += chunk.length; const p = total ? Math.floor(seen / total * 10) : -1; if (total) onProgress(`Downloading the ${pack.name}`, seen / total); if (p !== shown && p >= 0) print(`  ${p * 10}%`); shown = p; next(null, chunk); } });
    await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(archive));
    if (hash.digest('hex') !== pack.sha256) throw new UserError(`The ${pack.name} file isn't the one that was tested, so I didn't open it. It may have been updated or damaged.`, 'bad_download');
    print('Unpacking'); onProgress(`Unpacking the ${pack.name}`, 0);
    // Windows 11 has its own tar. Name it in full, because Git's tar misreads "C:".
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    // Into its own folder first, so closing the window halfway can't leave a broken voice behind.
    fs.mkdirSync(half); const wanted = pack.needs.map((n) => `${pack.dot ?? ''}${pack.folder}/${n}`);
    try { await runImpl(tar, ['-xjf', archive, '-C', half, ...wanted]); } catch {
      // Windows 10's tar can't open .bz2 by itself, so the bot opens that part and tar does the rest.
      print('This Windows needs a slower way to unpack. Give it a few minutes.'); const plain = path.join(half, 'plain.tar');
      await runImpl(process.execPath, [fileURLToPath(new URL('./unbz2.js', import.meta.url)), archive, plain]); await runImpl(tar, ['-xf', plain, '-C', half, ...wanted]); fs.rmSync(plain, { force: true });
    }
    if (!pack.needs.every((n) => fs.existsSync(path.join(half, pack.folder, n)))) throw new Error('some files are missing after unpacking');
    fs.rmSync(path.join(paths.models, pack.folder), { recursive: true, force: true }); fs.renameSync(path.join(half, pack.folder), path.join(paths.models, pack.folder));
    print(`The ${pack.name} is ready.`);
  } finally { fs.rmSync(archive, { force: true }); fs.rmSync(half, { recursive: true, force: true }); }
}
