// Draws frames and feeds them straight to ffmpeg. Nothing is saved per frame, so a
// render needs no extra disk space.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { env } from './config.js';
import { ffmpeg, FFMPEG_HELP } from './ffmpeg.js';
import { UserError } from './logger.js';

export const FPS = 30;

// YouTube plays sound at about -14 LUFS, so measure the narration and match that.
async function loudness(wav) {
  const target = 'I=-14:TP=-1.5:LRA=11';
  const { stderr } = await ffmpeg(['-i', wav, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-']);
  const m = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
  if (!Number.isFinite(Number(m.input_i))) throw new Error('The narration is silent.');
  return `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}

// mastered: the sound already has its final level (soundtrack.js), so leave it alone.
export async function renderVideo({ painter, seconds, wav, output, mastered = false, onProgress = () => {}, onLook = null }) {
  const { W, H, canvas } = painter; const frames = Math.round(seconds * FPS);
  const child = spawn(env.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0', '-i', wav,
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-af', mastered ? 'anull' : await loudness(wav),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-g', String(FPS * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '384k', '-ar', '48000', '-ac', '2', '-t', String(seconds), '-movflags', '+faststart', output], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = ''; child.stderr.on('data', (c) => { errors = (errors + c).slice(-4000); });
  const finished = new Promise((resolve, reject) => {
    child.on('error', (e) => reject(e.code === 'ENOENT' ? new UserError(FFMPEG_HELP, 'missing_program') : e));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped (exit ${code}): ${errors.trim()}`))));
  });
  finished.catch(() => {});
  child.stdin.on('error', () => {}); // the exit code above carries the real reason
  let looked = 0; // the dashboard shows a frame every two seconds while this runs
  const stopped = finished.then(() => 'stopped', () => 'stopped');
  for (let i = 0; i < frames; i += 1) {
    try { await painter.seek(i / FPS); } catch (error) { child.kill(); throw error; }
    painter.draw(i / FPS);
    if (child.stdin.destroyed) break;
    // canvas.data() is a view of live memory, so ffmpeg must take a copy.
    if (!child.stdin.write(Buffer.from(canvas.data()))) if (await Promise.race([once(child.stdin, 'drain').catch(() => 'stopped'), stopped]) === 'stopped') break;
    if (i % FPS === 0) onProgress(i / frames);
    if (onLook && Date.now() - looked > 2000) { looked = Date.now(); await onLook(canvas); }
  }
  painter.close(); child.stdin.end();
  await finished;
  onProgress(1);
}

// A picture that is finished already gets its sound. The picture is copied as it is.
export async function joinSound({ video, wav, seconds, output, onProgress = () => {} }) {
  onProgress(0); await ffmpeg(['-v', 'error', '-protocol_whitelist', 'file', '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '384k', '-ar', '48000', '-ac', '2', '-t', String(seconds), '-map_metadata', '-1', '-movflags', '+faststart', output]); onProgress(1);
}
