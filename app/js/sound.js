// A short chime played by the open app when a notification arrives (the phone's own sound plays when the app is closed).
// Browsers allow sound only after the user has touched the page once: the audio is unlocked then.
let ctx = null;
function audio() {
  if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); };
window.addEventListener('pointerdown', unlock, true);
window.addEventListener('keydown', unlock, true);

/** Two soft rising notes (about half a second); the phone vibrates too where it can. */
export function chime() {
  try {
    const a = audio();
    if (a) {
      const now = a.currentTime;
      [[880, 0], [1320, 0.16]].forEach(([f, at]) => {
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + at);
        g.gain.exponentialRampToValueAtTime(0.35, now + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.3);
        o.connect(g).connect(a.destination);
        o.start(now + at); o.stop(now + at + 0.32);
      });
    }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch { /* no sound on this device */ }
}
