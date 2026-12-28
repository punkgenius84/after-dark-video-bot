// Builds the YouTube title, description, tags and chapters from the real script,
// real timings and real sources. No filler links, no invented score.
import { chapters } from '../utils/timeline.js';

const bytes = (t) => Buffer.byteLength(t, 'utf8');
const safe = (t) => t.replace(/[<>]/g, '');

export function fitTags(tags) {
  const kept = []; let used = 0;
  for (const raw of tags) {
    const tag = safe(raw).replace(/,/g, ' ').trim(); if (!tag || kept.some((k) => k.toLowerCase() === tag.toLowerCase())) continue;
    // YouTube counts a comma between tags, and quotes around a tag with a space.
    const cost = [...tag].length + (tag.includes(' ') ? 2 : 0) + (kept.length ? 1 : 0);
    if (used + cost > 500) continue;
    kept.push(tag); used += cost;
  }
  return kept;
}

export class SEOOptimizerAgent {
  constructor({ settings }) { this.settings = settings; }

  build(script, timeline, { ownVoice = false, real = false, face = false, footage = [], music = '' } = {}) {
    const marks = chapters(script, timeline); const parts = [script.description];
    if (marks.length) parts.push(`Chapters\n${marks.map((c) => `${c.at} ${c.title}`).join('\n')}`);
    if (script.sources.length) parts.push(`Sources\n${script.sources.map((s) => `${s.name}: ${s.url}`).join('\n')}`);
    if (!real) parts.push(ownVoice ? 'Narrated in my own voice, copied with my OK by the Pocket TTS software from Kyutai (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/).' : 'Narrated with a computer voice.');
    if (face) parts.push('The talking face is AI-made.');
    if (music) parts.push(music); // the credit a song's license asks for
    // Some licenses need the credit, so when it gets too long the rest is cut and the credits stay.
    const credits = footage.length ? safe(`\n\nFootage\n${footage.join('\n')}`) : ''; let description = safe(parts.filter(Boolean).join('\n\n'));
    while (bytes(description) + bytes(credits) > 5000 && description) description = [...description].slice(0, -50).join('');
    description += credits; return { title: script.title, description, tags: fitTags(script.tags), chapters: marks, categoryId: String(this.settings.category), language: this.settings.language };
  }
}
