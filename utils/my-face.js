// The picture or short video the talking face is made from. It stays on this PC
// unless you choose HeyGen, which needs the picture sent to it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { ffmpeg, probe } from './ffmpeg.js';
import { paths } from './config.js';
import { UserError } from './logger.js';

export const faceFolder = () => path.join(paths.data, 'my-face');
const file = (name) => { const f = path.join(faceFolder(), name); return fs.existsSync(f) ? f : null; };
export const facePhoto = () => file('face.jpg');
export const faceVideo = () => file('face.mp4');
export const fileKey = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16);

const VIDEO = /\.(?:mp4|mov|webm|mkv|m4v)$/i;

export async function addMyFace(source, { mine } = {}) {
  if (mine !== true) throw new UserError('Say whose face it is first: add --mine yes if it is your own face, or if its owner told you that you can use it this way.', 'needs_answer');
  if (!fs.existsSync(source)) throw new UserError(`There is no file at ${source}`, 'not_found');
  fs.mkdirSync(faceFolder(), { recursive: true }); const video = VIDEO.test(source); const done = path.join(faceFolder(), video ? 'face.mp4' : 'face.jpg'); const temp = path.join(faceFolder(), video ? 'checking.mp4' : 'checking.jpg');
  try {
    if (video) {
      let info; try { info = await probe(source); } catch { throw new UserError('That video can\'t be opened. Use an .mp4 or .mov.', 'bad_face'); }
      const seconds = Number(info.format.duration); const picture = info.streams.find((s) => s.codec_type === 'video');
      if (!picture || !(seconds >= 3)) throw new UserError('Use a video of at least 3 seconds with your face in it.', 'bad_face');
      // 25 frames a second is what the free tool was trained on. Location and phone details are left out.
      await ffmpeg(['-i', source, '-t', '60', '-an', '-map_metadata', '-1', '-vf', 'fps=25,scale=-2:min(1080\\,ih)', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', temp]);
    } else {
      let image; try { image = await loadImage(fs.readFileSync(source)); } catch { throw new UserError('That picture can\'t be opened. Use a .jpg or .png. On an iPhone, export it as JPEG.', 'bad_face'); }
      if (Math.min(image.width, image.height) < 512) throw new UserError(`That picture is ${image.width} x ${image.height}. Use one that is at least 512 pixels on its short side.`, 'bad_face');
      // Drawn again as a new file, so the place and phone stored in the photo don't go along.
      const scale = Math.min(1, 1920 / Math.max(image.width, image.height)); const w = Math.round(image.width * scale / 2) * 2; const h = Math.round(image.height * scale / 2) * 2;
      const canvas = createCanvas(w, h); const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(image, 0, 0, w, h); fs.writeFileSync(temp, await canvas.encode('jpeg', 93));
    }
    fs.renameSync(temp, done); return done;
  } finally { fs.rmSync(temp, { force: true }); }
}

export function forgetMyFace() { fs.rmSync(faceFolder(), { recursive: true, force: true }); fs.rmSync(path.join(paths.data, 'face-cache'), { recursive: true, force: true }); }
