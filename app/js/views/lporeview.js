// The LPOs awaiting approval on one screen (server/LpoReview.gs): what needs attention first, then those with
// nothing to notice, approved together. Each order opens to its lines compared (last price, other suppliers, how
// long the stock lasts), its supplier's account and the comments exchanged with purchasing.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText, fmtDateTime } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, daysBetween, dialog, trackFilled } from '../ui.js';
import { field } from '../components.js';

const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qr = (n) => h('bdi.num', money(n) + ' QR');
const partyName = (id) => (Data.parties.get(id) || {}).name || id || '';
const userName = (id) => (Data.userNames || {})[id] || '';
/** «3 أيام», «45 يومًا» / «3 days». */
const daysText = (n) => {
  if (document.documentElement.lang !== 'ar') return n < 1 ? 'Under a day' : fmtNum(n) + (n === 1 ? ' day' : ' days');
  const m = n % 100;
  return n < 1 ? 'أقل من يوم' : n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : fmtNum(n) + (m >= 3 && m <= 10 ? ' أيام' : m >= 11 ? ' يومًا' : ' يوم');
};
const BRIEF = 5;
const TONE = { price: 'bad', urgent: 'info' };
// written but not sent yet, kept while the screen is drawn again: {lpo_id: text}
const drafts = {};

