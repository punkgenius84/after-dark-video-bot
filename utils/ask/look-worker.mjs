// Finds faces and people in a video, on the processor, on this PC. It runs on its own, so the
// rest of the bot goes on and the memory is given back when it's done. It gets one job:
// { ffmpeg, file, folder, threads, spans: [{ from, to, fps, people }] } and answers one line per look.
// Or { folder, threads, frames, times }: pictures that were drawn already, one after the other in a file.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const S = 640; const P = 416; const job = JSON.parse(process.argv[2]); const at = (f) => path.join(job.folder, f); const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const ort = await import(pathToFileURL(at('ort.node.min.mjs')).href); ort.env.wasm.numThreads = job.threads; ort.env.wasm.wasmBinary = fs.readFileSync(at('ort-wasm-simd-threaded.wasm')); ort.env.logLevel = 'error';
const open = (f) => ort.InferenceSession.create(fs.readFileSync(at(f)), { executionProviders: ['wasm'], logSeverityLevel: 3 }); const face = await open('yunet_n_640_640.onnx'); let person = null;
const iou = (a, b) => { const x = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])); const y = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])); return x * y / (a[2] * a[3] + b[2] * b[3] - x * y); };
const best = (list, same) => { list.sort((a, b) => b[4] - a[4]); const out = []; for (const b of list) if (out.every((k) => iou(k, b) < same)) out.push(b); return out; };
// Boxes are given as parts of the picture, 0 to 1 of its longest side.
async function faces(rgb) {
  const t = new Float32Array(3 * S * S); for (let i = 0; i < S * S; i += 1) { t[i] = rgb[i * 3 + 2]; t[S * S + i] = rgb[i * 3 + 1]; t[2 * S * S + i] = rgb[i * 3]; } const r = await face.run({ [face.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, S, S]) }); const list = [];
  for (const k of [8, 16, 32]) { const n = S / k; const [c, o, b] = ['cls', 'obj', 'bbox'].map((x) => r[`${x}_${k}`].data); for (let i = 0; i < n * n; i += 1) { const p = Math.sqrt(Math.max(0, Math.min(1, c[i])) * Math.max(0, Math.min(1, o[i]))); if (p < 0.55) continue; const w = Math.exp(b[i * 4 + 2]) * k; const h = Math.exp(b[i * 4 + 3]) * k; list.push([((i % n + b[i * 4]) * k - w / 2) / S, (((i / n | 0) + b[i * 4 + 1]) * k - h / 2) / S, w / S, h / S, p]); } } return best(list, 0.3);
}
async function people(rgb) {
  person ??= await open('yolox_nano.onnx'); const t = new Float32Array(3 * P * P); const z = S / P; for (let y = 0; y < P; y += 1) for (let x = 0; x < P; x += 1) { const u = Math.min(S - 2, x * z); const v = Math.min(S - 2, y * z); const a = u | 0; const b = v | 0; const fu = u - a; const fv = v - b; const q = (b * S + a) * 3; for (let c = 0; c < 3; c += 1) t[c * P * P + y * P + x] = (rgb[q + 2 - c] * (1 - fu) + rgb[q + 5 - c] * fu) * (1 - fv) + (rgb[q + S * 3 + 2 - c] * (1 - fu) + rgb[q + S * 3 + 5 - c] * fu) * fv; }
  const a = (await person.run({ [person.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, P, P]) }))[person.outputNames[0]].data; const list = []; let q = 0; for (const k of [8, 16, 32]) { const n = P / k; for (let i = 0; i < n * n; i += 1, q += 85) { const p = a[q + 4] * a[q + 5]; if (p < 0.35) continue; const w = Math.exp(a[q + 2]) * k; const h = Math.exp(a[q + 3]) * k; list.push([((a[q] + i % n) * k - w / 2) / P, ((a[q + 1] + (i / n | 0)) * k - h / 2) / P, w / P, h / P, p]); } } return best(list, 0.45);
}
const round = (l) => l.map((b) => b.map((v) => Number(v.toFixed(4))));
if (job.frames) { const fd = fs.openSync(job.frames, 'r'); const rgb = Buffer.alloc(S * S * 3); for (const [i, t] of job.times.entries()) { if (fs.readSync(fd, rgb, 0, rgb.length, i * rgb.length) < rgb.length) process.exit(1); say({ t, faces: round(await faces(rgb)), people: round(await people(rgb)) }); } }
for (const span of job.spans ?? []) {
  const args = ['-hide_banner', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-ss', String(span.from), '-i', job.file, '-t', String(Math.max(0.2, span.to - span.from)), '-map', '0:v:0', '-an', '-vf', `fps=${span.fps}:round=down,scale=${S}:${S}:force_original_aspect_ratio=decrease:flags=area,pad=${S}:${S}:0:0:0x727272`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']; const child = spawn(job.ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] }); const size = S * S * 3; let parts = []; let have = 0; let n = 0; const ended = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
  for await (const chunk of child.stdout) { parts.push(chunk); have += chunk.length; while (have >= size) { const all = parts.length === 1 ? parts[0] : Buffer.concat(parts); const rgb = all.subarray(0, size); say({ t: span.from + n / span.fps, faces: round(await faces(rgb)), people: span.people ? round(await people(rgb)) : null }); parts = [all.subarray(size)]; have -= size; n += 1; } } const code = await ended; if (code) { console.error(`ffmpeg ${code}`); process.exit(1); } if (!n) say({ t: span.from, none: true });
}
say({ done: true }); process.exit(0);
