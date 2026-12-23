// Small DOM helpers shared by the views.
import { t } from './i18n.js';

/** h('div.card', {onclick}, child, 'text', ...) – element builder. */
export function h(tag, attrs, ...kids) {
  // 'input.input.pin#pin' → <input class="input pin" id="pin">
  const parts = tag.match(/[.#]?[^.#]+/g) || ['div'];
  const el = document.createElement(parts[0][0] === '.' || parts[0][0] === '#' ? 'div' : parts.shift());
  const classes = parts.filter((p) => p[0] === '.').map((p) => p.slice(1));
  const idPart = parts.find((p) => p[0] === '#');
  if (classes.length) el.className = classes.join(' ');
  if (idPart) el.id = idPart.slice(1);
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className += ' ' + v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {   // lists inside lists too (a group of rows per department)
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

let toastTimer;
export function toast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast ' + type;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/** Flashes a field red (or green) instead of a message box. */
export function flash(el, ok = false) {
  const cls = ok ? 'flash-ok' : 'flash-err';
  el.classList.remove(cls);
  void el.offsetWidth;                       // restart the animation
  el.classList.add(cls);
}

/** Filled fields get a light tint; empty ones stay white. */
export function trackFilled(input) {
  const upd = () => input.classList.toggle('filled', String(input.value).trim() !== '');
  input.addEventListener('input', upd);
  input.addEventListener('change', upd);
  upd();
  return input;
}

export function fmtNum(n) {
  if (n === '' || n === null || n === undefined) return '';
  const v = Number(n);
  return Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-10-12' → '12-Oct-26' (same style as MORO v13). */
/** Quantity of a movement as typed, with the stock quantity when a packaging unit was used. */
export function fmtMoveQty(m) {
  const q = fmtNum(Math.abs(Number(m.qty))) + ' ' + (m.unit || '');
  return m.entry_unit && m.entry_unit !== m.unit ? fmtNum(m.entry_qty) + ' ' + m.entry_unit + ' (' + q + ')' : q;
}

export function fmtDate(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return s || '';
  return s.slice(8, 10) + '-' + MONTHS[Number(s.slice(5, 7)) - 1] + '-' + s.slice(2, 4);
}

export function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / 86400000);
}

/** Simple modal with custom content; resolves with the value passed to close(). */
export function dialog(build) {
  return new Promise((resolve) => {
    const back = h('div.dialog-back');
    const close = (v) => { back.remove(); resolve(v); };
    back.addEventListener('click', (e) => { if (e.target === back) close(undefined); });
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(undefined); });
    back.append(h('div.dialog', { role: 'dialog', 'aria-modal': 'true' }, build(close)));
    document.body.append(back);
    const first = back.querySelector('input, button');
    if (first) first.focus();
  });
}

const ICONS = {
  eye: 'M12 5C6.5 5 2.7 9.1 1 12c1.7 2.9 5.5 7 11 7s9.3-4.1 11-7c-1.7-2.9-5.5-7-11-7zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  eye_off: 'M2.8 1.4 1.4 2.8l3.3 3.3C2.9 7.6 1.7 9.6 1 12c1.7 2.9 5.5 7 11 7 1.9 0 3.6-.5 5.1-1.3l4.1 4.1 1.4-1.4zM12 16.5A4.5 4.5 0 0 1 7.5 12c0-.8.2-1.6.6-2.3l1.9 1.9a2 2 0 0 0 2.4 2.4l1.9 1.9c-.7.4-1.5.6-2.3.6zM12 5c-1.3 0-2.6.2-3.7.6l2.1 2.1c.5-.1 1-.2 1.6-.2a4.5 4.5 0 0 1 4.5 4.5c0 .6-.1 1.1-.2 1.6l3.3 3.3c1.5-1.2 2.6-2.6 3.4-3.9C21.3 9.1 17.5 5 12 5z',
  exec: 'M3 13h2v7H3zm4-4h2v11H7zm4-4h2v15h-2zm4 7h2v8h-2zm4-3h2v11h-2zM3 3h18v2H3z',
  branches: 'M4 4h16l1 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zm1 8h2v6h4v-4h2v4h4v-6h2v8H5z',
  accounts: 'M4 10h3v7H4zm6.5 0h3v7h-3zM2 19h20v3H2zm15-9h3v7h-3zm-5-9L2 6v2h20V6z',
  returns: 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  receive: 'M19 12v7H5v-7H3v9h18v-9h-2zm-6 .67l2.59-2.58L17 11.5l-5 5-5-5 1.41-1.41L11 12.67V3h2v9.67z',
  issue: 'M19 12v7H5v-7H3v9h18v-9h-2zM11 6.83L8.41 9.41 7 8l5-5 5 5-1.41 1.41L13 6.83V16h-2V6.83z',
  production: 'M12 3L2 8v13h20V8L12 3zm6 16h-3v-6H9v6H6V9.2l6-3 6 3V19z',
  invoices: 'M19.5 3.5 18 2l-1.5 1.5L15 2l-1.5 1.5L12 2l-1.5 1.5L9 2 7.5 3.5 6 2 4.5 3.5 3 2v20l1.5-1.5L6 22l1.5-1.5L9 22l1.5-1.5L12 22l1.5-1.5L15 22l1.5-1.5L18 22l1.5-1.5L21 22V2l-1.5 1.5zM19 19.09H5V4.91h14v14.18zM6 15h12v2H6zm0-4h12v2H6zm0-4h12v2H6z',
  orderapprove: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  loadlist: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  trips: 'M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9 1.96 2.5H17V9.5h2.5zm-1.5 9c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  orders: 'M7 18c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45C4.52 15.37 5.48 17 7 17h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0020 4H5.21l-.94-2H1zm16 16c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  requests: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V5a2 2 0 00-2-2zm-7 0a1 1 0 110 2 1 1 0 010-2zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z',
  reports: 'M5 9.2h3V19H5V9.2zM10.6 5h2.8v14h-2.8V5zm5.6 8H19v6h-2.8v-6z',
  shoporders: 'M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z',
  counts: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-2 14l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  masters: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z',
  users: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  lpo: 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  coffee: 'M2 21h18v-2H2v2zM20 8h-2V5h2v3zm0-5H4v10a4 4 0 004 4h6a4 4 0 004-4v-3h2a2 2 0 002-2V5a2 2 0 00-2-2z',
  fleet: 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z',
  custorders: 'M17 1H7a2 2 0 00-2 2v18a2 2 0 002 2h10a2 2 0 002-2V3a2 2 0 00-2-2zm0 18H7V5h10v14zm-5-3 4-4h-3V8h-2v4H8z',
  maint: 'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
  hr: 'M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-2.67 0-8 1.34-8 4v2h9.5a6 6 0 01-.5-2.4c0-1.3.4-2.5 1.1-3.5-.75-.07-1.45-.1-2.1-.1zm6.5 0a4.5 4.5 0 100 9 4.5 4.5 0 000-9zm-.6 6.6-2-2 .9-.9 1.1 1.1 2.4-2.4.9.9z',
  more: 'M6 10a2 2 0 100 4 2 2 0 000-4zm12 0a2 2 0 100 4 2 2 0 000-4zm-6 0a2 2 0 100 4 2 2 0 000-4z',
  itemguide: 'M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z',
  guide: 'M18 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V4a2 2 0 00-2-2zM8 6h8v2H8V6zm0 4h8v2H8v-2zm0 4h5v2H8v-2z',
  batches: 'M9 2h6v2h-1v4.3l5.6 9.7A2 2 0 0117.9 21H6.1a2 2 0 01-1.7-3l5.6-9.7V4H9V2zm1.6 12h2.8l-1.4-2.4L10.6 14z',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name] || ICONS.more);
  p.setAttribute('fill', 'currentColor');
  svg.append(p);
  return svg;
}

/**
 * A PIN box with an eye button: a press shows the typed digits, a second press hides them again.
 * Returns the wrapper; wrapper.input is the box itself (field() labels the box).
 */
export function showable(input) {
  const btn = h('button.pin-eye', { type: 'button', tabindex: '-1' });
  const draw = () => {
    const shown = input.type === 'text';
    btn.replaceChildren(icon(shown ? 'eye_off' : 'eye'));
    btn.title = shown ? t('pin_hide') : t('pin_show');
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-pressed', String(shown));
  };
  btn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the cursor in the box
  btn.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; draw(); input.focus(); });
  draw();
  const wrap = h('div.pin-wrap', input, btn);
  wrap.input = input;
  return wrap;
}
