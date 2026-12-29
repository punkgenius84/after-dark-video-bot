// Plays a video file into a canvas, one frame for each frame of the finished video.
import { spawn } from 'node:child_process';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { env } from './config.js';
import { probe } from './ffmpeg.js';
import { UserError } from './logger.js';

const FPS = 30;

export class ClipReader {
  // own: { start, end, slow, whole, sides } for a video of yours that was placed by hand.
  constructor(file, w, h, { loop = false, own = null } = {}) {
    this.own = own; this.check = loop || Boolean(own); this.file = file; this.w = Math.round(w / 2) * 2; this.h = Math.round(h / 2) * 2; this.loop = loop; this.size = this.w * this.h * 4;
    this.canvas = createCanvas(this.w, this.h); this.index = -1; this.child = null;
  }

  async #open(index) {
    this.close();
    if (this.seconds === undefined) { try { this.seconds = Number((await probe(this.file)).format.duration); } catch { throw new UserError(`The video ${this.file} can't be opened.`, 'bad_clip'); } }
    if (this.own) { this.#openOwn(index); return; }
    const at = index / FPS; const last = Math.max(0, this.seconds - 0.1); const from = this.loop ? at % this.seconds : Math.min(at, last);
    this.#play(index, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...(this.loop ? ['-stream_loop', '-1'] : []), '-ss', from.toFixed(3), '-i', this.file, '-an',
      '-vf', `fps=${FPS},scale=${this.w}:${this.h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${this.w}:${this.h},setsar=1`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
  }

  // The piece you picked, slowed down or not, filling the frame or whole with something at the sides.
  #openOwn(index) {
    const { start, end, slow = 1, whole, sides } = this.own; const { w, h } = this; const long = Math.max(0.05, (Math.min(end, this.seconds) - start) * slow); const at = index / FPS; const early = this.earlier ?? 0; const from = Math.max(0, this.loop ? at % long - early : Math.min(at, long - 0.1 - early));
    const size = (how, x = w, y = h) => `scale=${x}:${y}:force_original_aspect_ratio=${how}:flags=bicubic`; const inside = `${size('decrease')},setsar=1`;
    // The sides are the edges of your picture drawn out and blurred, so it's more of your wall and never a second you.
    const across = w >= h; const part = (v) => Math.max(2, Math.round(v / 24)) * 2; const half = across ? `${part(w / 2)}:${part(h)}` : `${part(w)}:${part(h / 2)}`; const look = !whole ? `${size('increase')},crop=${w}:${h},setsar=1` : sides === 'theme' ? `${inside},format=rgba,pad=${w}:${h}:-1:-1:color=black@0`
      : `split=3[a][e][b];[a]crop=${across ? 'iw*0.06:ih:0:0' : 'iw:ih*0.06:0:0'},scale=${half}:flags=area,setsar=1[l];[e]crop=${across ? 'iw*0.06:ih:iw*0.94:0' : 'iw:ih*0.06:0:ih*0.94'},scale=${half}:flags=area,setsar=1[r];[l][r]${across ? 'hstack' : 'vstack'},format=rgb24,gblur=sigma=7,colorchannelmixer=rr=0.55:gg=0.55:bb=0.55,scale=${w}:${h}:flags=bicubic,setsar=1[c];[b]${inside},format=rgb24[d];[c][d]overlay=(W-w)/2:(H-h)/2:format=rgb`;
    this.#play(index, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-ss', (start + from / slow).toFixed(3), '-t', Math.max(0.034, (long - from) / slow).toFixed(3), '-i', this.file, '-an', '-vf', `${slow !== 1 ? `setpts=PTS*${slow.toFixed(6)},` : ''}fps=fps=${FPS}:start_time=0,${look}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
  }

  #play(index, args) {
    this.child = spawn(env.ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); this.fresh = 0;
    this.child.on('error', () => {}); this.stream = this.child.stdout[Symbol.asyncIterator](); this.parts = []; this.held = 0; this.index = index - 1; this.ended = false;
  }

  // One frame of bytes, or null when the file is over.
  async #next() {
    while (this.held < this.size) { const { value, done } = await this.stream.next(); if (done) return null; this.parts.push(value); this.held += value.length; }
    const all = Buffer.concat(this.parts); this.parts = [all.subarray(this.size)]; this.held = all.length - this.size; return all.subarray(0, this.size);
  }

  // At its end a video of yours starts over, if you asked for that.
  async #over(index) {
    const none = !this.fresh;
    // So near the end that no frame was left. Look a little earlier.
    if (this.own && none && !this.got && (this.earlier ?? 0) < 1) { this.earlier = (this.earlier ?? 0) + 0.3; await this.#open(index); return; }
    if (!this.own || !this.loop || !this.got) { this.ended = true; return; }
    if (none) { this.close(); this.index = index; return; } // hold this frame, and start over at the next
    await this.#open(this.index + 1);
  }

  // Asking for a time a little ahead reads on. Going back, or far ahead, starts again there.
  async frameAt(t) {
    const index = Math.max(0, Math.round(t * FPS)); let fresh = null;
    if (!this.child || index < this.index || (!this.ended && index - this.index > FPS * 3)) await this.#open(index);
    while (!this.ended && this.index < index) { const data = await this.#next(); if (data) { fresh = data; this.index += 1; this.fresh += 1; this.got = true; } else await this.#over(index); }
    if (fresh) { this.canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(fresh.buffer, fresh.byteOffset, fresh.length), this.w, this.h), 0, 0); this.shown = true; }
    if (!this.shown) throw new UserError(`The video ${this.file} has no picture I can read.`, 'bad_clip');
    return this.canvas; // past the end, the last frame stays
  }

  close() { this.child?.kill(); this.child?.stdout.destroy(); this.child = null; }
}
