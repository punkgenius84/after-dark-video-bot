// Reads and writes plain zip files with Node alone. Reading trusts nothing: sizes are
// limited, names are only returned as text, and the caller decides which ones are allowed.
import zlib from 'node:zlib';

const fail = (why) => { throw new Error(`The zip can't be used: ${why}.`); };

export function readZip(bytes, { maxFiles = 5000, maxTotal = 500e6 } = {}) {
  let end = -1; for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) if (bytes.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) fail('it is cut off or not a zip'); const count = bytes.readUInt16LE(end + 10); let at = bytes.readUInt32LE(end + 16); if (count > maxFiles) fail('it has too many files');
  const files = new Map(); const names = new Set(); let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.length || bytes.readUInt32LE(at) !== 0x02014b50) fail('its table is damaged');
    const flags = bytes.readUInt16LE(at + 8); const method = bytes.readUInt16LE(at + 10); const crc = bytes.readUInt32LE(at + 16); const packed = bytes.readUInt32LE(at + 20); const size = bytes.readUInt32LE(at + 24); const nameSize = bytes.readUInt16LE(at + 28); const mode = bytes.readUInt32LE(at + 38) >>> 16; const local = bytes.readUInt32LE(at + 42);
    const name = bytes.toString('utf8', at + 46, at + 46 + nameSize); at += 46 + nameSize + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    if (flags & 1) fail('it is locked with a password'); if ((mode & 0xf000) === 0xa000) fail('it has a link in it'); if (names.has(name.toLowerCase())) fail('a name is in it twice'); names.add(name.toLowerCase());
    if (name.endsWith('/')) continue; total += size; if (total > maxTotal) fail('it is too big when unpacked'); if (local + 30 > bytes.length || bytes.readUInt32LE(local) !== 0x04034b50) fail('its table is damaged');
    const from = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28); const raw = bytes.subarray(from, from + packed); if (raw.length !== packed) fail('it is cut off');
    let data; if (method === 0) data = raw; else if (method === 8) { try { data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) }); } catch { fail('a file in it is damaged'); } } else fail('it is packed in a way I don\'t know');
    if (data.length !== size || zlib.crc32(data) !== crc) fail('a file in it is damaged'); files.set(name, data);
  }
  return files;
}

// The same files always give the same zip, byte for byte. "date" is one time for all of them.
export function writeZip(files, date = new Date()) {
  const time = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1); const day = ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const parts = []; const table = []; let at = 0;
  for (const [name, data] of files) {
    const title = Buffer.from(name, 'utf8'); const packed = zlib.deflateRawSync(data, { level: 9 }); const store = packed.length >= data.length; const body = store ? data : packed;
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt16LE(store ? 0 : 8, 8); head.writeUInt16LE(time, 10); head.writeUInt16LE(day, 12); head.writeUInt32LE(zlib.crc32(data), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(title.length, 26);
    const row = Buffer.alloc(46); row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(20, 4); head.copy(row, 6, 4, 30); row.writeUInt32LE(at, 42);
    parts.push(head, title, body); table.push(row, title); at += 30 + title.length + body.length;
  }
  const rows = Buffer.concat(table); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length ?? files.size, 8); end.writeUInt16LE(files.length ?? files.size, 10); end.writeUInt32LE(rows.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, rows, end]);
}
