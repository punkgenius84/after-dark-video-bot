// Draws three thumbnails for a finished video and uses one. The page can change which one,
// or the words, until the video is approved. The drawing is in utils/thumbnail-choices.js.
import { makeThumbnails } from '../utils/thumbnail-choices.js';

export class ThumbnailDesignerAgent {
  constructor({ theme }) { this.theme = theme; }
  async design(script, folder, { format = 'wide', facts = null } = {}) { await makeThumbnails(script, folder, { theme: this.theme, format, facts }); }
}
