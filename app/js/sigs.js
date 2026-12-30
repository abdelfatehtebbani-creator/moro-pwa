// Users' signatures (pictures the admin saves in «LPO settings»), printed on the LPOs and cash purchase sheets
// they write or approve. Asked from the server only when a sheet is printed or sent, then kept for the session.
import { call } from './api.js';
import { h, dialog } from './ui.js';
import { t, errText } from './i18n.js';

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

/**
 * The approver's signature for an LPO approved in Head Office (l.sign_ref): asked from Head Office for this printing only
 * and never kept on the device. '' for every other LPO. When it does not come the user tries again, or prints without it;
 * null: they gave up.
 */
export async function headOfficeSig(l) {
  if (l.status !== 'approved' || !l.sign_ref) return '';
  for (;;) {
    let why = t('err.sign_unavailable');
    try { const r = await call('lpo.sheetSigs', { lpo_id: l.lpo_id }); if (r && r.image) return r.image; } catch (e) { why = errText(e); }
    const pick = await dialog((close) => [h('h3', t('ho_sig_title')), h('p', why),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close('') }, t('cancel')),
        h('button.btn.secondary', { type: 'button', onclick: () => close('without') }, t('ho_sig_without')),
        h('button.btn', { type: 'button', onclick: () => close('again') }, t('ho_sig_again')))]);
    if (!pick) return null;
    if (pick === 'without') return '';
  }
}

/** The two signature lines of an LPO / cash sheet: the writer's saved signature once approved, and the approver's
    only when they approved with «إعتماد» (approverSigned), not with «موافق». fromHo: approved in Head Office, so only the
    picture it gave ('' = none) and never the one saved in MORO. */
export function signBlock(signed, writer, approver, approverSigned, writerLabel, fromHo) {
  const pic = (src) => (src ? h('img.lp-sig', { src, alt: '' }) : null);
  const ho = fromHo !== undefined;
  return h('div.lp-sign', h('div', pic(signed && sigOf(writer)), h('span'), writerLabel || 'Purchasing Manager'),
    h('div', pic(ho ? fromHo : signed && approverSigned && sigOf(approver)), h('span'), 'Finance Manager'));
}

/** Resolves once every picture inside el has loaded (or failed). */
export function imagesReady(el) {
  return Promise.all([...el.querySelectorAll('img')].map((img) => (img.complete ? null
    : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
}
