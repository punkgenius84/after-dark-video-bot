// Every call passes an argument list to the program itself. No shell, so a file
// name can never turn into a command.
import { spawn } from 'node:child_process';
import { env } from './config.js';
import { UserError } from './logger.js';

export const FFMPEG_HELP = 'ffmpeg is not installed or not on the PATH. In PowerShell run: winget install Gyan.FFmpeg   then open a new window. Or set FFMPEG_PATH in .env.';

export function run(program, args, { input, timeoutMs = 0, env: childEnv, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { windowsHide: true, cwd, env: childEnv ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; let err = '';
    const timer = timeoutMs ? setTimeout(() => child.kill(), timeoutMs) : null;
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => { err = (err + c).slice(-20000); });
    child.on('error', (e) => { clearTimeout(timer); reject(e.code === 'ENOENT' ? new UserError(program === env.ffmpeg || program === env.ffprobe ? FFMPEG_HELP : `${program} was not found`, 'missing_program') : e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString('utf8');
      if (code === 0) resolve({ stdout, stderr: err });
      else reject(new Error(`${program} failed (exit ${code}): ${err.trim().split('\n').slice(-6).join('\n')}`));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

export const ffmpeg = (args, options) => run(env.ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], options);

export async function probe(file) {
  const { stdout } = await run(env.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  return JSON.parse(stdout);
}

// A video only counts as finished after this passes. It reads the file that was
// written, not what the code meant to write.
// voiced: seconds of talking, when much of the video is quiet on purpose. ownPicture: the whole
// picture is a video of yours, which may well have a dark part.
export async function verifyVideo(file, { width, height, seconds, voiced = seconds, ownPicture = false }) {
  const info = await probe(file);
  const video = info.streams.find((s) => s.codec_type === 'video');
  const audio = info.streams.find((s) => s.codec_type === 'audio');
  const problems = [];
  if (!video) problems.push('no picture track');
  if (!audio) problems.push('no sound track');
  if (video && (video.width !== width || video.height !== height)) problems.push(`size is ${video.width}x${video.height}, not ${width}x${height}`);
  const length = Number(info.format.duration);
  if (!(Math.abs(length - seconds) < 0.75)) problems.push(`length is ${length}s, expected ${seconds.toFixed(2)}s`);
  let meanVolume = null;
  if (video && audio) {
    const { stderr } = await ffmpeg(['-i', file, '-vf', 'fps=2,scale=320:-2,blackdetect=d=2:pic_th=0.995:pix_th=0.02', '-af', 'volumedetect', '-f', 'null', '-']);
    meanVolume = Number(/mean_volume: (-?[\d.]+|-inf) dB/.exec(stderr)?.[1]);
    if (!(meanVolume - 10 * Math.log10(Math.min(1, voiced / seconds)) > -40)) problems.push('the sound track is silent');
    if (!ownPicture && /black_start/.test(stderr)) problems.push('part of the picture is black');
  }
  if (problems.length) throw new Error(`The finished video failed its check: ${problems.join('; ')}`);
  return { width: video.width, height: video.height, fps: video.avg_frame_rate, seconds: length, videoCodec: video.codec_name, audioCodec: audio.codec_name, meanVolume, bytes: Number(info.format.size) };
}
