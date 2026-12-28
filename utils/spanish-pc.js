// The free translator that runs on this PC: the engine and the English to Spanish model behind
// Firefox's own page translation, by Mozilla and the Bergamot project, both MPL 2.0. It needs
// no graphics card. It is downloaded once, only when somebody asks for it, and then nothing
// that it translates leaves the PC.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';
import { paths } from './config.js';
import { UserError } from './logger.js';

const MODEL = 'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/models/en-es/retrain_hr_fix_names_CUAEXUHoQum_cFqh-ZAryw/exported';
// Each download is checked against the one that was tested. "take" names what is kept from a package.
const PARTS = [
  { url: `${MODEL}/model.enes.intgemm.alphas.bin.gz`, bytes: 22698792, sha256: 'fe4025fde24a4d5f80533cfb7acd53d0eb7f194dfc2d8f427f0d4563cfb6ac06', as: 'model.bin', size: 31561787 },
  { url: `${MODEL}/lex.50.50.enes.s2t.bin.gz`, bytes: 2265250, sha256: '37a067966f28ff0ba430fddb7412bc5b07afa2cd2fd5a46d9ad74045a1a06380', as: 'words.bin', size: 4198436 },
  { url: `${MODEL}/vocab.enes.spm.gz`, bytes: 409312, sha256: 'ae2760c04bc6eb5362b16e5c2f145c376bb04bac421c33ba3c0766805e6f03b3', as: 'vocab.spm', size: 816054 },
  { url: 'https://registry.npmjs.org/@browsermt/bergamot-translator/-/bergamot-translator-0.4.9.tgz', bytes: 1852075, sha256: '9011be93222d839d7448ffdf00549d53ce8f541fd782ffc79779d1756397c41f', take: { 'package/worker/bergamot-translator-worker.js': ['engine.js', 80474], 'package/worker/bergamot-translator-worker.wasm': ['engine.wasm', 5174294] } },
];
const ENGINE = '748b2418418a2ffc6e70721aeb10098d8e6fb589ea156b91f4ae8bc3490d8f7a'; // engine.js is a program, so it is looked at again before it runs
export const MEGABYTES = Math.ceil(PARTS.reduce((n, p) => n + p.bytes, 0) / 1e6);
const folder = () => path.join(paths.models, 'spanish-1'); const at = (f) => path.join(folder(), f);
const FILES = PARTS.flatMap((p) => (p.take ? Object.values(p.take) : [[p.as, p.size]]));
export const pcReady = () => FILES.every(([f, size]) => { try { return fs.statSync(at(f)).size === size; } catch { return false; } });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// A .tar is blocks of 512 bytes: a name and a size, then the file.
function* untar(tar) { for (let p = 0; p + 512 <= tar.length;) { const name = tar.toString('utf8', p, p + 100).replace(/\0.*$/s, ''); if (!name) return; const size = parseInt(tar.toString('ascii', p + 124, p + 136), 8); if (!Number.isInteger(size)) return; yield [name, tar.subarray(p + 512, p + 512 + size)]; p += 512 + Math.ceil(size / 512) * 512; } }

async function fetchPart(part, fetchImpl, tick) {
  let response; try { response = await fetchImpl(part.url, { signal: AbortSignal.timeout(600000) }); } catch (error) { throw new UserError(`The Spanish translator couldn't be downloaded: ${error.cause?.code ?? error.message}. Check your internet and press it again.`, 'bad_download'); }
  if (!response.ok || !response.body) throw new UserError(`The Spanish translator couldn't be downloaded (the site answered ${response.status}). Try again later, or pick Gemini.`, 'bad_download');
  const chunks = []; let seen = 0; for await (const c of response.body) { seen += c.length; if (seen > part.bytes) break; chunks.push(c); tick(c.length); } const all = Buffer.concat(chunks);
  if (seen !== part.bytes || sha(all) !== part.sha256) throw new UserError('A file of the Spanish translator isn\'t the one that was tested, so I didn\'t use it. It may have been updated or damaged on the way.', 'bad_download'); return all;
}
export async function getPcTranslator({ fetchImpl = fetch, onProgress = () => {} } = {}) {
  if (pcReady()) return; const half = `${folder()}.${process.pid}.half`; const total = PARTS.reduce((n, p) => n + p.bytes, 0); let done = 0; fs.rmSync(half, { recursive: true, force: true }); fs.mkdirSync(half, { recursive: true });
  try {
    for (const p of PARTS) { const file = await fetchPart(p, fetchImpl, (n) => { done += n; onProgress('Downloading the Spanish translator', done / total); }); const open = gunzipSync(file, { maxOutputLength: 64e6 }); if (p.as) fs.writeFileSync(path.join(half, p.as), open); else for (const [name, body] of untar(open)) if (Object.hasOwn(p.take, name)) fs.writeFileSync(path.join(half, p.take[name][0]), body); }
    fs.rmSync(folder(), { recursive: true, force: true }); fs.renameSync(half, folder()); if (!pcReady()) throw new UserError('The Spanish translator came incomplete. Press it again.', 'bad_download');
  } finally { fs.rmSync(half, { recursive: true, force: true }); }
}
export const removePcTranslator = () => fs.rmSync(folder(), { recursive: true, force: true });

