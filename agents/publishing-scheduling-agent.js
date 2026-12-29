// Approval and upload. Nothing reaches YouTube without an approval that a person
// gave for that exact video file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { youtube as youtubeApi } from '@googleapis/youtube';
import { channelFor, channels, FIRST, nameOf, pickChannel, whoAmI } from '../utils/channels.js';
import { getAuth, learnChannels, tokenFor } from '../utils/youtube-auth.js';
import { startUpload, sendFile } from '../utils/resumable-upload.js';
import { withLock } from '../utils/lock.js';
import { approvedSpanish } from '../utils/spanish.js';
import { sendSpanish } from '../utils/spanish-youtube.js';
import { EXTRAS, missingStep, notReady, wrongPrivacy, goodNews } from '../utils/youtube-says.js';
import { Logger, UserError } from '../utils/logger.js';

const log = new Logger('upload');
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status,paidProductPlacementDetails';

async function fingerprint(folder) {
  const hash = crypto.createHash('sha256');
  for (const name of ['video.mp4', 'youtube.json', 'thumbnail.jpg', 'captions.srt']) { hash.update(name); await pipeline(fs.createReadStream(path.join(folder, name)), hash, { end: false }); }
  return hash.digest('hex');
}

// The small files that go up after the video, and what names the exact one a person looked at.
export function extraFile(video, step) {
  let bytes; try { bytes = fs.readFileSync(path.join(video.folder, EXTRAS[step].file)); } catch { return null; }
  return { bytes, seen: crypto.createHash('sha256').update(bytes).digest('hex') };
}
const send = {
  thumbnail: (youtube, videoId, body) => youtube.thumbnails.set({ videoId, media: { mimeType: 'image/jpeg', body } }),
  captions: (youtube, videoId, body) => youtube.captions.insert({ part: ['snippet'], requestBody: { snippet: { videoId, language: 'en', name: 'English', isDraft: false } }, media: { mimeType: 'application/octet-stream', body } }),
};

export class PublishingSchedulingAgent {
  constructor({ db, auth, fetchImpl = fetch, uploadUrl = UPLOAD, youtube, pause, ask = youtube ? null : whoAmI } = {}) { Object.assign(this, { db, auth, fetchImpl, uploadUrl, youtube, pause, ask }); }

  async approve(id, { privacy = 'private', publishAt = null, madeForKids, paidPromotion, realisticAi, factsReviewed = false, channel }) {
    const video = this.db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found');
    if (!['draft', 'approved'].includes(video.status)) throw new UserError(`"${video.title}" is ${video.status}, so it can't be approved now.`, 'wrong_state');
    if (!['private', 'unlisted', 'public'].includes(privacy)) throw new UserError('Privacy must be private, unlisted or public.');
    // These three are the channel owner's own statements to YouTube.
    for (const [value, question] of [[madeForKids, 'Is this video made for kids?'], [paidPromotion, 'Does it contain a paid promotion?'], [realisticAi, 'Does it show realistic AI-made scenes, people or events?']]) {
      if (typeof value !== 'boolean') throw new UserError(`Answer this first, yes or no: ${question}`, 'needs_answer');
    }
    if (video.facts?.needsReview && !factsReviewed) throw new UserError('The fact check left open points. Read them, fix the script or confirm that you checked them yourself.', 'needs_answer');
    let when = null;
    if (publishAt) {
      when = new Date(publishAt);
      if (Number.isNaN(when.getTime())) throw new UserError(`"${publishAt}" isn't a date I can read. Use 2027-01-15T14:00`);
      if (when.getTime() < Date.now() + 15 * 60000) throw new UserError('The publish time must be at least 15 minutes from now.');
      if (privacy !== 'public') throw new UserError('A publish time makes the video public, so choose public with it.');
    }
    // The approval is for one channel. Versions before 2.7 know only the first one, so for another
    // channel the mark is written in a way that they don't accept, and they ask for a new approval.
    const to = pickChannel(channel); const files = await fingerprint(video.folder);
    const approval = { channel: to && { id: to.id, name: to.name }, at: new Date().toISOString(), privacy, publishAt: when?.toISOString() ?? null, madeForKids, paidPromotion, realisticAi, factsReviewed, fingerprint: to && to.file !== FIRST ? `${files}:${to.id}` : files };
    return this.db.update(id, { status: 'approved', approval, error: null });
  }

  // What gets sent to YouTube. The privacy is always written out, because YouTube
  // makes a video public when it is missing.
  request(video) {
    const seo = JSON.parse(fs.readFileSync(path.join(video.folder, 'youtube.json'), 'utf8')); const a = video.approval;
    return {
      snippet: { title: seo.title, description: seo.description, tags: seo.tags, categoryId: seo.categoryId, defaultLanguage: seo.language, defaultAudioLanguage: seo.language },
      status: { privacyStatus: a.publishAt ? 'private' : a.privacy, ...(a.publishAt ? { publishAt: a.publishAt } : {}), selfDeclaredMadeForKids: a.madeForKids, containsSyntheticMedia: a.realisticAi },
      paidProductPlacementDetails: { hasPaidProductPlacement: a.paidPromotion },
    };
  }

