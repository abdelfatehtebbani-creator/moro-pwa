// Users' signatures (pictures the admin saves in «LPO settings»), printed on the LPOs and cash purchase sheets
// they write or approve. Asked from the server only when a sheet is printed or sent, then kept for the session.
import { call } from './api.js';
import { h } from './ui.js';

let cache = null;
let asking = null;

/** Loads the signatures once (force: ask again, after the admin changed one). Never throws: no signature then. */
export function loadSigs(force) {
  if (cache && !force) return Promise.resolve(cache);
  if (!asking || force) {
    asking = call('lpo.signatures', {}).then((r) => { cache = (r && r.sigs) || {}; return cache; })
      .catch(() => cache || {}).finally(() => { asking = null; });
  }
  return asking;
}

/** The signature of a user as an image source, '' when none is saved (or not loaded). */
export const sigOf = (userId) => (cache && userId && cache[userId]) || '';

/** The two signature lines of an LPO / cash sheet, with the saved signatures of the writer and the approver. */
export function signBlock(signed, writer, approver) {
  const pic = (id) => (signed && sigOf(id) ? h('img.lp-sig', { src: sigOf(id), alt: '' }) : null);
  return h('div.lp-sign', h('div', pic(writer), h('span'), 'Purchasing Manager'), h('div', pic(approver), h('span'), 'Finance Manager'));
}

/** Resolves once every picture inside el has loaded (or failed). */
export function imagesReady(el) {
  return Promise.all([...el.querySelectorAll('img')].map((img) => (img.complete ? null
    : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
}
