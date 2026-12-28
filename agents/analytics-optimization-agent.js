// Real numbers from YouTube, or a plain "not available" with the reason. There is
// no code path here that makes a number up.
import { youtube as youtubeApi } from '@googleapis/youtube';
import { youtubeAnalytics as analyticsApi } from '@googleapis/youtubeanalytics';
import { getAuth } from '../utils/youtube-auth.js';
import { plain } from '../utils/youtube-says.js';

const count = (v) => (v === undefined || v === null ? null : Number(v));
const METRICS = ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained'];

export class AnalyticsOptimizationAgent {
  constructor({ db, youtube, analytics } = {}) { Object.assign(this, { db, youtube, analytics }); }

  async collect() {
    const uploaded = this.db.videos().filter((v) => v.status === 'uploaded'); if (!uploaded.length) return { available: true, videos: [] };
    let { youtube, analytics } = this;
    try {
      if (!youtube) { const auth = getAuth(); youtube = youtubeApi({ version: 'v3', auth }); analytics = analyticsApi({ version: 'v2', auth }); }
      const found = new Map();
      for (let i = 0; i < uploaded.length; i += 50) {
        const { data } = await youtube.videos.list({ part: ['statistics', 'status'], id: uploaded.slice(i, i + 50).map((v) => v.youtube_id) });
        for (const item of data.items ?? []) found.set(item.id, item);
      }
      const videos = [];
      for (const video of uploaded) {
        const item = found.get(video.youtube_id); if (!item) { videos.push({ id: video.id, title: video.title, available: false, reason: 'YouTube no longer lists this video' }); continue; }
        const entry = { id: video.id, title: video.title, youtubeId: item.id, available: true, privacy: item.status?.privacyStatus ?? null, views: count(item.statistics?.viewCount), likes: count(item.statistics?.likeCount), comments: count(item.statistics?.commentCount), watch: null, watchReason: null };
        try {
          const { data } = await analytics.reports.query({ ids: 'channel==MINE', startDate: video.created_at.slice(0, 10), endDate: new Date().toISOString().slice(0, 10), metrics: METRICS.join(','), filters: `video==${item.id}` });
          const row = data.rows?.[0];
          if (row) entry.watch = Object.fromEntries(METRICS.map((m, i) => [m, row[i]])); else entry.watchReason = 'YouTube has no watch data for it yet. It can take a few days.';
        } catch (error) { entry.watchReason = plain(error.message); }
        this.db.saveStats(item.id, { views: entry.views, likes: entry.likes, comments: entry.comments, watch: entry.watch });
        videos.push(entry);
      }
      return { available: true, videos };
    } catch (error) { return { available: false, reason: plain(error.message), videos: [] }; }
  }
}
