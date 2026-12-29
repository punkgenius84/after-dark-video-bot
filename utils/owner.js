// What a channel is about, what its owner thinks, and how the owner talks. All of it is typed by
// the owner and blank as shipped: the bot works without it. It is one entry in the settings, so
// each copy of the bot, and so each channel, keeps its own.
//
// A view goes into a script only as the owner wrote it. The writer picks one by its number, and
// may never add a reason, a story or an opinion of its own to it.
import { loadSettings, saveSettings } from './config.js';
import { UserError } from './logger.js';

export const MOST = { about: 400, views: 20, view: 220, talk: 2000 };
const line = (t) => String(t ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, ' ').replace(/\s+/g, ' ').trim();
const unlock = (t) => t.replace(/END OF \w+/gi, ' ').replace(/\s+/g, ' ').trim(); // nothing in it can close the part of the prompt it stands in

export function ownerOf(settings) {
  const o = settings?.owner && typeof settings.owner === 'object' ? settings.owner : {}; const views = []; for (const v of Array.isArray(o.views) ? o.views : []) { const t = unlock(line(v)).slice(0, MOST.view); if (t && !views.some((x) => x.toLowerCase() === t.toLowerCase())) views.push(t); }
  return { about: unlock(line(o.about)).slice(0, MOST.about), views: views.slice(0, MOST.views), talk: unlock(line(o.talk)).slice(0, MOST.talk) };
}
export function saveOwner(changes) {
  const now = ownerOf(loadSettings()); const { about, views, talk } = changes ?? {}; for (const [v, name] of [[about, 'what the channel is about'], [talk, 'how you talk']]) if (v !== undefined && typeof v !== 'string') throw new UserError(`Type ${name} as text.`);
  if (views !== undefined && (!Array.isArray(views) || views.some((v) => typeof v !== 'string'))) throw new UserError('Send your views as a list of lines.'); if (views && views.filter((v) => v.trim()).length > MOST.views) throw new UserError(`${MOST.views} views is the most. Keep the ones you feel strongest about.`);
  const long = views?.find((v) => line(v).length > MOST.view); if (long) throw new UserError(`This one is too long: "${line(long).slice(0, 60)}...". Keep each view to one sentence.`);
  const next = ownerOf({ owner: { ...now, ...(about === undefined ? {} : { about }), ...(views === undefined ? {} : { views }), ...(talk === undefined ? {} : { talk }) } }); saveSettings({ owner: next }); return { owner: next, moved: next.about !== now.about };
}

// For the writer. Nothing at all when the owner filled in nothing.
export function ownerPrompt(settings, { use = null } = {}) {
  const { about, views, talk } = ownerOf(settings); const parts = []; if (about) parts.push(`What this channel is about: ${about}`);
  const list = use === null ? views.map((v, i) => `${i + 1}. ${v}`) : [views[use - 1]].filter(Boolean).map((v) => `- ${v}`);
  if (list.length) parts.push(`${use === null ? 'What the owner of this channel thinks, in their own words. Use one only when it truly bears on this subject' : 'The owner\'s own view that this video stands on'}:\n${list.join('\n')}\nIt is said as the channel's view, in plain words, close to how the owner put it. Never add a reason, a story, a prediction or an experience that isn't written there, and never pass a view off as a fact.`);
  if (talk) parts.push(`How the owner talks. Take over the kind of words, the length of the sentences and the humor. Never its facts, names or stories:\n"""${talk.replace(/"""/g, '"')}"""`);
  return parts.length ? `${parts.join('\n\n')}\n\n` : '';
}