/* the engine */
const PARTS_OF_GEMM = { int8_prepare_a: 'int8PrepareAFallback', int8_prepare_b: 'int8PrepareBFallback', int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback', int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback', int8_prepare_bias: 'int8PrepareBiasFallback', int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback', int8_select_columns_of_b: 'int8SelectColumnsOfBFallback' };
const SETTINGS = { 'beam-size': 1, normalize: '1.0', 'word-penalty': 0, 'cpu-threads': 0, 'gemm-precision': 'int8shiftAlphaAll', 'skip-cost': true, alignment: 'soft', quiet: true, 'quiet-translation': true, 'max-length-break': 128, 'mini-batch-words': 1024, workspace: 128, 'max-length-factor': '2.0' };
let engine = null;
async function load() {
  if (engine) return engine; if (!pcReady()) throw new UserError('The Spanish translator isn\'t on this PC yet. Press Get it on the video\'s page, or run: node cli.js spanish get', 'no_translator');
  const code = fs.readFileSync(at('engine.js')); if (sha(code) !== ENGINE) { removePcTranslator(); throw new UserError('The Spanish translator on this PC was changed or damaged, so I removed it. Get it again.', 'no_translator'); }
  const M = await new Promise((resolve, reject) => {
    const Module = { print() {}, printErr() {}, onAbort: (why) => reject(new Error(`the translator stopped: ${why}`)), onRuntimeInitialized: () => resolve(Module), instantiateWasm: (info, accept) => { const gemm = Object.fromEntries(Object.entries(PARTS_OF_GEMM).map(([k, n]) => [k, (...a) => Module.asm[n](...a)])); WebAssembly.instantiate(fs.readFileSync(at('engine.wasm')), { ...info, wasm_gemm: gemm }).then((r) => accept(r.instance), reject); return {}; } };
    // It was written for a web page and looks for one global name. It takes it once, at the start.
    globalThis.Module = Module; try { vm.runInThisContext(code.toString('utf8'), { filename: 'spanish-engine.js' }); } catch (error) { reject(error); }
  });
  const memory = (file, step) => { const b = fs.readFileSync(at(file)); const m = new M.AlignedMemory(b.length, step); m.getByteArrayView().set(b); return m; };
  const vocab = new M.AlignedMemoryList(); vocab.push_back(memory('vocab.spm', 64)); const yaml = Object.entries(SETTINGS).map(([k, v]) => `${k}: ${v}\n`).join('');
  engine = { M, model: new M.TranslationModel(yaml, memory('model.bin', 256), memory('words.bin', 64), vocab, null), service: new M.BlockingService({ cacheSize: 0 }) }; return engine;
}

// A list of English lines in, the same number of Spanish ones out. It works in this process and
// blocks it, so the page asks for it as a job.
export async function translateOnPc(lines, { onProgress = () => {} } = {}) {
  const { M, model, service } = await load(); const out = [];
  for (let from = 0; from < lines.length; from += 16) {
    const some = lines.slice(from, from + 16); const input = new M.VectorString(); const how = new M.VectorResponseOptions(); for (const t of some) { input.push_back(t); how.push_back({ alignment: false, html: false, qualityScores: false }); }
    const answers = service.translate(model, input, how); some.forEach((_, i) => out.push(answers.get(i).getTranslatedText().trim())); answers.delete(); input.delete(); how.delete(); onProgress(Math.min(1, (from + 16) / lines.length)); await new Promise((r) => { setImmediate(r); });
  }
  return out;
}
