// The free talking face: MuseTalk 1.5, run on this PC's NVIDIA card. You install it
// yourself (see the README). This only starts it and checks what comes out.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { env, paths } from './config.js';
import { run } from './ffmpeg.js';
import { UserError } from './logger.js';

let card;
export function graphicsCard() {
  if (card === undefined) { const r = spawnSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 8000, windowsHide: true }); const [name, mb] = (r.status === 0 ? r.stdout.split('\n')[0] : '').split(',').map((s) => s.trim()); card = name ? { name, gb: Number(mb) / 1024 } : null; }
  return card;
}

export function museTalkProblem({ gpu = graphicsCard } = {}) {
  const dir = env.museTalkDir; if (!dir) return 'The free face needs MuseTalk installed, and MUSETALK_DIR in .env set to its folder. See the README.';
  for (const f of ['scripts/inference.py', 'models/musetalkV15/unet.pth', 'models/musetalkV15/musetalk.json', 'models/whisper/config.json']) if (!fs.existsSync(path.join(dir, f))) return `MuseTalk isn't complete: ${f} is missing in ${dir}`;
  const found = gpu(); if (!found) return 'The free face needs an NVIDIA graphics card, and this PC doesn\'t show one.';
  if (found.gb < 3.5) return `The free face needs about 4 GB on the graphics card. This ${found.name} has ${found.gb.toFixed(1)} GB.`;
  return null;
}

// PyTorch is built for certain cards. The version MuseTalk asks for is from 2023, so an
// RTX 50 card is "found" and then fails halfway. Ask PyTorch itself, before the long part.
const ASK = `import json, torch
ok = torch.cuda.is_available()
print(json.dumps({"torch": torch.__version__, "found": ok, "name": torch.cuda.get_device_name(0) if ok else "", "card": list(torch.cuda.get_device_capability(0)) if ok else [], "built": torch.cuda.get_arch_list() if ok else []}))`;
export function cardMismatch({ torch, found, name, card = [], built = [] }) {
  if (!found) return `PyTorch ${torch} doesn't see a graphics card it can use. Update the NVIDIA driver, and install PyTorch the way the README says.`;
  const [major, minor] = card; const works = built.some((b) => { const n = Number(/^sm_(\d+)$/.exec(b)?.[1]); return Math.floor(n / 10) === major && n % 10 <= minor; });
  return works ? null : `The ${name} is too ${major >= 10 ? 'new' : 'old'} for PyTorch ${torch}, which MuseTalk uses. RTX 20, 30 and 40 cards work with it. Use HeyGen or voice only on this PC.`;
}
export async function checkCard() {
  let answer; try { const { stdout } = await run(env.museTalkPython, ['-c', ASK], { cwd: path.resolve(env.museTalkDir), timeoutMs: 180000 }); answer = JSON.parse(stdout.trim().split('\n').pop()); } catch (error) { throw new UserError(error.code === 'missing_program' ? `Python for MuseTalk wasn't found at "${env.museTalkPython}". Set MUSETALK_PYTHON in .env.` : `The Python at "${env.museTalkPython}" can't load PyTorch. Set MUSETALK_PYTHON in .env to the one inside the MuseTalk environment.`, 'no_face'); }
  const problem = cardMismatch(answer); if (problem) throw new UserError(problem, 'no_face');
}

// jobs: [{ wav, target }]. One start for all of them, because loading takes the longest.
export async function runMuseTalk({ face, jobs }) {
  const dir = path.resolve(env.museTalkDir); const name = `yta-${process.pid}`; const work = path.join(dir, 'results', name);
  // MuseTalk puts these names into shell commands without quotes. So everything it
  // gets is a short name of ours inside its own folder, never a name of yours.
  const rel = (f) => `results/${name}/${f}`; const picture = `face${path.extname(face)}`;
  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
  try {
    fs.copyFileSync(face, path.join(work, picture)); const tasks = {};
    jobs.forEach((j, i) => { fs.copyFileSync(j.wav, path.join(work, `audio${i}.wav`)); tasks[`task_${i}`] = { video_path: rel(picture), audio_path: rel(`audio${i}.wav`), result_name: `clip${i}.mp4` }; });
    fs.writeFileSync(path.join(work, 'jobs.yaml'), JSON.stringify(tasks, null, 1)); // JSON is valid YAML
    const programs = path.isAbsolute(env.ffmpeg) ? `${path.dirname(env.ffmpeg)}${path.delimiter}` : ''; const PATH = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    let log = '';
    try {
      const { stdout, stderr } = await run(env.museTalkPython, ['-m', 'scripts.inference', '--inference_config', rel('jobs.yaml'), '--result_dir', rel('out'), '--unet_model_path', 'models/musetalkV15/unet.pth', '--unet_config', 'models/musetalkV15/musetalk.json', '--version', 'v15', '--fps', '25', '--use_float16'], { cwd: dir, env: { ...process.env, [PATH]: `${programs}${process.env[PATH] ?? ''}`, PYTHONIOENCODING: 'utf-8' } }); log = `${stdout.slice(-3000)}\n${stderr.slice(-3000)}`;
    } catch (error) { throw new UserError(error.code === 'missing_program' ? `Python for MuseTalk wasn't found at "${env.museTalkPython}". Set MUSETALK_PYTHON in .env.` : `MuseTalk stopped: ${error.message.slice(-600)}`, 'face_failed'); }
    // It ends without an error even when a clip failed, so go by the files.
    jobs.forEach((j, i) => { const made = path.join(work, 'out', 'v15', `clip${i}.mp4`); if (!fs.existsSync(made)) { const why = /Error occurred during processing: (.+)/.exec(log)?.[1]; throw new UserError(`MuseTalk made no clip${why ? `: ${why}` : ''}. Try another picture, with one clear face looking at the camera.`, 'face_failed'); } fs.copyFileSync(made, j.target); });
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
