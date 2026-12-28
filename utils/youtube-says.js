// What Google's answers mean, in plain words. Google writes some of them for a web page,
// with &#39; and links in them. Here they become text, and the page only shows them as text.
import { hideSecrets } from './logger.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
export function plain(text) {
  const bare = String(text ?? '').replace(/<\/?[a-z!][^<>]*>/gi, ''); // tags first, so a decoded "<" stays a plain letter
  // One pass, so "&amp;lt;" ends as "&lt;" and nothing is decoded twice.
  const read = bare.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, dec, hex, name) => { if (name) return NAMED[name.toLowerCase()]; const n = dec ? Number(dec) : parseInt(hex, 16); return n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? all : String.fromCodePoint(n); });
  return hideSecrets(read.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim());
}

// The video is up and one of the small steps after it didn't work.
export const EXTRAS = { thumbnail: { name: 'thumbnail', file: 'thumbnail.jpg' }, captions: { name: 'captions', file: 'captions.srt' } };
export const VERIFY = 'https://www.youtube.com/verify'; export const VERIFY_HELP = 'https://support.google.com/youtube/answer/171664';
const RAN_OUT = 'Your YouTube sign-in has run out. Open Setup, sign in to YouTube again, then send it again.';
function meaning(step, said, code, status) {
  if (step === 'thumbnail' && /permissions? to upload and set custom/i.test(said)) return ['phone', 'YouTube takes your own thumbnail only after you verify your phone number. You do that once. Then come back and send it again.'];
  if (/invalid_grant/.test(said) || status === 401) return ['sign_in', RAN_OUT];
  if (/quotaExceeded|dailyLimitExceeded/.test(code) || /exceeded your quota/i.test(said)) return ['limit', 'Your Google project has used up what YouTube allows it for today. Send it again tomorrow.'];
  if (/rateLimitExceeded/i.test(code) || status === 429) return ['limit', `YouTube says that was too many ${step === 'thumbnail' ? 'thumbnails' : 'requests'} for now. Try again in 24 hours.`];
  if (code === 'videoNotFound') return ['gone', 'YouTube can\'t find this video anymore. Look in YouTube Studio.'];
  return ['other', `YouTube said: ${said.slice(0, 300) || 'nothing about why'}`];
}
export function missingStep(step, error, at = new Date().toISOString(), again = false) {
  const google = error.response?.data?.error; const code = String(google?.errors?.[0]?.reason ?? error.errors?.[0]?.reason ?? ''); const status = Number(error.response?.status ?? error.status) || 0;
  const [why, text] = meaning(step, plain(google?.message ?? error.message), code, status); return { step, why, text, at, again };
}
export const notReady = (at = new Date().toISOString()) => ({ step: 'thumbnail', why: 'processing', text: 'YouTube is still working on this Short, and it only takes a thumbnail after that. Give it a few minutes, then press the button.', at, again: false });
export const wrongPrivacy = (got, wanted, at = new Date().toISOString()) => ({ step: 'privacy', why: 'privacy', text: `YouTube set the video to ${got}, not ${wanted}. You can change it in YouTube Studio.`, at, again: false });

// Versions before this one kept it all in one line: "Uploaded, but: Thumbnail (...): why; Captions: why".
export function readOld(row) {
  if (row?.status !== 'uploaded' || !row.error?.startsWith('Uploaded, but: ')) return row;
  const missing = row.error.slice(15).split(/; (?=Thumbnail \(|Captions: |YouTube set the video to )/).map((p) => {
    const privacy = /^YouTube set the video to (\w+), not (\w+)/.exec(p); if (privacy) return wrongPrivacy(privacy[1], privacy[2], row.updated_at);
    const step = p.startsWith('Captions: ') ? 'captions' : 'thumbnail'; return missingStep(step, { message: p.replace(/^(Captions|Thumbnail( \([^)]*\))?): /, '') }, row.updated_at);
  });
  return { ...row, error: null, missing };
}
export function goodNews(missing) {
  if (!missing?.length) return null; const names = missing.map((m) => ({ thumbnail: 'thumbnail', captions: 'captions', privacy: 'privacy setting' }[m.step])); const one = names.length === 1 && names[0] !== 'captions';
  return `Your video is on YouTube. The ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} ${one ? 'needs' : 'need'} one more step.`;
}
