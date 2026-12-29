/* The small display in the header of the player skins. What it shows is real: how far the video is, with the
   shape of its own voice when there is one, or the sound of whatever is playing on this page. */
(() => {
  const tally = document.getElementById('tally'); const job = document.getElementById('job'); if (!tally || !job) return;
  const N = 26; const meter = document.createElement('span'); meter.className = 'levels'; meter.ariaHidden = 'true'; const bars = Array.from({ length: N }, () => meter.appendChild(document.createElement('b'))); tally.append(meter);
  const put = (i, high, dim) => { bars[i].style.height = `${Math.round(Math.max(0.1, Math.min(1, high)) * 100)}%`; bars[i].classList.toggle('dim', dim); };
  let playing = null; let ears = null; let quiet = () => {};
  const wave = () => { try { return live.wave.length ? live.wave : null; } catch { return null; } }; // app.js keeps the voice of the video in the making
  function work() {
    if (playing) return; const busy = tally.classList.contains('busy'); const m = /(\d+)%/.exec(job.textContent); const done = busy ? (m ? Number(m[1]) / 100 : 0) : 0; const w = busy ? wave() : null; const top = w ? Math.max(...w, 0.01) : 1;
    bars.forEach((b, i) => { const part = i / N; put(i, busy ? (w ? w[Math.floor(part * w.length)] / top : 0.62) : 0.1, busy && part >= done); });
  }
  function hear() {
    if (!playing) return; const data = new Uint8Array(ears.frequencyBinCount); ears.getByteFrequencyData(data);
    for (let i = 0; i < N; i += 1) put(i, data[Math.floor(2 ** (1 + (i / N) * 6.6))] / 235, false); requestAnimationFrame(hear);
  }
  // A copy of the sound is measured, so the sound itself never changes.
  document.addEventListener('playing', (e) => {
    const el = e.target; if (el === playing || !el.captureStream || el.muted || getComputedStyle(meter).display === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches) return; quiet();
    try {
      const stream = el.captureStream(); if (!stream.getAudioTracks().length) return; const c = new AudioContext(); ears = c.createAnalyser(); ears.fftSize = 512; ears.smoothingTimeConstant = 0.72; c.createMediaStreamSource(stream).connect(ears);
      const ends = ['pause', 'emptied', 'ended']; quiet = () => { quiet = () => {}; for (const n of ends) el.removeEventListener(n, stop); playing = null; c.close(); work(); }; const stop = () => quiet(); for (const n of ends) el.addEventListener(n, stop); playing = el; hear();
    } catch { /* no display for this one */ }
  }, true);
  new MutationObserver(work).observe(tally, { attributes: true, attributeFilter: ['class'], subtree: false }); new MutationObserver(work).observe(job, { childList: true, characterData: true, subtree: true }); work();
})();
