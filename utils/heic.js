// iPhone photos. A HEIC file holds its picture as many small tiles, and ffmpeg only puts
// them together by itself since version 8.1. Older ones hand back one tile and call it the
// picture. So this finds the tiles in the file and lets ffmpeg decode and join them.
import fs from 'node:fs';
import { UserError } from './logger.js';

export const HEIC_HELP = 'This iPhone photo can\'t be opened here. On the iPhone, open Settings, Camera, Formats and pick Most Compatible, so new photos are JPG. For this one, open it on the PC and save it as JPG, or send it to yourself by email.';
const bad = () => new UserError(HEIC_HELP, 'no_heic');

// The boxes inside a stretch of the file: [{ type, at, end }].
function boxes(b, at, end) {
  const out = [];
  while (at + 8 <= end) {
    let size = b.readUInt32BE(at); const type = b.toString('latin1', at + 4, at + 8); let body = at + 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); body += 8; } else if (size === 0) size = end - at;
    if (size < body - at || at + size > end) throw bad(); out.push({ type, at: body, end: at + size }); at += size;
  }
  return out;
}

function readHeic(b) {
  const meta = boxes(b, 0, b.length).find((x) => x.type === 'meta'); if (!meta) throw bad();
  const inside = Object.fromEntries(boxes(b, meta.at + 4, meta.end).map((x) => [x.type, x])); const { pitm, iinf, iloc, iprp, iref, idat } = inside; if (!pitm || !iinf || !iloc || !iprp) throw bad();
  const uint = (at, size) => (size === 0 ? 0 : size === 8 ? Number(b.readBigUInt64BE(at)) : b.readUIntBE(at, size));
  const main = uint(pitm.at + 4, b[pitm.at] ? 4 : 2);

  const types = new Map(); for (const e of boxes(b, iinf.at + (b[iinf.at] ? 8 : 6), iinf.end)) { const wide = b[e.at] >= 3 ? 4 : 2; types.set(uint(e.at + 4, wide), b.toString('latin1', e.at + 6 + wide, e.at + 10 + wide)); }

  const places = new Map(); {
    const v = b[iloc.at]; const sizes = b.readUInt16BE(iloc.at + 4); const [off, len, base, index] = [sizes >> 12, sizes >> 8 & 15, sizes >> 4 & 15, v ? sizes & 15 : 0]; const wide = v < 2 ? 2 : 4; let p = iloc.at + 6; let n = uint(p, wide); p += wide;
    for (; n > 0; n -= 1) {
      const id = uint(p, wide); p += wide; let how = 0; if (v) { how = b.readUInt16BE(p) & 15; p += 2; } p += 2; const from = uint(p, base); p += base; let parts = b.readUInt16BE(p); p += 2; const list = [];
      for (; parts > 0; parts -= 1) { p += index; const o = uint(p, off); p += off; const l = uint(p, len); p += len; const start = (how === 1 ? idat?.at ?? NaN : 0) + from + o; if (!(start >= 0 && start + l <= b.length)) throw bad(); list.push(b.subarray(start, start + l)); }
      places.set(id, list);
    }
  }
  const dataOf = (id) => { const parts = places.get(id); if (!parts?.length) throw bad(); return Buffer.concat(parts); };

  const sub = Object.fromEntries(boxes(b, iprp.at, iprp.end).map((x) => [x.type, x])); if (!sub.ipco || !sub.ipma) throw bad(); const all = boxes(b, sub.ipco.at, sub.ipco.end); const has = new Map(); {
    const wide = b[sub.ipma.at] ? 4 : 2; const long = b[sub.ipma.at + 3] & 1; let p = sub.ipma.at + 4; let n = b.readUInt32BE(p); p += 4;
    for (; n > 0; n -= 1) { const id = uint(p, wide); p += wide; let k = b[p]; p += 1; const list = []; for (; k > 0; k -= 1) { list.push(all[(long ? b.readUInt16BE(p) & 0x7fff : b[p] & 0x7f) - 1]); p += long ? 2 : 1; } has.set(id, list.filter(Boolean)); }
  }
  const props = (id, type) => (has.get(id) ?? []).filter((x) => x.type === type); const size = (id) => { const [x] = props(id, 'ispe'); if (!x) throw bad(); return [b.readUInt32BE(x.at + 4), b.readUInt32BE(x.at + 8)]; };

  let tiles = [main]; let cols = 1; let rows = 1; let [w, h] = size(main);
  if (types.get(main) === 'grid') {
    const g = dataOf(main); rows = g[2] + 1; cols = g[3] + 1; [w, h] = g[1] & 1 ? [g.readUInt32BE(4), g.readUInt32BE(8)] : [g.readUInt16BE(4), g.readUInt16BE(6)];
    const wide = iref && b[iref.at] ? 4 : 2; tiles = []; for (const r of iref ? boxes(b, iref.at + 4, iref.end) : []) if (r.type === 'dimg' && uint(r.at, wide) === main) for (let i = 0, n = b.readUInt16BE(r.at + wide); i < n; i += 1) tiles.push(uint(r.at + wide + 2 + i * wide, wide));
  }
  if (tiles.length !== cols * rows || tiles.some((id) => types.get(id) !== 'hvc1')) throw bad();

  // Each tile becomes a frame of a plain HEVC stream, with its settings in front.
  const code = Buffer.from([0, 0, 0, 1]); const out = [];
  for (const id of tiles) {
    const [c] = props(id, 'hvcC'); if (!c) throw bad(); const long = (b[c.at + 21] & 3) + 1; let p = c.at + 23;
    for (let n = b[c.at + 22]; n > 0; n -= 1) { let k = b.readUInt16BE(p + 1); p += 3; for (; k > 0; k -= 1) { const l = b.readUInt16BE(p); out.push(code, b.subarray(p + 2, p + 2 + l)); p += 2 + l; } }
    const d = dataOf(id); for (let q = 0; q + long <= d.length;) { const l = d.readUIntBE(q, long); q += long; if (q + l > d.length) throw bad(); out.push(code, d.subarray(q, q + l)); q += l; }
  }
  // The turns the phone wrote down, as the numbers a JPG would use.
  const turns = (has.get(main) ?? []).flatMap((x) => (x.type === 'irot' ? [[1, 8, 3, 6][b[x.at] & 3]] : x.type === 'imir' ? [b[x.at] & 1 ? 2 : 4] : []));
  return { stream: Buffer.concat(out), cols, rows, w, h, tile: size(tiles[0]), turns };
}

export function openHeic(file) { try { return readHeic(fs.readFileSync(file)); } catch (error) { throw error instanceof UserError ? error : bad(); } }
