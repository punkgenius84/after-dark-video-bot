// The four choices about sound and captions, checked in one place for the page, the commands
// and the settings file.
import { CAPTIONS, checkCaptions } from './captions.js';
import { checkMusic, MUSIC, VOLUMES } from './soundtrack.js';
import { SONGS } from './music.js';
import { mySongs, ownSong } from './my-music.js';
import { UserError } from './logger.js';

const volume = (v) => { if (!Object.hasOwn(VOLUMES, v)) throw new UserError(`The music volume must be one of: ${Object.keys(VOLUMES).join(', ')}`); return v; };
const CHECK = { music: (v) => { checkMusic(v); if (v.startsWith('own:')) ownSong(v.slice(4)); return v; }, volume, effects: (v) => { if (typeof v !== 'boolean') throw new UserError('Sound effects are either on or off.'); return v; }, captions: checkCaptions };
const KEYS = { music: 'music', volume: 'musicVolume', effects: 'soundEffects', captions: 'captions' };

// Only the ones that were given, checked. Nothing else gets through.
export function checkSound(raw) { const out = {}; for (const k of Object.keys(CHECK)) if (raw?.[k] !== undefined && raw[k] !== null) out[k] = CHECK[k](raw[k]); return out; }
// What a video uses: the choice for this one, or else the setting.
export function soundFor(settings, chosen = {}) {
  const base = Object.fromEntries(Object.entries(KEYS).map(([k, s]) => [k, settings[s]])); if (settings.burnCaptions === false) base.captions = 'off'; return checkSound({ ...base, ...checkSound(chosen) });
}
export const soundSettings = (chosen) => Object.fromEntries(Object.entries(checkSound(chosen)).map(([k, v]) => [KEYS[k], v]));

export function soundArgs(raw) { const c = checkSound(raw); return Object.entries(c).map(([k, v]) => `--${k}=${k === 'effects' ? (v ? 'on' : 'off') : v}`); }
export function soundFlags({ music, volume: loud, effects, captions }) { if (effects !== undefined && !['on', 'off'].includes(effects)) throw new UserError('--effects must be on or off'); return checkSound({ music, volume: loud, effects: effects === undefined ? undefined : effects === 'on', captions }); }

// For the page: every choice with its name, and what is picked now.
export function soundChoices(settings) {
  let now; try { now = soundFor(settings); } catch { now = { music: 'auto', volume: 'normal', effects: true, captions: 'pop' }; } // a song that was deleted
  return { now, songs: [{ id: 'auto', name: 'New song for this video, the bot picks the mood', about: 'It goes by what your script is about' }, ...Object.entries(SONGS).map(([id, s]) => ({ id, name: s.name, about: s.about })), { id: 'off', name: 'No music', about: 'Only the voice' }], own: mySongs().map((s) => ({ id: s.id, name: s.name, credit: s.credit, seconds: s.seconds })), captions: Object.entries(CAPTIONS).map(([id, c]) => ({ id, ...c })), volumes: Object.keys(VOLUMES) };
}
export { MUSIC };
