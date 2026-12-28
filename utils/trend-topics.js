// Ideas for topics, so nobody has to start with an empty list: the keywords the owner gave their
// own channel, the tags of videos they made here, and general groups to pick from.
import { wordsOf } from './trend-names.js';

export const STARTERS = [
  { group: 'Security and privacy', topics: ['online scams', 'password safety', 'phone privacy', 'data breach', 'home network security'] },
  { group: 'Crypto and money', topics: ['bitcoin', 'crypto wallet security', 'saving money', 'investing for beginners', 'credit score'] },
  { group: 'Science and tech', topics: ['space news', 'artificial intelligence', 'quantum computing', 'new inventions', 'physics explained'] },
  { group: 'Faith', topics: ['Bible study', 'Christian faith', 'prayer', 'church history', 'Bible prophecy'] },
  { group: 'Cooking', topics: ['easy dinner recipes', 'baking bread', 'air fryer recipes', 'meal prep', 'barbecue'] },
  { group: 'Fitness and health', topics: ['home workout', 'strength training', 'running for beginners', 'better sleep', 'healthy habits'] },
  { group: 'History', topics: ['ancient history', 'World War II', 'unsolved mysteries', 'archaeology', 'American history'] },
  { group: 'Cars', topics: ['car repair', 'electric cars', 'used cars', 'classic cars', 'car maintenance'] },
  { group: 'Games', topics: ['new games', 'Minecraft', 'game reviews', 'retro games', 'gaming news'] },
  { group: 'Home and garden', topics: ['vegetable garden', 'home repair', 'woodworking', 'cleaning tips', 'solar power at home'] },
  { group: 'Travel and outdoors', topics: ['budget travel', 'camping', 'hiking', 'national parks', 'van life'] },
  { group: 'Music', topics: ['guitar lessons', 'music production', 'new music', 'piano for beginners', 'music history'] },
];

const tidy = (s) => String(s ?? '').replace(/[\p{Cc}\p{Cf}<>{}]/gu, ' ').replace(/^[\s:#"']+|[\s"',]+$/g, '').replace(/\s+/g, ' ').trim();
// YouTube keeps keywords in one line, with quotes around the ones that have a space in them.
export const keywordsOf = (line) => [...String(line ?? '').slice(0, 2000).matchAll(/"([^"]+)"|([^\s",]+)/g)].map((m) => tidy(m[1] ?? m[2])).filter(Boolean);

const LOOSE = new Set('youtube youtuber channel video videos subscribe vlog vlogs shorts short tips howto education educational entertainment official best top new'.split(' '));
function usable(list, { name = '', have = [] }) {
  const own = tidy(name).toLowerCase(); const seen = new Set(have.map((t) => t.toLowerCase())); const out = [];
  for (const raw of list) { const t = tidy(raw).slice(0, 60); const low = t.toLowerCase(); if (t.length < 3 || seen.has(low) || LOOSE.has(low) || low === own || (own && low.replace(/\s/g, '') === own.replace(/\s/g, '')) || /https?:|www\.|@/.test(low) || !/\p{L}/u.test(t) || t.split(' ').length > 5) continue; seen.add(low); out.push(t); }
  // A phrase searches better than one bare word, so phrases go first. The order is kept otherwise.
  return [...out.filter((t) => t.includes(' ')), ...out.filter((t) => !t.includes(' '))].slice(0, 8);
}

export async function readChannel(youtube, options) {
  const { data } = await youtube.channels.list({ part: ['snippet', 'brandingSettings'], mine: true, fields: 'items(snippet/title,brandingSettings/channel(title,keywords))' }, options); const mine = data.items?.[0]; const channel = mine?.brandingSettings?.channel;
  return { title: tidy(mine?.snippet?.title ?? channel?.title).slice(0, 100), keywords: keywordsOf(channel?.keywords).slice(0, 40) };
}
export function suggestTopics({ channel, videos, have }) {
  const fromChannel = usable(channel?.keywords ?? [], { name: channel?.title, have }); if (fromChannel.length) return { topics: fromChannel, from: 'channel' };
  const tags = new Map(); for (const v of videos) if (v.status !== 'failed') for (const t of new Set((v.details?.seo?.tags ?? []).map((x) => tidy(x).toLowerCase()))) if (wordsOf(t).size) tags.set(t, (tags.get(t) ?? 0) + 1);
  const fromVideos = usable([...tags].sort((a, b) => b[1] - a[1]).map(([t]) => t), { name: channel?.title, have }); return fromVideos.length ? { topics: fromVideos, from: 'videos' } : { topics: [], from: null };
}