  async upload(id, options = {}) {
    const video = this.db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found');
    return withLock(path.join(video.folder, 'uploading.lock'), 'This upload is already running.', () => this.#upload(id, options));
  }

  // The sign-in of the channel this video was approved for, and of no other.
  async #signIn(video) {
    if (this.auth) return { auth: this.auth, token: tokenFor(this.auth) }; if (video.approval?.channel?.id && channels().some((c) => !c.id)) await learnChannels();
    if (!channels().length) getAuth(); const channel = channelFor(video); const auth = getAuth(channel); return { auth, channel, token: tokenFor(auth, channel) };
  }
  // A sign-in belongs to one channel, and Google decides which. So right before a video goes, YouTube is
  // asked once more which one it is. If that isn't the one you approved it for, nothing is sent.
  async #sure(channel, auth, token) {
    if (!channel?.id || !this.ask) return; await token(); const me = await this.ask(auth); if (me?.id === channel.id) return;
    throw new UserError(`You approved this for ${nameOf(channel)}, but its sign-in now belongs to ${me?.name ?? 'no channel'}. Nothing was sent. Sign in to ${nameOf(channel)} again in Setup.`, 'not_signed_in');
  }
  async #youtube(video) { return this.youtube ?? youtubeApi({ version: 'v3', auth: (await this.#signIn(video)).auth }); }

  async #upload(id, { onProgress = () => {} }) {
    const video = this.db.video(id);
    if (video.status === 'uploaded') throw new UserError(`"${video.title}" is already on YouTube: https://youtu.be/${video.youtube_id}`, 'wrong_state');
    if (!['approved', 'uploading'].includes(video.status)) throw new UserError(`"${video.title}" needs your approval before it can upload.`, 'wrong_state');
    const { auth, token, channel } = await this.#signIn(video); const files = await fingerprint(video.folder); const a = video.approval;
    if (a.fingerprint !== files && !(a.channel?.id && a.fingerprint === `${files}:${a.channel.id}`)) {
      this.db.update(id, { status: 'draft', approval: null, upload_url: null });
      throw new UserError('The files changed after you approved them. Look at the video again and approve it again.', 'wrong_state');
    }
    if (video.status === 'approved' && !this.db.move(id, 'approved', 'uploading')) throw new UserError('This upload is already running.', 'wrong_state');
    const file = path.join(video.folder, 'video.mp4'); let result;
    try {
      let session = video.upload_url;
      if (!session) {
        try { await this.#sure(channel, auth, token); session = await startUpload({ url: this.uploadUrl, body: this.request(video), size: fs.statSync(file).size, token, fetchImpl: this.fetchImpl }); }
        catch (error) { this.db.update(id, { status: 'approved', error: error.message }); throw error; } // nothing was sent yet
        this.db.update(id, { upload_url: session });
      }
      result = await sendFile({ session, file, token, fetchImpl: this.fetchImpl, onProgress, ...(this.pause ? { pause: this.pause } : {}) });
    } catch (error) {
      if (this.db.video(id).status === 'uploading') {
        // 404 or 410: the week-long upload address is gone. It may have finished first, so a person has to look.
        const gone = error.status === 404 || error.status === 410;
        this.db.update(id, { error: gone ? 'Google no longer has this upload. Check YouTube Studio for the video before you upload it again.' : `The upload stopped: ${error.message}. Start it again and it carries on from there.` });
      }
      throw error;
    }
    if (!result.id) throw new Error('YouTube took the file but sent back no video id. Check YouTube Studio before you try again.');
    this.db.update(id, { status: 'uploaded', youtube_id: result.id, upload_url: null, error: null, missing: null });

    const youtube = this.youtube ?? youtubeApi({ version: 'v3', auth }); const missing = [];
    // Each extra stands alone. The video is already up, so a failure is reported and not hidden.
    const early = video.details?.format === 'short' && !(await this.processed(youtube, result.id)); if (early) missing.push(notReady());
    for (const step of Object.keys(EXTRAS)) if (!(early && step === 'thumbnail')) try { await send[step](youtube, result.id, fs.createReadStream(path.join(video.folder, EXTRAS[step].file))); } catch (error) { missing.push(missingStep(step, error)); log.warn(`The ${EXTRAS[step].name} didn't go up: ${missing.at(-1).text}`, error); }
    const wanted = this.request(video).status.privacyStatus; const got = result.status?.privacyStatus;
    if (got && got !== wanted) missing.push(wrongPrivacy(got, wanted));
    if (missing.length) this.db.update(id, { missing });
    // The Spanish, if there is any and a person approved it. It keeps its own note of what went up.
    if (approvedSpanish(video)) try { await sendSpanish({ video: this.db.video(id), youtube }); } catch (error) { log.warn(`The Spanish didn't go up: ${error.message}`, error); }
    log.ok(`Uploaded as ${got ?? wanted}: https://youtu.be/${result.id}`);
    return { youtubeId: result.id, privacy: got ?? wanted, missing, news: goodNews(missing) };
  }

  // YouTube may drop a Short's thumbnail that comes before the Short is processed. Waits up to
  // five minutes. If YouTube doesn't say, the thumbnail is simply sent.
  async processed(youtube, videoId) {
    for (let n = 0; n < 30; n += 1) {
      let now; try { now = (await youtube.videos.list({ part: ['processingDetails'], id: [videoId] })).data.items?.[0]?.processingDetails?.processingStatus; } catch { return true; }
      if (now !== 'processing') return true; await (this.pause ?? ((ms) => new Promise((r) => { setTimeout(r, ms); })))(10000);
    }
    return false;
  }

  // Sends the thumbnail or the captions to a video that is already up. It never sends the video.
  // The approval was for the files of that day. For a newer picture, the owner's press on the
  // button beside it is the OK, so "seen" names the exact file that was shown there.
  async resend(id, step = 'thumbnail', { seen } = {}) {
    const video = this.db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found');
    return withLock(path.join(video.folder, 'uploading.lock'), 'Something is already on its way to YouTube for this video.', () => this.#resend(id, step, seen));
  }

  // The rules for it, also asked by the page before it starts a job.
  canResend(video, step, seen) {
    if (!Object.hasOwn(EXTRAS, step)) throw new UserError('Pick thumbnail or captions.'); const { name } = EXTRAS[step];
    if (video.status !== 'uploaded' || !video.youtube_id) throw new UserError(`"${video.title}" isn't on YouTube yet, so there is nothing to add the ${name} to.`, 'wrong_state');
    if (!video.approval) throw new UserError(`"${video.title}" was never approved here, so nothing is sent for it.`, 'wrong_state');
    // A thumbnail takes the place of the old one. Captions would be there twice.
    if (step === 'captions' && !video.missing?.some((m) => m.step === step)) throw new UserError('The captions are already on YouTube.', 'wrong_state');
    const file = extraFile(video, step); if (!file?.bytes.length) throw new UserError(`The ${name} file isn't in the video's folder anymore: ${path.join(video.folder, EXTRAS[step].file)}`, 'not_found');
    if (seen !== undefined && seen !== file.seen) throw new UserError(`The ${name} changed after this page showed ${step === 'captions' ? 'them' : 'it'}. Reload the page, look again, and press the button again.`, 'wrong_state');
    return file;
  }

  async #resend(id, step, seen) {
    const video = this.db.video(id); const { bytes } = this.canResend(video, step, seen); const youtube = await this.#youtube(video); let failed = null;
    try { await send[step](youtube, video.youtube_id, Readable.from([bytes])); } catch (error) {
      // Captions that got there while the answer got lost: YouTube says it has them.
      if (step !== 'captions' || (error.response?.data?.error?.errors?.[0]?.reason ?? error.errors?.[0]?.reason) !== 'captionExists') { failed = missingStep(step, error, undefined, true); log.warn(`The ${EXTRAS[step].name} didn't go up: ${failed.text}`, error); }
    }
    const missing = [...(video.missing ?? []).filter((m) => m.step !== step), ...(failed ? [failed] : [])]; this.db.update(id, { error: null, missing: missing.length ? missing : null });
    if (!failed) log.ok(`The ${EXTRAS[step].name} went to https://youtu.be/${video.youtube_id}`); return { youtubeId: video.youtube_id, sent: !failed, missing, news: goodNews(missing) };
  }

  // The approved Spanish, to a video that is already up. The press names the exact text that was shown.
  async sendSpanish(id, { seen } = {}) {
    const video = this.db.video(id); if (!video) throw new UserError(`There is no video "${id}"`, 'not_found');
    return withLock(path.join(video.folder, 'uploading.lock'), 'Something is already on its way to YouTube for this video.', async () => sendSpanish({ video, seen, youtube: await this.#youtube(video) }));
  }

  // For the case above, once the person has looked in YouTube Studio.
  // You changed your mind before anything was sent.
  takeBack(id) {
    if (!this.db.move(id, 'approved', 'draft')) throw new UserError('Only an approved video that isn\'t uploaded yet can go back.', 'wrong_state');
    return this.db.update(id, { approval: null, error: null });
  }
  resetUpload(id) {
    const video = this.db.video(id); if (video?.status !== 'uploading') throw new UserError('Only a stopped upload can be reset.', 'wrong_state');
    return this.db.update(id, { status: 'draft', approval: null, upload_url: null, error: null });
  }
}