/** The comments under an LPO, and a line to write one (while it waits for the decision). */
export function notesBox(l, notes, canWrite, onSent) {
  const list = h('div.rv-notes');
  const draw = (ns) => list.replaceChildren(...ns.map((n) => h('div', { class: 'rv-note' + (n.user_id === Data.user.user_id ? ' me' : '') },
    h('small', h('bdi', userName(n.user_id)), ' · ', h('bdi', fmtDateTime(new Date(n.created_at + '+03:00')))), h('bdi', n.note))));
  draw(notes);
  if (!canWrite) return notes.length ? h('div', h('h4', t('rv_notes')), list) : null;
  const input = trackFilled(h('input.input', { maxlength: 500, placeholder: t('rv_note_ph'), 'aria-label': t('rv_note_ph'), value: drafts[l.lpo_id] || '' }));
  input.addEventListener('input', () => { drafts[l.lpo_id] = input.value; });
  const btn = h('button.btn.secondary', { type: 'button' }, t('rv_note_send'));
  let cid = '';
  const send = async () => {
    if (btn.disabled) return;
    const note = input.value.trim();
    if (!note) { flash(input); return; }
    btn.disabled = true;
    cid = cid || Date.now() + '-' + Math.random().toString(16).slice(2);       // the same one when a lost answer is sent again
    try {
      const r = await call('lpo.comment', { lpo_id: l.lpo_id, note, client_id: cid });
      cid = ''; input.value = ''; input.classList.remove('filled');
      delete drafts[l.lpo_id];
      draw(r.notes);
      toast(t('rv_note_sent'), 'ok');
      if (onSent) onSent(r.notes);
      Data.refresh().catch(() => { /* the badge follows at the next check */ });
    } catch (e) { toast(errText(e), 'err'); }
    btn.disabled = false;
  };
  btn.addEventListener('click', send);
  input.addEventListener('input', () => { cid = ''; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  return h('div.rv-notes', list, h('div.rv-write', input, btn));
}

export async function renderReview(root, { preview }) {
  if (!root.childNodes.length) root.replaceChildren(h('p.muted', '…'));
  let d;
  const open = new Set(), picked = new Set(), allItems = new Set();

  async function load(first) {
    try { d = await call('lpo.review'); } catch (e) {
      toast(errText(e), 'err');
      if (!d) root.replaceChildren(h('p.empty', errText(e)));
      return;
    }
    const ids = new Set(d.orders.map((o) => o.lpo.lpo_id));
    [...picked].forEach((id) => { if (!ids.has(id)) picked.delete(id); });
    if (first) d.orders.filter((o) => !o.attention).forEach((o) => picked.add(o.lpo.lpo_id));
    draw();
  }

  /** What to notice about one line, said in full: it stands beside its item. */
  const lineFlags = (x) => x.flags.flatMap((k) => {
    const pill = (text) => h('span', { class: 'rv-flag ' + (TONE[k] || '') }, text);
    if (k === 'twice') return (x.others || []).map((o) => pill(t(o.approved ? 'rv_other_ok' : 'rv_other_wait', { n: o.lpo_no })));
    if (k === 'price') return pill(t('rv_f_price', { p: x.pct, v: money(x.last.price) }));
    if (k === 'cheaper') return pill([t('rv_f_cheaper'), ' ', h('bdi', partyName(x.best.party_id)), ': ', h('bdi.num', money(x.best.price))]);
    if (k === 'stock' || k === 'urgent') return pill(t('rv_f_' + k, { d: daysText(x.cover) }));
    return pill(t('rv_f_' + k, { d: d.use_days, v: k === 'idle' ? fmtNum(Math.round(x.free * 100) / 100) + ' ' + (x.stock_unit || '') : '' }));
  });
  const lineName = (x) => { const it = Data.items.get(x.item_id); return h('bdi', it ? Data.nameOf(it) : x.description); };
  /** What concerns the order as a whole: the comments, or nothing to notice. */
  const orderFlags = (o) => {
    const out = [];
    if (o.talk) out.push(h('span', { class: 'rv-flag ' + (o.talk === 'answered' ? 'info' : '') }, '💬 ' + t('rv_talk_' + o.talk)));
    if (!o.attention) out.push(h('span.rv-flag.ok', t('rv_f_ok')));
    return out.length ? h('div.rv-flags', out) : null;
  };
  /** The items on the closed card: every one with something to notice, then the others up to BRIEF lines in all. */
  function brief(o) {
    const id = o.lpo.lpo_id;
    const hot = o.lines.filter((x) => x.flags.length), rest = o.lines.filter((x) => !x.flags.length);
    const room = allItems.has(id) ? rest.length : Math.max(0, BRIEF - hot.length);
    const shown = rest.length - room === 1 ? rest : rest.slice(0, room);       // one line left out saves nothing
    const left = rest.length - shown.length;
    return h('div.rv-brief', [...hot, ...shown].map((x) => h('div.rv-bline',
      h('span.rv-bname', lineName(x), ' ', h('bdi.num.muted', fmtNum(x.qty) + ' ' + x.unit)), lineFlags(x))),
      left > 0 ? h('button.link', { type: 'button', onclick: () => { allItems.add(id); draw(); } }, t('rv_more_items', { n: left })) : null);
  }

  function lineRow(x) {
    const has = (k) => x.flags.includes(k);
    const cell = (label, ...kids) => h('td', { 'data-l': label }, kids);
    const none = ['unlinked', 'first', 'unit'].find(has);
    const days = (n) => (n === undefined ? h('span.muted', t('rv_no_use')) : daysText(n));
    return h('tr',
      h('td.rv-name', lineName(x), h('div.rv-flags', lineFlags(x))),
      cell(t('qty'), h('bdi.num', fmtNum(x.qty) + ' ' + x.unit)),
      cell(t('rv_price'), h('bdi.num', money(x.price))),
      cell(t('rv_last'), x.last ? [h('bdi', { class: 'num' + (has('price') ? ' bad' : '') }, money(x.last.price)), ' ', h('small', h('bdi', partyName(x.last.party_id)), ' · ', fmtDate(x.last.date)),
        Math.abs(x.extra) >= 0.01 ? h('small', { class: has('price') ? 'bad' : '' }, t(x.extra > 0 ? 'rv_extra' : 'rv_less', { v: money(Math.abs(x.extra)) })) : null] : h('span.muted', none ? '—' : '')),
      cell(t('rv_best'), !x.item_id ? '' : x.best ? [h('bdi', { class: 'num' + (has('cheaper') ? ' warn' : '') }, money(x.best.price)), h('small', h('bdi', partyName(x.best.party_id)), ' · ', fmtDate(x.best.date))] : h('span.muted', t('rv_no_best'))),
      cell(t('rv_cover'), !x.item_id ? '' : [h('span', { class: has('urgent') ? 'bad' : has('stock') ? 'warn' : '' }, days(x.cover)), h('small', h('bdi.num', fmtNum(Math.round(x.free * 100) / 100) + ' ' + (x.stock_unit || '')))]),
      cell(t('rv_after'), !x.item_id ? '' : days(x.after)));
  }

  function order(o) {
    const l = o.lpo, id = l.lpo_id, isOpen = open.has(id);
    const s = d.suppliers[l.party_id] || {};
    const age = daysBetween(String(l.submitted_at).slice(0, 10), Data.todayIso());
    return h('div', { class: 'rv-order' + (isOpen ? ' on' : '') },
      h('div.rv-head',
        h('input', { type: 'checkbox', checked: picked.has(id), 'aria-label': 'LPO ' + l.lpo_no, onchange: (e) => { e.target.checked ? picked.add(id) : picked.delete(id); drawBar(); } }),
        h('b', h('bdi', 'LPO ' + l.lpo_no)),
        h('span.rv-sup', h('bdi', partyName(l.party_id)), h('small', h('bdi', userName(l.created_by)), ' · ', h('bdi', age > 0 ? daysText(age) : fmtDateTime(new Date(l.submitted_at + '+03:00'))))),
        h('b', qr(l.total)),
        h('button.btn.small.secondary', { type: 'button', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete(id) : open.add(id); draw(); } }, t(isOpen ? 'rv_hide' : 'rv_details'))),
      orderFlags(o),
      !isOpen ? brief(o) : [
        h('div.rv-lines', h('table', h('thead', h('tr', ['rv_item', 'qty', 'rv_price', 'rv_last', 'rv_best', 'rv_cover', 'rv_after'].map((k) => h('th', t(k))))), h('tbody', o.lines.map(lineRow)))),
        l.note ? h('p', t('note') + ': ', h('bdi', l.note)) : null,
        h('div.rv-supfacts',
          h('span', t('rv_owed') + ': ', h('b', qr(s.owed)), d.accounts_start ? h('small', ' (' + t('rv_owed_since', { d: fmtDate(d.accounts_start) }) + ')') : null),
          h('span', t('rv_month') + ': ', h('b', qr(s.month))), h('span', t('rv_open') + ': ', h('b.num', String(s.open || 0)))),
        notesBox(l, o.notes, true, () => { picked.delete(id); load(); }),
        h('div.rv-acts',
          h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: (e) => decide(o, true, true, e.target) }, t('lpo_approve_sign')),
          h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: (e) => decide(o, true, false, e.target) }, t('lpo_ok_nosign')),
          h('button.btn.danger', { type: 'button', onclick: (e) => decide(o, false, false, e.target) }, t('lpo_reject')),
          h('button.btn.secondary', { type: 'button', onclick: () => preview(l, o.lines) }, t('lpo_preview')))]);
  }

  const bar = h('div.rv-bar');
  function drawBar() {
    const sel = d.orders.filter((o) => picked.has(o.lpo.lpo_id));
    bar.hidden = !sel.length;
    bar.replaceChildren(h('span', t('rv_selected', { n: sel.length, total: money(sum(sel)) })),
      h('button.btn', { type: 'button', onclick: (e) => many(sel, true, e.target) }, t('rv_sign_many')),
      h('button.btn.secondary', { type: 'button', onclick: (e) => many(sel, false, e.target) }, t('rv_ok_many')));
  }
  const sum = (os) => os.reduce((s, o) => s + Number(o.lpo.total || 0), 0);

  function draw() {
    if (!d.orders.length) { root.replaceChildren(h('div.card', h('p.empty', t('rv_none')))); return; }
    const hot = d.orders.filter((o) => o.attention), clean = d.orders.filter((o) => !o.attention);
    const oldest = Math.max(...d.orders.map((o) => daysBetween(String(o.lpo.submitted_at).slice(0, 10), Data.todayIso())));
    const tile = (label, value, sub, cls) => h('div', { class: cls || '' }, h('small', label), h('b', value), sub ? h('small', sub) : null);
    root.replaceChildren(
      h('div.rv-kpis',
        tile(t('rv_waiting'), String(d.orders.length), oldest > 0 ? t('rv_oldest', { d: daysText(oldest) }) : t('rv_today')),
        tile(t('rv_total'), qr(sum(d.orders))),
        tile(t('rv_attention'), String(hot.length), qr(sum(hot)), hot.length ? 'warn' : ''),
        tile(t('rv_clean'), String(clean.length), qr(sum(clean)), 'ok')),
      ...(hot.length ? [h('h3.rv-title', t('rv_attention')), ...hot.map(order)] : []),
      ...(clean.length ? [h('h3.rv-title', t('rv_clean')),
        clean.some((o) => !picked.has(o.lpo.lpo_id)) ? h('p', h('button.link', { type: 'button', onclick: () => { clean.forEach((o) => picked.add(o.lpo.lpo_id)); draw(); } }, t('rv_all_clean'))) : null,
        ...clean.map(order)].filter(Boolean) : []),
      h('p.muted', t('rv_help', { u: d.use_days, p: d.limits.price, d: d.limits.days, c: d.limits.cover })),
      bar);
    drawBar();
  }

  // after a decision: the list again, and the counts in the menu
  const after = async () => { await load(); Data.refresh().catch(() => { /* the badge follows at the next check */ }); };

  async function decide(o, approve, sign, btn) {
    let note = '';
    if (!approve) {
      note = await dialog((close) => {
        const why = trackFilled(h('textarea.input#lpo-why', { rows: 3 }));
        return [h('h3', t('lpo_reject') + ' LPO ' + o.lpo.lpo_no), field(t('lpo_reject_why'), why),
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
            h('button.btn.danger', { type: 'button', onclick: () => (why.value.trim() ? close(why.value.trim()) : flash(why)) }, t('lpo_reject')))];
      });
      if (!note) return;
    }
    btn.disabled = true;
    try {
      await call('lpo.decide', { lpo_id: o.lpo.lpo_id, approve, note, sign, submitted_at: o.lpo.submitted_at });
      toast(t(approve ? 'lpo_approved_msg' : 'lpo_rejected_msg'), 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  async function many(sel, sign, btn) {
    const warned = sel.filter((o) => o.attention).length;
    const go = await dialog((close) => [
      h('h3', t(sign ? 'rv_sign_many' : 'rv_ok_many')),
      h('p', t('rv_many_confirm', { n: sel.length, total: money(sum(sel)) })),
      h('p.muted', t(sign ? 'rv_many_sign' : 'rv_many_nosign')),
      warned ? h('p.err-text', t('rv_many_warn', { n: warned })) : null,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => close(true) }, t(sign ? 'lpo_approve_sign' : 'lpo_ok_nosign')))]);
    if (!go) return;
    btn.disabled = true;
    try {
      const r = await call('lpo.approveMany', { sign, orders: sel.map((o) => ({ lpo_id: o.lpo.lpo_id, submitted_at: o.lpo.submitted_at })) });
      toast([t('rv_many_done', { n: r.done.length }), r.skipped.length ? t('rv_many_skipped', { n: r.skipped.join(', ') }) : ''].filter(Boolean).join(' · '), r.skipped.length ? 'err' : 'ok');
    } catch (e) {
      toast(errText(e), 'err');
      if (e.code === 'offline') { btn.disabled = false; return; }
    }
    after();
  }

  await load(true);
}
