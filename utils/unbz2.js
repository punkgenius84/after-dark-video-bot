// Opens a .bz2 file without any other program. Windows 10's own tar can't: it looks for a "bzip2"
// program that Windows doesn't have. This runs as a process of its own, so the bot's page keeps working:
//   node unbz2.js in.tar.bz2 out.tar
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CRC = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; CRC[i] = c >>> 0; }
const bad = (why) => new Error(`the .bz2 file is damaged (${why})`);

export function unbz2(data, write) {
  let at = 0; let hold = 0; let have = 0;
  const bits = (n) => { while (have < n) { if (at >= data.length) throw bad('it ends too early'); hold = ((hold << 8) | data[at++]) >>> 0; have += 8; } have -= n; const v = (hold >>> have) & ((1 << n) - 1); hold &= (1 << have) - 1; return v; };
  const long = () => ((bits(16) << 16) | bits(16)) >>> 0;
  const out = Buffer.allocUnsafe(1 << 20); let filled = 0; const flush = () => { if (filled) write(out.subarray(0, filled)); filled = 0; };
  while (at < data.length) {
    if (bits(8) !== 0x42 || bits(8) !== 0x5a || bits(8) !== 0x68) throw bad('no BZh');
    const size = (bits(8) - 48) * 100000; if (size < 100000 || size > 900000) throw bad('block size');
    const tt = new Uint32Array(size); let whole = 0;
    for (;;) {
      const a = bits(24); const b = bits(24);
      if (a === 0x177245 && b === 0x385090) { if (long() !== whole) throw bad('checksum'); break; }
      if (a !== 0x314159 || b !== 0x265359) throw bad('block start');
      const wanted = long(); if (bits(1)) throw bad('an old kind'); const origin = bits(24);
      const seq = []; const rows = bits(16); for (let i = 0; i < 16; i++) if (rows & (0x8000 >> i)) { const row = bits(16); for (let j = 0; j < 16; j++) if (row & (0x8000 >> j)) seq.push(i * 16 + j); }
      const mtf = Uint8Array.from({ length: 256 }, (_, i) => seq[i] ?? 0); const symbols = seq.length + 2; if (!seq.length) throw bad('no symbols');
      const groups = bits(3); const count = bits(15); if (groups < 2 || groups > 6 || !count) throw bad('tables');
      const order = [0, 1, 2, 3, 4, 5]; const pick = new Uint8Array(count); for (let i = 0; i < count; i++) { let j = 0; while (bits(1)) if (++j >= groups) throw bad('table number'); const v = order.splice(j, 1)[0]; order.unshift(v); pick[i] = v; }
      const tables = [];
      for (let g = 0; g < groups; g++) {
        const lens = new Uint8Array(symbols); let len = bits(5); for (let i = 0; i < symbols; i++) { for (;;) { if (len < 1 || len > 20) throw bad('code length'); if (!bits(1)) break; len += bits(1) ? -1 : 1; } lens[i] = len; }
        const limit = new Int32Array(22).fill(-1); const base = new Int32Array(22); const perm = []; let code = 0;
        for (let n = 1; n <= 20; n++) { base[n] = perm.length - code; for (let i = 0; i < symbols; i++) if (lens[i] === n) { perm.push(i); code++; } limit[n] = code - 1; code <<= 1; }
        tables.push({ limit, base, perm: Uint16Array.from(perm) });
      }
      const freq = new Uint32Array(256); let n = 0; let run = 0; let step = 1; let group = 0; let left = 0; let t = null;
      for (;;) {
        if (!left) { if (group >= count) throw bad('too few tables'); t = tables[pick[group++]]; left = 50; } left--;
        let len = 1; let code = bits(1); while (code > t.limit[len]) { if (++len > 20) throw bad('code'); code = (code << 1) | bits(1); }
        const s = t.perm[code + t.base[len]]; if (s === undefined) throw bad('code');
        if (s < 2) { run += step << s; step <<= 1; if (run > size) throw bad('too long a run'); continue; }
        if (run) { if (n + run > size) throw bad('too big a block'); const v = mtf[0]; freq[v] += run; tt.fill(v, n, n + run); n += run; run = 0; step = 1; }
        if (s === symbols - 1) break;
        if (n >= size) throw bad('too big a block'); const p = s - 1; const v = mtf[p]; mtf.copyWithin(1, 0, p); mtf[0] = v; freq[v]++; tt[n++] = v;
      }
      if (origin >= n) throw bad('start');
      let sum = 0; for (let i = 0; i < 256; i++) { const f = freq[i]; freq[i] = sum; sum += f; }
      for (let i = 0; i < n; i++) { const v = tt[i] & 255; tt[freq[v]++] |= i << 8; }
      let pos = tt[origin] >>> 8; let same = 0; let last = -1; let crc = 0xffffffff;
      for (let i = 0; i < n; i++) {
        const e = tt[pos]; const v = e & 255; pos = e >>> 8;
        if (same === 4) { for (let k = 0; k < v; k++) { crc = (crc << 8) ^ CRC[(crc >>> 24) ^ last]; if (filled === out.length) flush(); out[filled++] = last; } same = 0; last = -1; continue; }
        if (v === last) same++; else { same = 1; last = v; }
        crc = (crc << 8) ^ CRC[(crc >>> 24) ^ v]; if (filled === out.length) flush(); out[filled++] = v;
      }
      crc = ~crc >>> 0; if (crc !== wanted) throw bad('checksum'); whole = (((whole << 1) | (whole >>> 31)) ^ crc) >>> 0;
    }
    have = 0; hold = 0;
  }
  flush();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const to = fs.openSync(process.argv[3], 'w'); unbz2(fs.readFileSync(process.argv[2]), (part) => { let done = 0; while (done < part.length) done += fs.writeSync(to, part, done); }); fs.closeSync(to);
}
