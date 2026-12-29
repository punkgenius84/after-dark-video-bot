// Which microphone and which camera a recording uses. The browser picks by itself, and that is
// often the wrong microphone: a webcam's, or one that is muted. A phone that is linked as a camera
// may send its picture and no sound at all. So here both have a name, each with its own list, and
// the page remembers them. The names only come once the browser let the page listen. Used by both
// recorders. It uses the helpers of app.js, which loads first.
(() => {
  const FLAT = 0.004; const PATIENCE = 3500; const KIND = { mic: ['audioinput', 'Microphone'], camera: ['videoinput', 'Camera'] }; const lists = { mic: [], camera: [] }; const boxes = new Map();
  const saved = (what) => { try { return localStorage.getItem(what) || null; } catch { return null; } }; const keep = (what, id) => { try { if (id) localStorage.setItem(what, id); else localStorage.removeItem(what); } catch { /* the browser picks then */ } };
  async function look() { let all = []; try { all = await navigator.mediaDevices.enumerateDevices(); } catch { /* no list */ } for (const [what, [kind]] of Object.entries(KIND)) lists[what] = all.filter((d) => d.kind === kind && d.deviceId && d.label && !['default', 'communications'].includes(d.deviceId)); for (const [b, camera] of boxes) if (b.isConnected) b.replaceChildren(...inside(camera)); else boxes.delete(b); }
  // Opens them the way you picked. When one isn't there any more, the browser picks again.
  async function open(audio, video = false) {
    const want = (picked_) => ({ audio: { ...audio, ...(picked_ && saved('mic') ? { deviceId: { exact: saved('mic') } } : {}) }, video: video && { ...video, ...(picked_ && saved('camera') ? { deviceId: { exact: saved('camera') } } : {}) } }); let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(want(true)); } catch (error) { if (!(saved('mic') || saved('camera')) || !['OverconstrainedError', 'NotFoundError'].includes(error.name)) throw error; keep('mic', null); keep('camera', null); stream = await navigator.mediaDevices.getUserMedia(want(false)); }
    for (const [what, track] of [['mic', stream.getAudioTracks()[0]], ['camera', stream.getVideoTracks()[0]]]) { const id = track?.getSettings?.().deviceId; if (id && id !== 'default') keep(what, id); } look(); return stream;
  }
  const nameOf = (stream) => stream.getAudioTracks()[0]?.label || 'this microphone'; const cameraOf = (stream) => stream.getVideoTracks()[0]?.label || '';
  function choice(what) {
    const [, name] = KIND[what]; const list = lists[what]; const s = el('select', { onchange: () => keep(what, s.value) }, ...list.map((d) => el('option', { value: d.deviceId, textContent: d.label, selected: d.deviceId === saved(what) }))); s.setAttribute('aria-label', name); if (!list.some((d) => d.deviceId === saved(what))) s.prepend(el('option', { value: '', textContent: 'The browser picks', selected: true })); return el('label', { className: 'mic-one' }, el('span', { className: 'label', textContent: name }), s);
  }
  function inside(camera) {
    const have = [lists.mic.length && choice('mic'), camera && lists.camera.length && choice('camera')].filter(Boolean); const more = !lists.mic.length || (camera && !lists.camera.length);
    return [...have, more && el('button', { type: 'button', className: 'quiet', textContent: camera ? 'Pick the microphone and the camera' : 'Pick the microphone', onclick: async (e) => { e.target.disabled = true; for (const video of camera ? [true, false] : [false]) try { const s = await open({}, video && {}); for (const t of s.getTracks()) t.stop(); break; } catch { /* without a camera it asks for the microphone alone */ } await look(); e.target.disabled = false; } })].filter(Boolean);
  }
  function picker(camera = false) { const box = el('div', { className: 'mic-pick' }, ...inside(camera)); boxes.set(box, camera); if (!lists.mic.length) look(); return box; }
  const phone = (stream) => (stream.getVideoTracks().length ? ' If your phone is the camera, it may send only the picture and no sound, so pick a microphone on this PC, like your headset.' : '');
  // Watches the level of a recording that runs. Says so when nothing comes in, and stops saying it when something does.
  function watch(stream, say) { const [track] = stream.getAudioTracks(); let quiet = Date.now(); let told = false; return (top) => { const dead = !track || track.muted || track.readyState === 'ended'; if (top > FLAT && !dead) { quiet = Date.now(); if (told) { told = false; say(''); } return; } if (!told && Date.now() - quiet > PATIENCE) { told = true; say(`I don't hear anything from "${nameOf(stream)}". Press Stop and pick another microphone, or check that this one isn't muted.${phone(stream)}`); } }; }
  navigator.mediaDevices?.addEventListener?.('devicechange', look);
  if (navigator.mediaDevices) $('voice-mic').append(picker());
  window.mics = { open, picker, watch, nameOf, cameraOf, phone };
})();
