// 16-bit mono WAV in and out, so narration can be joined sample by sample and
// the captions can use the real length of every sentence.
import fs from 'node:fs';

export function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error(`${file} is not a WAV file`);
  let at = 12; let format = null;
  while (at + 8 <= b.length) {
    const id = b.toString('latin1', at, at + 4); const size = b.readUInt32LE(at + 4); const start = at + 8;
    if (id === 'fmt ') format = { tag: b.readUInt16LE(start), channels: b.readUInt16LE(start + 2), rate: b.readUInt32LE(start + 4), bits: b.readUInt16LE(start + 14) };
    if (id === 'data') {
      if (!format || format.bits !== 16 || format.channels !== 1) throw new Error(`${file} must be 16-bit mono`);
      const end = Math.min(start + size, b.length) & ~1;
      const samples = new Int16Array((end - start) >> 1);
      for (let i = 0; i < samples.length; i += 1) samples[i] = b.readInt16LE(start + i * 2);
      return { samples, rate: format.rate };
    }
    at = start + size + (size % 2);
  }
  throw new Error(`${file} has no sound in it`);
}

export function writeWav(file, samples, rate) {
  const header = Buffer.alloc(44); const bytes = samples.length * 2;
  header.write('RIFF', 0); header.writeUInt32LE(36 + bytes, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(bytes, 40);
  fs.writeFileSync(file, Buffer.concat([header, Buffer.from(samples.buffer, samples.byteOffset, bytes)]));
}

// Voices leave uneven silence around a sentence. Trim it so the pauses are ours.
export function trimSilence(samples, rate, threshold = 200) {
  let a = 0; let z = samples.length;
  while (a < z && Math.abs(samples[a]) < threshold) a += 1;
  while (z > a && Math.abs(samples[z - 1]) < threshold) z -= 1;
  const pad = Math.round(rate * 0.04);
  return samples.subarray(Math.max(0, a - pad), Math.min(samples.length, z + pad));
}
