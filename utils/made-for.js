// What each of several channels has for itself: its name in the videos, the line on the last screen and
// the two usual answers for YouTube. And which channel a video is being made for.
//
// The first channel uses the settings that were always there, so nothing changes with one channel, and
// going back to an older version keeps them. The others stand under "perChannel" in the settings. For a
// video, a small file in its folder says which channel it is for.
import fs from 'node:fs';
import path from 'node:path';
import { channels, FIRST, nameOf, pickChannel } from './channels.js';
import { loadSettings, saveSettings, useFor, writeJsonFile } from './config.js';

const OWN = ['channelName', 'endLine', 'declareMadeForKids', 'declarePaidPromotion'];
const topOf = (list, s) => list.find((c) => c.file === FIRST) ?? list.find((c) => c.id && c.id === s.topChannel) ?? list[0] ?? null;
const pick = (from) => Object.fromEntries(OWN.map((k) => [k, from[k]]));

// null for the first channel, which has the usual settings. A new one starts with its name on YouTube.
export function ownOf(id, list = channels()) {
  const s = loadSettings(null); const c = list.find((x) => x.id && x.id === id); if (!c || c === topOf(list, s)) return null;
  return { channelName: c.handle || c.name, endLine: '', declareMadeForKids: null, declarePaidPromotion: null, ...s.perChannel?.[c.id] };
}
// For the page: every channel with what it has.
export function allOwn() { const list = channels(); const s = loadSettings(null); return Object.fromEntries(list.filter((c) => c.id).map((c) => { const o = ownOf(c.id, list) ?? pick(s); return [c.id, { channelName: o.channelName, endLine: o.endLine, madeForKids: o.declareMadeForKids, paidPromotion: o.declarePaidPromotion }]; })); }
export function saveOwn(id, own) {
  const c = id ? pickChannel(id) : null; if (!c || !ownOf(c.id)) { saveSettings(own); return; } const { perChannel } = loadSettings(null); saveSettings({ perChannel: { ...perChannel, [c.id]: own } });
}
// After a channel is taken off. When it was the first one, the next one takes over the usual settings.
export function afterRemoval(gone, ownBefore) {
  const s = loadSettings(null); const { [gone.id]: _, ...perChannel } = s.perChannel ?? {}; const list = channels(); const next = topOf(list, { ...s, topChannel: '' });
  if (gone.file !== FIRST && gone.id !== s.topChannel) { saveSettings({ perChannel }); return; } const own = next?.id && ownBefore[next.id]; if (own) delete perChannel[next.id];
  saveSettings({ perChannel, topChannel: next?.id ?? '', ...(own ?? {}) });
}
export const ownNow = () => Object.fromEntries(channels().filter((c) => c.id).map((c) => [c.id, ownOf(c.id)]).filter(([, o]) => o));

/* which channel a video is for */
const note = (folder) => path.join(folder, 'channel.json'); let now = null;
// Everything this program makes from here on is for that channel. Without one, it is the main one when there are more.
export function makeFor(id) {
  const list = channels(); if (list.length < 2 || list.some((c) => !c.id)) { now = null; useFor(null); return null; } const c = id ? pickChannel(id) : list.find((x) => x.main); now = { id: c.id, name: nameOf(c) }; useFor(ownOf(c.id)); return c;
}
export function writeFor(folder) { if (!now) return; fs.mkdirSync(folder, { recursive: true }); writeJsonFile(note(folder), now); }
// The id, or null when that channel isn't here anymore, or when nobody said.
export function madeFor(folder) { let id = null; try { ({ id } = JSON.parse(fs.readFileSync(note(folder), 'utf8'))); } catch { return null; } return channels().some((c) => c.id && c.id === id) ? id : null; }
// What the page picked, as a part of the command. With one channel there is nothing to pick.
export const channelArgs = (id) => (id && channels().length > 1 ? [`--channel=${pickChannel(id).id}`] : []);
