// Sends the approved Spanish to a video that is already on YouTube: the subtitles as their own
// track, and the title and description as YouTube's Spanish version of them. The English ones
// aren't touched. Both need only the permission the bot already has (youtube.force-ssl).
import { Readable } from 'node:stream';
import { approvedSpanish, noteSent } from './spanish.js';
import { missingStep } from './youtube-says.js';
import { Logger, UserError } from './logger.js';

const log = new Logger('upload'); const TRACK = 'Traducción automática'; // the name viewers see beside "Spanish"
const reason = (e) => e.response?.data?.error?.errors?.[0]?.reason ?? e.errors?.[0]?.reason;

async function sendTrack(youtube, videoId, es) {
  const media = () => ({ mimeType: 'application/octet-stream', body: Readable.from([Buffer.from(es.srt, 'utf8')]) }); const replace = (id) => youtube.captions.update({ part: ['id'], requestBody: { id }, media: media() });
  const find = async () => (await youtube.captions.list({ part: ['snippet'], videoId })).data.items?.find((c) => c.snippet?.language === 'es' && c.snippet.name === TRACK)?.id;
  // An answer that got lost: the track may be there already, so look before sending a second one.
  let id = es.sent.trackId ?? (es.sent.tried ? await find() : null); if (id) try { await replace(id); return id; } catch (error) { if (reason(error) !== 'captionNotFound' && error.response?.status !== 404) throw error; id = null; }
  try { return (await youtube.captions.insert({ part: ['snippet'], requestBody: { snippet: { videoId, language: 'es', name: TRACK, isDraft: false } }, media: media() })).data?.id ?? null; } catch (error) { if (reason(error) !== 'captionExists') throw error; id = await find(); if (!id) throw error; await replace(id); return id; }
}
async function sendText(youtube, videoId, es) {
  const now = (await youtube.videos.list({ part: ['snippet', 'localizations'], id: [videoId] })).data.items?.[0]; if (!now) throw Object.assign(new Error('not found'), { errors: [{ reason: 'videoNotFound' }] });
  if (!now.snippet?.defaultLanguage) throw new UserError('YouTube doesn\'t know yet which language your title is in. Set "Title and description language" to English in YouTube Studio, under Details, then send it again.');
  // Somebody's own Spanish title is not written over.
  const there = now.localizations?.es; if (there && there.title !== es.title && there.title !== es.sent.title) throw new UserError('This video already has another Spanish title on YouTube, so I left that alone. Take it out in YouTube Studio, under Subtitles, if you want this one.');
  const { data } = await youtube.videos.update({ part: ['localizations'], requestBody: { id: videoId, localizations: { ...now.localizations, es: { title: es.title, description: es.description } } } });
  if (data?.localizations && data.localizations.es?.title !== es.title) throw new Error('YouTube took it but shows another Spanish title.');
}

// Returns what went up and, for what didn't, why. "seen" names the exact Spanish that was approved.
export async function sendSpanish({ video, youtube, seen }) {
  if (video.status !== 'uploaded' || !video.youtube_id) throw new UserError('This video isn\'t on YouTube yet. The Spanish goes up with it.', 'wrong_state'); const es = approvedSpanish(video);
  if (!es) throw new UserError('Read the Spanish and approve it first.', 'wrong_state'); if (seen !== undefined && seen !== es.seen) throw new UserError('The Spanish changed after this page showed it. Reload the page and look again.', 'wrong_state');
  const fresh = es.sent.seen === es.seen ? es.sent : {}; const sent = { ...es.sent, seen: es.seen, captions: Boolean(fresh.captions), text: Boolean(fresh.text), problems: [], tried: true, at: new Date().toISOString() }; noteSent(video, sent);
  const step = async (name, words, work) => { if (sent[name]) return; try { await work(); sent[name] = true; } catch (error) { const text = error instanceof UserError ? error.message : missingStep('spanish', error).text; sent.problems.push(`The Spanish ${words} didn't go up. ${text}`); log.warn(`The Spanish ${words} didn't go up: ${text}`, error); } };
  await step('captions', 'subtitles', async () => { sent.trackId = await sendTrack(youtube, video.youtube_id, es); }); await step('text', 'title and description', async () => { await sendText(youtube, video.youtube_id, es); sent.title = es.title; });
  noteSent(video, sent); if (!sent.problems.length) log.ok('The Spanish subtitles, title and description are on YouTube.'); return { captions: sent.captions, text: sent.text, problems: sent.problems };
}
