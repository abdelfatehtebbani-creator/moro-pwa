// Is someone using this device? The screens ask the server again and again only while they are (or for a while
// after the last touch): a device left open with nobody at it lets the database sleep (it is paid by the hour it
// runs). A touch after a pause brings everything up to date at once.
const AWAKE_MS = 15 * 60000;
let last = Date.now();
const wakers = [];
['pointerdown', 'keydown', 'wheel', 'touchstart', 'input'].forEach((ev) => document.addEventListener(ev, () => {
  const was = Date.now() - last >= AWAKE_MS;
  last = Date.now();
  if (was) wakers.forEach((fn) => { try { fn(); } catch { /* the next one */ } });
}, { capture: true, passive: true }));

/** Visible and touched in the last 15 minutes (or ms: a screen watched without touching, such as a map). */
export function awake(ms = AWAKE_MS) { return document.visibilityState === 'visible' && Date.now() - last < ms; }
/** Called when the device is touched again after a pause. */
export function onWake(fn) { wakers.push(fn); }
