// LPO (local purchase order): the purchasing officer writes it, sends it to the admin for approval,
// and prints it in the company's LPO layout once approved. Picking a supplier lists what it supplied
// before; picking an item shows the prices paid for it and the other suppliers of it (from the receipts).
import { call } from '../api.js';
import { Outbox } from '../outbox.js';
import { Data } from '../data.js';
import { MovStore } from '../movstore.js';
import { t, errText, fmtDateTime } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { combo, field } from '../components.js';
import * as cash from './cash.js';
import { writtenName, noteWords, renderReview, notesBox } from './lporeview.js';
import { renderTrack } from './lpotrack.js';
import { renderHistory } from './lpohistory.js';
import { loadSigs, signBlock, headOfficeSig, imagesReady } from '../sigs.js';

const STATUSES = ['submitted', 'draft', 'approved', 'rejected'];
const PILL = { draft: 'out', submitted: 'soon', approved: 'in', rejected: 'low', cancelled: 'out' };
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const partyName = (id) => (Data.parties.get(id) || {}).name || id || '';
const itemName = (id) => (Data.items.get(id) || {}).name || id || '';
const SEEN_KEY = 'moro.lpo_seen';

/** Approved / rejected LPOs of this writer not opened yet, and LPOs waiting for the admin: the menu badge. */
export function badgeCount() {
  const b = Data.boot || {};
  let seen = '';
  try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* storage blocked */ }
  const news = (b.lpo_decided || []).filter((x) => String(x[2] || '') > seen).length;
  return (Number(b.lpo_pending) || 0) + (Number(b.lpo_asked) || 0) + news + cash.badgeCount();
}
function markSeen() {
  const last = (Data.boot && Data.boot.lpo_decided || []).map((x) => String(x[2] || '')).sort().pop();
  if (last) try { localStorage.setItem(SEEN_KEY, last); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent('moro:badge'));
}

/** Receipts (not returns) for the history panels; one without a price is not compared with. */
async function receipts() {
  try {
    const { list } = await MovStore.all();
    return list.filter((m) => m.kind === 'RECEIPT' && m.status !== 'deleted' && m.status !== 'cancelled' && Number(m.price) > 0)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  } catch { return []; }
}

// the screen's tabs: purchase orders, what became of them, and cash purchases (each shown to whoever may open it)
let section = '';
let logOf = '';        // the order whose log is asked for from another tab
let sentHook = null;
['moro:sent', 'moro:rejected'].forEach((ev) => window.addEventListener(ev, (e) => { if (sentHook) sentHook(e); }));

/** Leaving the screen: an open cash sheet is saved as a draft. */
export function dispose() { cash.dispose(); }

export async function render(root) {
  const parts = [Data.can('lpo.list') ? 'lpo' : null, Data.can('lpo.track') ? 'track' : null, Data.can('lpo.history') ? 'log' : null, Data.can('cash.list') ? 'cash' : null].filter(Boolean);
  if (!parts.includes(section)) section = parts[0] || 'lpo';
  const box = h('div');
  const bar = h('div.tabs.lpo-sections');
  const count = (p) => (p === 'cash' ? cash.badgeCount() : p === 'lpo' ? lpoCount() : 0);
  const draw = () => {
    bar.replaceChildren(...parts.map((p) => h('button', { type: 'button', class: section === p ? 'on' : '', onclick: () => { section = p; draw(); } },
      t({ lpo: 'lpo_tab', track: 'lt_title', log: 'lh_title', cash: 'cash_purchases' }[p]), h('span.badge', { hidden: !count(p) }, String(count(p))))));
    if (section === 'track') renderTrack(box, () => section === 'track' && box.isConnected);
    else if (section === 'log') { renderHistory(box, { isOpen: () => section === 'log' && box.isConnected, first: logOf }); logOf = ''; }
    else (section === 'cash' ? cash.render : renderLpo)(box, (id) => { logOf = id; section = 'log'; draw(); });
  };
  root.replaceChildren(parts.length > 1 ? bar : '', box);
  draw();
}
function lpoCount() {
  const b = Data.boot || {};
  let seen = '';
  try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* storage blocked */ }
  return (Number(b.lpo_pending) || 0) + (Number(b.lpo_asked) || 0) + (b.lpo_decided || []).filter((x) => String(x[2] || '') > seen).length;
}

async function renderLpo(root, openLog) {
  const canWrite = Data.can('lpo.save');
  const canDecide = Data.can('lpo.decide');
  const list = h('tbody', h('tr', h('td.empty', { colspan: 7 }, '…')));
  const detail = h('div');
  // whoever approves starts on the review of what is waiting (compared, approved together)
  let filter = canDecide && (Data.boot.lpo_pending > 0) ? 'review' : '';
  let nextNo = '';
  let limits = {};
  const reviewBox = h('div');
  let listCard = null;
  const tabs = h('div.tabs');

  const drawTabs = () => tabs.replaceChildren(...[...(canDecide ? ['review'] : []), '', ...STATUSES].map((s) => h('button', { type: 'button', class: filter === s ? 'on' : '',
    onclick: () => { filter = s; detail.replaceChildren(); drawTabs(); loadList(); } }, s === 'review' ? t('rv_tab') : s ? t('lpo_st_' + s) : t('all'))));

  // a decision sent (or refused): the list and the open LPO follow
  sentHook = (e) => { if (e.detail && e.detail.action === 'lpo.decide') loadList(e.detail.payload.lpo_id); };
  async function loadList(openId) {
    const at = filter;
    listCard.hidden = at === 'review';
    reviewBox.hidden = at !== 'review';
    if (at === 'review') renderReview(reviewBox, { preview: (l, lines) => sheetDialog(l, lines), openLog: Data.can('lpo.history') ? openLog : null });
    let res;
    try { res = await call('lpo.list', at && at !== 'review' ? { status: at } : {}); } catch (e) { if (at !== 'review') toast(errText(e), 'err'); return; }
    nextNo = res.next_no;
    limits = res.limits || {};
    if (at !== filter) return;      // another tab was opened meanwhile
    const talk = res.talk || {};
    const rows = res.lpos.filter((l) => l.status !== 'cancelled');
    list.replaceChildren(...(rows.length ? rows.map((l) => h('tr.click', { onclick: () => show(l.lpo_id) },
      h('td.num', l.lpo_no), h('td.num', fmtDate(l.date)), h('td.wrap', h('bdi', partyName(l.party_id))), h('td.num', money(l.total)),
      h('td', statusPill(l, !!(talk[l.lpo_id] && talk[l.lpo_id][2])),
        // comments under it; coloured when the other side wrote last and it still waits
        talk[l.lpo_id] ? [' ', h('span', { class: 'pill ' + (l.status === 'submitted' && talk[l.lpo_id][1] && talk[l.lpo_id][1] !== Data.user.user_id ? 'soon' : 'out'), title: t('rv_notes') }, '💬 ' + talk[l.lpo_id][0])] : null),
      h('td', (Data.userNames || {})[l.created_by] || ''),
      h('td', h('button.btn.small', { type: 'button', onclick: (e) => { e.stopPropagation(); show(l.lpo_id); } }, t('view')))))
      : [h('tr', h('td.empty', { colspan: 7 }, t('lpo_none')))]));
    if (openId) show(openId);
  }

  async function show(id) {
    let res;
    try { res = await call('lpo.get', { lpo_id: id }); } catch (e) { toast(errText(e), 'err'); return; }
    const l = res.lpo;
    if (l.created_by === Data.user.user_id) markSeen();
    const mine = l.created_by === Data.user.user_id || canDecide;
    if (canWrite && mine && (l.status === 'draft' || l.status === 'rejected')) return editor(l, res.lines, res.notes);
    // back from the manager with a question: its writer corrects it, answers and sends it again
    if (canWrite && l.created_by === Data.user.user_id && res.questions.length) return editor(l, res.lines, res.notes, res.questions);
    viewer(l, res.lines, res.notes, res.questions, res.locked);
  }

  // ---------- read-only view: approve / reject (admin), print (approved)
  function viewer(l, lines, notes = [], questions = [], locked = []) {
    const free = l.status === 'submitted' && kept(lines).length > 0 && !questions.length;      // can be approved
    const p = Data.parties.get(l.party_id) || {};
    // approve: «موافق» (no signature) or «إعتماد» (sign = true: the approver's signature prints on the LPO)
    const decide = async (approve, sign) => {
      let note = '';
      if (!approve) {
        note = await dialog((close) => {
          const why = trackFilled(h('textarea.input#lpo-why', { rows: 3 }));
          return [h('h3', t('lpo_reject')), field(t('lpo_reject_why'), why),
            h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
              h('button.btn.danger', { type: 'button', onclick: () => (why.value.trim() ? close(why.value.trim()) : flash(why)) }, t('lpo_reject')))];
        });
        if (!note) return;
      }
      // queued and sent in the background: the screen does not wait for the server
      try { await Outbox.add('lpo.decide', { lpo_id: l.lpo_id, approve, note, sign: approve && sign === true, submitted_at: l.submitted_at, updated_at: l.updated_at }, 'LPO ' + l.lpo_no); toast(t(approve ? 'lpo_approved_msg' : 'lpo_rejected_msg'), 'ok'); }
      catch (e) { toast(errText(e), 'err'); return; }
      viewer(l, lines, notes, questions, locked);
    };
    const going = Outbox.queued('lpo.decide').some((j) => j.payload.lpo_id === l.lpo_id);
    // until it is decided its writer may still change it or delete it
    const own = !going && canWrite && l.created_by === Data.user.user_id && l.status === 'submitted' && !questions.length;
    // the order as it will print, before the decision (approve or reject from there)
    const preview = async () => {
      const ask = !going && canDecide && free;
      await loadSigs();
      const total = kept(lines).reduce((s, x) => s + Number(x.total || 0), 0);
      const pick = await dialog((close) => [
        h('h3', t('lpo_preview')),
        h('p.muted', t(ask ? 'lpo_preview_decide' : 'lpo_preview_view', { total: money(total) })),
        h('div.lpo-preview-wrap', lpoSheet(l, lines, l.status !== 'approved')),
        h('div.actions',
          h('button.btn.secondary', { type: 'button', onclick: () => close('') }, t('close')),
          ask ? h('button.btn.danger', { type: 'button', onclick: () => close('reject') }, t('lpo_reject')) : null,
          ask ? h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: () => close('ok') }, t('lpo_ok_nosign')) : null,
          ask && !hoSign() ? h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: () => close('sign') }, t('lpo_approve_sign')) : null)]);
      if (pick) decide(pick !== 'reject', pick === 'sign');
    };
    detail.replaceChildren(h('div.card',
      h('h2', 'LPO ', l.lpo_no, ' ', statusPill(l, questions.length > 0)),
      h('div.lpo-facts',
        fact(t('supplier'), h('bdi', p.name || l.party_id)), fact(t('date'), fmtDate(l.date)), fact(t('lpo_delivery'), fmtDate(l.delivery_date)),
        fact(t('lpo_pr'), l.pr_no), fact(t('lpo_requisitioner'), l.requisitioner), fact(t('lpo_tender'), l.tender),
        fact(t('lpo_non_tender'), l.non_tender_reason), fact(t('note'), l.note),
        fact(t('lpo_written_by'), ((Data.userNames || {})[l.created_by] || '') + (l.submitted_at ? ' · ' + fmtDateTime(new Date(l.submitted_at + '+03:00')) : '')),
        l.decided_by ? fact(t(l.status === 'approved' ? 'lpo_approved_by' : 'lpo_rejected_by'),
          ((Data.userNames || {})[l.decided_by] || '') + ' · ' + fmtDateTime(new Date(l.decided_at + '+03:00'))) : null,
        l.decision_note ? fact(t('lpo_reject_why'), h('b.err-text', l.decision_note)) : null),
      linesTable(lines),
      notesBox(l, notes, l.status === 'submitted' && !going && (canDecide || l.created_by === Data.user.user_id)),
      !going && canDecide && free && hoSign() ? h('small.muted', t('ho_sign_hint')) : null,
      h('div.form-actions',
        going ? h('span.pill.soon', t('sending')) : null,
        l.status !== 'approved' ? h('button.btn.secondary', { type: 'button', onclick: preview }, t('lpo_preview')) : null,
        !going && canDecide && free ? h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: () => decide(true, false) }, t('lpo_ok_nosign')) : null,
        !going && canDecide && free && !hoSign() ? h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: () => decide(true, true) }, t('lpo_approve_sign')) : null,
        !going && canDecide && l.status === 'submitted' ? h('button.btn.danger', { type: 'button', onclick: () => decide(false) }, t('lpo_reject')) : null,
        own ? h('button.btn', { class: canDecide ? 'secondary' : '', type: 'button', title: t('lpo_late_help'), onclick: () => editor(l, lines, notes, [], locked) }, t('lpo_late_edit')) : null,
        own ? h('button.btn.danger', { type: 'button', onclick: () => removeLpo(l) }, t('delete')) : null,
        l.status === 'approved' ? h('button.btn', { type: 'button', onclick: () => printLpo(l, lines) }, t('lpo_print')) : null,
        l.status === 'approved' && canWrite ? h('button.btn', { type: 'button', onclick: () => sendLpo(l, lines) }, t('lpo_send_out')) : null,
        h('button.btn.secondary', { type: 'button', onclick: () => detail.replaceChildren() }, t('close')))));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function removeLpo(l) {
    if (!(await confirmBox(l.status === 'submitted' ? t('lpo_late_delete', { n: l.lpo_no }) : t('lpo_delete_confirm')))) return;
    try { await call('lpo.delete', { lpo_id: l.lpo_id }); toast(t('deleted'), 'ok'); detail.replaceChildren(); loadList(); }
    catch (e) { toast(errText(e), 'err'); if (e.code === 'lpo_decided') loadList(l.lpo_id); }
  }

  // ---------- editor: new, draft or rejected; locked given: sent, and changed before the decision (those lines, decided on by the manager, stay)
  async function editor(l, lines, notes = [], questions = [], locked = null) {
    const late = !!locked, fixed = lines.filter((x) => late && (x.rejected === true || locked.includes(Number(x.line)))), stays = kept(fixed);
    const back = questions.length > 0;
    const movs = await receipts();
    const suppliers = () => [...Data.parties.values()].filter((p) => p.kind === 'supplier' && p.active === true)
      .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.party_id, label: p.name }));
    const itemOpts = () => Data.activeItems().sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: i.unit }));
    const no = trackFilled(h('input.input.num#lpo-no', { type: 'number', min: 1, step: 1, value: l ? l.lpo_no : nextNo }));
    const date = trackFilled(h('input.input#lpo-date', { type: 'date', value: l ? l.date : Data.todayIso() }));
    const delivery = trackFilled(h('input.input#lpo-delivery', { type: 'date', value: l ? l.delivery_date : Data.todayIso() }));
    const pr = trackFilled(h('input.input#lpo-pr', { value: l ? l.pr_no : '' }));
    const req = trackFilled(h('input.input#lpo-req', { value: l ? l.requisitioner : 'AL AKER' }));
    const tender = trackFilled(h('input.input#lpo-tender', { value: l ? l.tender : '' }));
    const nonTender = trackFilled(h('input.input#lpo-nontender', { value: l ? l.non_tender_reason : '' }));
    const note = trackFilled(h('input.input#lpo-note', { value: l ? l.note : '' }));
    const hist = h('div.lpo-hist');
    const sup = combo({ id: 'lpo-sup', options: suppliers, placeholder: t('lpo_pick_supplier'), onPick: () => supplierHistory() });
    const body = h('tbody');
    const totalEl = h('b.num', '0.00');
    const rows = [];
    let seq = 0;

    const recalc = () => { totalEl.textContent = money(rows.reduce((s, r) => s + r.total(), 0) + stays.reduce((s, x) => s + Number(x.total || 0), 0)); };

    // what this supplier delivered before: one line per item, the last price first; a click adds the item
    function supplierHistory() {
      const pid = sup.value;
      if (!pid) { hist.replaceChildren(h('p.muted', t('lpo_hist_help'))); return; }
      const by = new Map();
      movs.filter((m) => m.party_id === pid).forEach((m) => { if (!by.has(m.item_id)) by.set(m.item_id, []); by.get(m.item_id).push(m); });
      hist.replaceChildren(h('h3', t('lpo_supplied_before', { s: partyName(pid) })),
        by.size ? h('div.table-wrap.lpo-hist-table', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('lpo_last_price')), h('th', t('date')), h('th', t('lpo_times')), h('th', ''))),
          h('tbody', [...by.entries()].sort((a, b) => itemName(a[0]).localeCompare(itemName(b[0]))).map(([id, ms]) => h('tr.click', { onclick: () => itemHistory(id) },
            h('td.wrap', h('bdi', itemName(id))), h('td.num', money(ms[0].price) + ' / ' + (ms[0].per || ms[0].unit)), h('td.num', fmtDate(ms[0].date)), h('td.num', ms.length),
            h('td', h('button.btn.small', { type: 'button', onclick: (e) => { e.stopPropagation(); addLine({ item_id: id, unit: ms[0].per || ms[0].unit, price: ms[0].price }); } }, '+ ' + t('lpo_add'))))))))
          : h('p.muted', t('lpo_no_history')));
    }

    // prices paid for an item: with this supplier, then every other supplier (last price, how many times)
    function itemHistory(id, row) {
      const pid = sup.value;
      const all = movs.filter((m) => m.item_id === id);
      const here = all.filter((m) => m.party_id === pid);
      const others = new Map();
      all.filter((m) => m.party_id !== pid).forEach((m) => { if (!others.has(m.party_id)) others.set(m.party_id, []); others.get(m.party_id).push(m); });
      const use = (m) => (e) => {
        e.stopPropagation();
        if (row) { row.setUnit(m.per || m.unit); row.price.value = m.price; row.paint(); }
        else addLine({ item_id: id, unit: m.per || m.unit, price: m.price });
      };
      hist.replaceChildren(
        h('div.lpo-hist-head', h('h3', h('bdi', itemName(id))), pid ? h('button.link', { type: 'button', onclick: supplierHistory }, '← ' + t('lpo_back_supplier')) : null),
        pid ? h('h4', t('lpo_prices_with', { s: partyName(pid) })) : '',
        pid ? (here.length ? h('div.table-wrap.lpo-hist-table', h('table', h('thead', h('tr', h('th', t('date')), h('th', t('qty')), h('th', t('price')), h('th', ''))),
          h('tbody', here.slice(0, 30).map((m) => h('tr', h('td.num', fmtDate(m.date)), h('td.num', fmtNum(m.entry_qty || Math.abs(m.qty)) + ' ' + (m.entry_unit || m.unit)),
            h('td.num', money(m.price) + ' / ' + (m.per || m.unit)), h('td', h('button.btn.small', { type: 'button', onclick: use(m) }, t('lpo_use_price')))))))) : h('p.muted', t('lpo_never_from'))) : '',
        h('h4', t(pid ? 'lpo_other_suppliers' : 'lpo_all_suppliers')),
        others.size ? h('div.table-wrap.lpo-hist-table', h('table', h('thead', h('tr', h('th', t('supplier')), h('th', t('lpo_last_price')), h('th', t('date')), h('th', t('lpo_times')), h('th', ''))),
          h('tbody', [...others.entries()].sort((a, b) => Number(a[1][0].price) - Number(b[1][0].price)).map(([p, ms]) => h('tr',
            h('td.wrap', h('bdi', partyName(p))), h('td.num', money(ms[0].price) + ' / ' + (ms[0].per || ms[0].unit)), h('td.num', fmtDate(ms[0].date)), h('td.num', ms.length),
            h('td', h('button.btn.small.secondary', { type: 'button', title: t('lpo_switch_supplier'), onclick: () => { sup.set(p); itemHistory(id, row); } }, t('lpo_choose'))))))))
          : h('p.muted', t('lpo_no_others')));
    }

    function addLine(x = {}) {
      // an item added from the history fills the empty line left at the end, if any
      const last = rows[rows.length - 1];
      if (x.item_id && last && !last.it.value && !last.desc.value.trim() && !last.qty.value) { rows.pop(); last.tr.remove(); }
      const n = ++seq;
      const it = combo({ id: 'lpo-it-' + n, options: itemOpts, placeholder: t('lookup_hint'), onPick: (v) => {
        const item = Data.items.get(v);
        if (item) { desc.value = item.name; row.setUnit(item.report_unit || item.unit); itemHistory(v, row); }
        row.paint();
      } });
      const desc = trackFilled(h('input.input.lpo-desc', { value: x.description || '', placeholder: t('lpo_desc') }));
      const qty = trackFilled(h('input.input.num.lpo-qty', { type: 'number', min: 0, step: 'any', value: x.qty || '' }));
      const unit = h('input.input.lpo-unit', { list: 'lpo-units', value: x.unit || '' });
      const price = trackFilled(h('input.input.num.lpo-price', { type: 'number', min: 0, step: 'any', value: x.price === undefined ? '' : x.price }));
      const totalCell = h('td.num');
      const row = {
        it, desc, qty, unit, price, from: x.line,
        total: () => r2((Number(qty.value) || 0) * (Number(price.value) || 0)),
        paint: () => { totalCell.textContent = qty.value && price.value !== '' ? money(row.total()) : ''; recalc(); },
        setUnit: (u) => { unit.value = String(u || '').toUpperCase(); },
      };
      [qty, price].forEach((i) => i.addEventListener('input', row.paint));
      it.input.addEventListener('focus', () => { if (it.value) itemHistory(it.value, row); });
      const asked = questions.filter((q) => q.item && x.line && q.line === x.line);
      row.tr = h('tr', { class: asked.length ? 'rv-asked' : '' }, h('td', it.el, asked.map((q) => h('div.rv-q', '💬 ', h('bdi', q.note)))), h('td', desc), h('td', qty), h('td', unit), h('td', price), totalCell,
        h('td', h('button.btn.small.secondary', { type: 'button', title: t('delete'), onclick: () => { rows.splice(rows.indexOf(row), 1); row.tr.remove(); recalc(); } }, '✕')));
      rows.push(row);
      body.append(row.tr);
      if (x.item_id) { it.set(x.item_id); if (x.description) desc.value = x.description; if (x.unit) row.setUnit(x.unit); if (x.price !== undefined) price.value = x.price; }
      else if (x.description) { it.input.value = x.item_text || ''; it.input.classList.toggle('filled', !!x.item_text); desc.value = x.description; row.setUnit(x.unit); }
      row.paint();
      if (!x.item_id && !x.description) it.input.focus(); else if (!x.qty) qty.focus();
      return row;
    }

    const answer = trackFilled(h('textarea.input#lpo-answer', { rows: 2, maxlength: 500 }));
    if (back || late) no.disabled = true;
    const payload = (submit) => ({
      lpo_id: l ? l.lpo_id : undefined, lpo_no: no.value, date: date.value, delivery_date: delivery.value, party_id: sup.value,
      pr_no: pr.value, requisitioner: req.value, tender: tender.value, non_tender_reason: nonTender.value, note: note.value, submit,
      lines: rows.map((r) => ({ item_id: r.it.value, item_text: r.it.value ? '' : r.it.input.value.trim(), description: r.desc.value, qty: r.qty.value, unit: r.unit.value, price: r.price.value, from: r.from })),
      ...(back ? { answer: answer.value.trim(), submitted_at: l.submitted_at, updated_at: l.updated_at, last_note: notes[notes.length - 1].note_id } : late ? { edit: true, submitted_at: l.submitted_at, updated_at: l.updated_at } : {}),
    });
    const complete = () => {
      if (!no.value) { flash(no); return false; }
      if (!date.value) { flash(date); return false; }
      if (!sup.value) { flash(sup.input); return false; }
      for (const r of rows) {
        if (!r.desc.value.trim()) { flash(r.desc); return false; }
        if (!(Number(r.qty.value) > 0)) { flash(r.qty); return false; }
        if (r.price.value === '') { flash(r.price); return false; }
      }
      if (!rows.length && !stays.length) { toast(t(back || late ? 'rv_back_empty' : 'err.nothing_to_save'), 'err'); return false; }
      // the answer may be left out only when every item asked about was removed
      if (back && !answer.value.trim() && questions.some((q) => !q.item || rows.some((r) => r.from === q.line))) { flash(answer); toast(t('err.lpo_answer_required'), 'err'); return false; }
      return true;
    };
    const save = async (submit, seen) => {
      if (!complete()) return;
      if (submit && !seen && !late && !(await confirmBox(t('lpo_send_confirm', { n: no.value, total: totalEl.textContent })))) return;
      try {
        const r = await call('lpo.save', payload(submit));
        toast(t(late ? 'lpo_late_saved' : submit ? 'lpo_sent_msg' : 'saved'), 'ok');
        loadList(r.lpo_id);
      } catch (e) {
        // decided, or changed by the manager, meanwhile: nothing was saved, and the LPO opens again as it is now
        toast(late && e.code === 'lpo_changed' ? t('lpo_late_changed') : errText(e), 'err');
        if (late && (e.code === 'lpo_changed' || e.code === 'lpo_decided')) loadList(l.lpo_id);
      }
    };
    // the LPO as it will print, before it is sent (marked as not approved yet); send from there
    const preview = async () => {
      if (!complete()) return;
      const p = payload(true);
      const draft = { ...p, lpo_no: p.lpo_no, status: 'draft', created_by: (l && l.created_by) || (Data.user || {}).user_id };
      await loadSigs();
      const lines = stays.concat(p.lines.map((x) => ({ ...x, total: r2((Number(x.qty) || 0) * (Number(x.price) || 0)) })));
      const go = await dialog((close) => [
        h('h3', t('lpo_preview')),
        h('p.muted', t('lpo_preview_help', { total: totalEl.textContent })),
        h('div.lpo-preview-wrap', lpoSheet(draft, lines, true)),
        h('div.actions',
          h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('lpo_back_edit')),
          h('button.btn', { type: 'button', onclick: () => close(true) }, t(late ? 'lpo_late_save' : 'lpo_send')))]);
      if (go) save(true, true);
    };

    const units = h('datalist#lpo-units', Data.unitOptions().map((o) => h('option', { value: o.value })));
    detail.replaceChildren(h('div.card',
      h('h2', l ? 'LPO ' + l.lpo_no : t('lpo_new'), l ? [' ', statusPill(l, back)] : null),
      back ? h('div.rv-qbox', h('b', t('rv_back_title')), questions.map((q) => h('div', noteWords(q))), h('small.muted', t('rv_fix_help'))) : null,
      late ? h('div.rv-qbox', h('b', t('lpo_late_title')), h('small.muted', t('lpo_late_help')),
        fixed.length ? h('b', t('lpo_late_fixed')) : null,
        fixed.map((x) => h('div', h('span.rv-nm', writtenName(x)), ': ', x.rejected === true ? t('rv_refused') : t('lpo_late_qty', { q: fmtNum(x.qty) + ' ' + x.unit })))) : null,
      l && l.decision_note ? h('p.err-text', t('lpo_rejected_by') + ' ' + ((Data.userNames || {})[l.decided_by] || '') + ': ' + l.decision_note) : null,
      h('div.lpo-form',
        field(t('lpo_no'), no), field(t('date'), date), field(t('supplier'), sup, { wide: true }), field(t('lpo_delivery'), delivery),
        field(t('lpo_pr'), pr), field(t('lpo_requisitioner'), req), field(t('lpo_tender'), tender), field(t('lpo_non_tender'), nonTender),
        field(t('note'), note, { wide: true })),
      h('div.lpo-work',
        h('div.lpo-lines', h('div.table-wrap', h('table.lpo-edit', h('thead', h('tr', h('th', t('item')), h('th', t('lpo_desc')), h('th', t('qty')), h('th', t('unit')),
          h('th', t('lpo_unit_price')), h('th', t('total')), h('th', ''))), body)),
          h('div.lpo-total', h('button.btn.secondary', { type: 'button', onclick: () => addLine() }, '+ ' + t('lpo_add_line')), h('span', t('total') + ' (QR): '), totalEl)),
        hist),
      units, l ? notesBox(l, notes, false) : null,
      back ? field(t('rv_answer'), answer, { wide: true }) : null,
      h('div.form-actions',
        back || late ? null : h('button.btn.secondary', { type: 'button', onclick: () => save(false) }, t('lpo_save_draft')),
        h('button.btn.secondary', { type: 'button', onclick: preview }, t('lpo_preview')),
        h('button.btn', { type: 'button', onclick: () => save(true) }, t(back ? 'rv_send_back' : late ? 'lpo_late_save' : 'lpo_send')),
        l ? h('button.btn.danger', { type: 'button', onclick: () => removeLpo(l) }, t('delete')) : null,
        h('button.btn.secondary', { type: 'button', onclick: () => (late ? viewer(l, lines, notes, [], locked) : detail.replaceChildren()) }, t('close')))));
    if (l) { sup.set(l.party_id); (late ? lines.filter((x) => !fixed.includes(x)) : kept(lines).length ? kept(lines) : lines).forEach((x) => addLine(x)); if (!rows.length && !stays.length) addLine(); } else addLine();
    supplierHistory();
    if (!l) sup.input.focus();
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- admin: terms, company block, first number
  async function settings() {
    const b = Data.boot;
    const r = await dialog((close) => {
      const terms = h('textarea.input#lpo-terms', { rows: 7 }, b.lpo_terms || '');
      const company = h('textarea.input#lpo-company', { rows: 4 }, b.lpo_company || '');
      const lim = Object.fromEntries(['price', 'days', 'cover'].map((k) => [k, h('input.input.num', { id: 'rv-l-' + k, type: 'number', min: k === 'price' ? 0 : 1, step: 'any', value: limits[k] })]));
      const start = h('input.input.num#lpo-start', { type: 'number', min: 1, value: nextNo });
      return [h('h3', t('lpo_settings')), field(t('lpo_terms'), terms), h('small.muted', t('lpo_terms_help')), field(t('lpo_company'), company),
        field(t('lpo_next_no'), start), h('small.muted', t('lpo_next_help')),
        h('h4', t('rv_limits')), h('div.rv-limits', field(t('rv_l_price'), lim.price), field(t('rv_l_days'), lim.days), field(t('rv_l_cover'), lim.cover)), signaturesBox(),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn', { type: 'button', onclick: () => close({ terms: terms.value, company: company.value, start: start.value,
            limits: Object.fromEntries(Object.entries(lim).filter(([k, i]) => i.value !== '' && Number(i.value) !== Number(limits[k])).map(([k, i]) => [k, Number(i.value)])) }) }, t('save')))];
    });
    if (!r) return;
    const pl = { terms: r.terms, company: r.company };
    if (Object.keys(r.limits).length) pl.limits = r.limits;
    if (Number(r.start) !== Number(nextNo)) pl.start = Number(r.start);
    try { await call('lpo.settings', pl); toast(t('saved'), 'ok'); await Data.refresh(); loadList(); }
    catch (e) { toast(errText(e), 'err'); }
  }

  drawTabs();
  listCard = h('div.card', h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('lpo_no')), h('th', t('date')), h('th', t('supplier')), h('th', t('total') + ' (QR)'),
    h('th', ''), h('th', t('lpo_written_by')), h('th', ''))), list)));
  root.replaceChildren(h('div.card', h('h2', t('lpo')),
    h('div.form-actions', tabs, h('div.spacer'),
      canWrite ? h('button.btn', { type: 'button', onclick: () => editor(null, []) }, '+ ' + t('lpo_new')) : null,
      Data.can('lpo.settings') ? h('button.btn.secondary', { type: 'button', onclick: settings }, t('lpo_settings')) : null)),
    // the open LPO (new, edited or viewed) above the list
    detail, reviewBox, listCard);
  await loadList();
  if (!canDecide) markSeen();
}

/** The admin: a signature picture per user (saved at once, apart from the other settings). */
function signaturesBox() {
  const box = h('div.sig-admin');
  const names = Data.userNames || {};
  const users = Object.keys(names).sort((a, b) => String(names[a]).localeCompare(String(names[b])));
  const who = h('select.input#sig-user', h('option', { value: '' }, t('sig_pick_user')), users.map((id) => h('option', { value: id }, names[id])));
  const file = h('input#sig-file', { type: 'file', accept: 'image/svg+xml,image/png,image/jpeg,.svg' });
  const list = h('div.sig-list');
  const save = async (userId, data) => {
    try { await call('lpo.settings', { signature: { user_id: userId, data } }); toast(t('saved'), 'ok'); }
    catch (e) { toast(errText(e), 'err'); return false; }
    await draw(true);
    return true;
  };
  const draw = async (force) => {
    const sigs = await loadSigs(force);
    const ids = Object.keys(sigs);
    list.replaceChildren(...(ids.length ? ids.map((id) => h('div.sig-row', h('b', names[id] || id), h('img', { src: sigs[id], alt: '' }),
      h('button.btn.danger.small', { type: 'button', onclick: async () => { if (await confirmBox(t('sig_remove_confirm', { u: names[id] || id }))) save(id, ''); } }, t('delete'))))
      : [h('small.muted', t('sig_none'))]));
  };
  const add = async () => {
    if (!who.value) return flash(who);
    if (!file.files[0]) return flash(file);
    let data;
    try { data = await sigData(file.files[0]); } catch { toast(t('sig_bad_file'), 'err'); return; }
    if (await save(who.value, data)) { file.value = ''; who.value = ''; }
  };
  draw(true);
  box.append(h('h4', t('sig_title')), h('small.muted', t('sig_help')), list,
    h('div.sig-add', who, file, h('button.btn.small', { type: 'button', onclick: add }, t('sig_save'))));
  return box;
}

/** A signature file → a small data URL: an SVG as it is, a photo made at most 600 px wide (PNG keeps transparency). */
function sigData(f) {
  const MAX = 45000;
  if (/svg/i.test(f.type) || /\.svg$/i.test(f.name)) {
    return f.text().then((txt) => {
      if (!/<svg[\s>]/i.test(txt) || /<script|\son\w+=/i.test(txt)) throw new Error('bad');
      const out = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(txt)));
      if (out.length > MAX) throw new Error('big');
      return out;
    });
  }
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = 600, out = '';
      do {
        const k = Math.min(1, side / img.width);
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/png');
        if (out.length > MAX) out = c.toDataURL('image/jpeg', 0.8);
        side = Math.round(side * 0.75);
      } while (out.length > MAX && side > 150);
      out.length > MAX ? fail(new Error('big')) : ok(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('bad')); };
    img.src = url;
  });
}

function fact(label, value) {
  return value === '' || value === null || value === undefined ? null : h('div', h('small.muted', label), h('div', h('bdi', value)));
}

/** The status; a waiting LPO with a question on it is with purchasing. */
const statusPill = (l, asked) => (asked && l.status === 'submitted' ? h('span.pill.low', t(l.created_by === Data.user.user_id ? 'rv_st_back' : 'rv_st_held')) : h('span', { class: 'pill ' + PILL[l.status] }, t('lpo_st_' + l.status)));

/** Does this user sign in Head Office only? Then MORO offers them «موافق» alone (the server refuses «إعتماد» too). */
const hoSign = () => !!(Data.user && Data.user.ho_sign);

/** Without the items the manager refused. */
const kept = (lines) => lines.filter((x) => x.rejected !== true);

function linesTable(lines) {
  const total = kept(lines).reduce((s, x) => s + Number(x.total || 0), 0);
  // the grand total also under the table: on a phone the table scrolls sideways
  return [h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('qty')), h('th', t('unit')), h('th', t('lpo_desc')), h('th', t('lpo_unit_price')), h('th', t('total')))),
    h('tbody', lines.map((x) => h('tr', { class: x.rejected === true ? 'rv-off' : '' }, h('td.num', fmtNum(x.qty)), h('td', x.unit), h('td.wrap', x.item_id ? h('bdi', x.description) : writtenName(x), x.rejected === true ? [' ', h('span.pill.low', t('rv_refused'))] : null), h('td.num', money(x.price)), h('td.num', money(x.total))))),
    h('tfoot', h('tr', h('td', { colspan: 4 }, h('b', t('total') + ' (QR)')), h('td.num', h('b', money(total))))))),
    h('div.grand-total', t('lpo_grand_total') + ': ', h('b.num', money(total) + ' QR'))];
}

function confirmBox(text) {
  return dialog((close) => [h('p', text), h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
    h('button.btn', { type: 'button', onclick: () => close(true) }, t('ok')))]);
}

/** The LPO as it will print, only to look at (from the review screen). */
async function sheetDialog(l, lines) {
  await loadSigs();
  await dialog((close) => [h('h3', t('lpo_preview')), h('div.lpo-preview-wrap', lpoSheet(l, lines, true)),
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('close')))]);
}

/** Prints the LPO on one A4 page. */
async function printLpo(l, lines) {
  const [ho] = await Promise.all([headOfficeSig(l), loadSigs()]);
  if (ho === null) return;
  const area = lpoSheet(l, lines, false, ho);
  area.id = 'print-area';
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  // the logo and the signature must be loaded before the print dialog opens
  imagesReady(area).then(() => window.print());
}


// ---------- sending an approved LPO to the supplier (WhatsApp / e-mail) as a PDF
let h2c = null;
function loadHtml2canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  if (!h2c) h2c = new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = 'js/vendor/html2canvas.min.js';
    sc.onload = () => ok(window.html2canvas);
    sc.onerror = () => { h2c = null; fail(new Error(t('lpo_pdf_failed'))); };
    document.head.append(sc);
  });
  return h2c;
}

/** One A4 page PDF holding a JPEG picture (fit to the page, top-aligned). */
function jpegPdf(jpeg, w, h) {
  const enc = new TextEncoder();
  const W = 595.28, H = 841.89;
  const k = Math.min(W / w, H / h);
  const dw = w * k, dh = h * k;
  const f = (n) => n.toFixed(2);
  const content = 'q ' + f(dw) + ' 0 0 ' + f(dh) + ' ' + f((W - dw) / 2) + ' ' + f(H - dh) + ' cm /Im0 Do Q';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    null];
  const parts = [enc.encode('%PDF-1.4\n')];
  let len = parts[0].length;
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(len);
    const chunk = o !== null ? [enc.encode((i + 1) + ' 0 obj\n' + o + '\nendobj\n')]
      : [enc.encode((i + 1) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + w + ' /Height ' + h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'), jpeg, enc.encode('\nendstream\nendobj\n')];
    chunk.forEach((c) => { parts.push(c); len += c.length; });
  });
  const xref = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + len + '\n%%EOF';
  parts.push(enc.encode(xref));
  return new Blob(parts, { type: 'application/pdf' });
}

/** The approved LPO as a PDF file, drawn from the same sheet that prints. */
async function lpoPdf(l, lines, ho) {
  const [html2canvas] = await Promise.all([loadHtml2canvas(), loadSigs()]);
  const sheet = lpoSheet(l, lines, false, ho);
  const box = h('div.lpo-pdf', sheet);
  document.body.append(box);
  try {
    await imagesReady(sheet);
    const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: '#ffffff', logging: false });
    const data = canvas.toDataURL('image/jpeg', 0.9);
    const bin = atob(data.slice(data.indexOf(',') + 1));
    const jpeg = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
    return new File([jpegPdf(jpeg, canvas.width, canvas.height)], 'LPO-' + l.lpo_no + '.pdf', { type: 'application/pdf' });
  } finally { box.remove(); }
}

function download(file) {
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** A Qatar number for wa.me: digits only, 974 added to an 8-digit local number. */
function waNumber(...phones) {
  for (const x of phones) {
    let d = String(x || '').replace(/\D/g, '').replace(/^00/, '');
    if (d.length === 8) d = '974' + d;
    if (d.length >= 10) return d;
  }
  return '';
}

/** The purchasing manager sends the approved LPO: a phone shares the PDF (WhatsApp, Gmail...);
    a computer downloads the PDF and opens the supplier's WhatsApp chat or a new e-mail to attach it to. */
async function sendLpo(l, lines) {
  const p = Data.parties.get(l.party_id) || {};
  const b = Data.boot || {};
  const company = String(b.lpo_company || '').split('\n').map((x) => x.trim()).filter(String)[0] || 'Al Aker Sweets';
  const total = lines.reduce((s, x) => s + Number(x.total || 0), 0);
  const subject = 'LPO ' + l.lpo_no + ' – ' + company;
  const text = 'Dear ' + (p.contact || p.name || 'Sir/Madam') + ',\n\nPlease find attached our purchase order L.P.O ' + l.lpo_no +
    ' dated ' + fmtDate(l.date) + (l.delivery_date ? ', delivery date ' + fmtDate(l.delivery_date) : '') + ', total ' + money(total) + ' QR.\n' +
    'Kindly mention the L.P.O number on the delivery note and the invoice.\n\nBest regards,\n' + ((Data.user || {}).display_name || '') + '\n' + company;
  const phone = waNumber(p.contact_phone, p.tel);
  const how = await dialog((close) => [
    h('h3', t('lpo_send_out') + ' – LPO ' + l.lpo_no),
    h('p', h('bdi', p.name || l.party_id)),
    h('p.muted', t('lpo_send_help_phone')),
    !phone ? h('small.muted', t('lpo_send_no_phone')) : null,
    !p.email ? h('div', h('small.muted', t('lpo_send_no_email'))) : null,
    // missing number or e-mail: straight to the supplier's card in «Materials & suppliers – Parties»
    (!phone || !p.email) && Data.can('nav.masters') && Data.can('tab.parties')
      ? h('div', h('button.btn.secondary.small', { type: 'button', onclick: () => close('party') }, t('lpo_send_fix_party'))) : null,
    h('div.actions',
      h('button.btn.secondary', { type: 'button', onclick: () => close('') }, t('close')),
      h('button.btn.secondary', { type: 'button', onclick: () => close('pdf') }, t('lpo_send_pdf')),
      h('button.btn', { type: 'button', onclick: () => close('mail') }, t('lpo_send_mail')),
      h('button.btn', { type: 'button', onclick: () => close('wa') }, t('lpo_send_wa')))]);
  if (!how) return;
  if (how === 'party') { (await import('./masters.js')).openParty(l.party_id); return; }
  const ho = await headOfficeSig(l);
  if (ho === null) return;
  toast(t('lpo_pdf_making'));
  let file;
  try { file = await lpoPdf(l, lines, ho); } catch (e) { toast(t('lpo_pdf_failed'), 'err'); return; }
  if (how === 'pdf') { download(file); return; }
  // two ways, the user picks (making the PDF takes a moment, so each needs a fresh press):
  //  - open the supplier's chat / a new e-mail to them with the intro text, the PDF downloaded to drop in it
  //    (a link can open a chat but never attach a file);
  //  - the device's share window with the PDF attached (pick WhatsApp / the mail app, then the supplier)
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const wa = how === 'wa';
  // for «سجل الأوامر»: that it was opened to be sent; whether the message left is not known here
  const note = (by) => { call('lpo.sent', { lpo_id: l.lpo_id, how: by }).catch(() => { /* the log misses it */ }); };
  const open = () => {
    note(how);
    download(file);
    if (wa) window.open((phone ? 'https://wa.me/' + phone : 'https://wa.me/') + '?text=' + encodeURIComponent(text), '_blank');
    else location.href = 'mailto:' + String(p.email || '').trim() + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(text);
    toast(t('lpo_send_attach', { f: file.name }), 'ok');
  };
  await dialog((close) => [
    h('h3', file.name),
    h('p', t('lpo_send_ready')),
    h('ul.muted', h('li', t(wa ? 'lpo_send_way_chat' : 'lpo_send_way_mail')), canShare ? h('li', t('lpo_send_way_share')) : null),
    h('div.actions',
      h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('close')),
      canShare ? h('button.btn.secondary', { type: 'button', onclick: () => {
        if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
        navigator.share({ files: [file], title: subject, text }).then(() => note('share')).catch(() => {});
        close();
      } }, t('lpo_send_share')) : null,
      h('button.btn', { type: 'button', onclick: () => { open(); close(); } }, t(wa ? 'lpo_send_open_chat' : 'lpo_send_open_mail')))]);
}

/** The LPO laid out like the company's paper form (a preview carries a "not approved" mark). ho: the signature Head Office gave for it. */
function lpoSheet(l, lines, draft, ho) {
  lines = kept(lines);
  const p = Data.parties.get(l.party_id) || {};
  const b = Data.boot || {};
  const total = lines.reduce((s, x) => s + Number(x.total || 0), 0);
  const company = String(b.lpo_company || '').split('\n').filter((x) => x.trim());
  const terms = String(b.lpo_terms || '').split('\n').map((x) => x.trim()).filter(String);
  const by = (Data.userNames || {})[l.decided_by] || '';
  return h('div.lpo-print', { dir: 'ltr', class: draft ? 'lpo-draft' : '' },
    draft ? h('div.lp-mark', 'DRAFT – NOT APPROVED') : null,
    h('div.lp-head',
      h('div.lp-left',
        h('div.lp-u', 'The following number must appear on all related', h('br'), 'correspondence, shipping papers and invoices:'),
        h('div.lp-b', 'L.P.O NUMBER: ' + l.lpo_no),
        h('div', h('span.lp-b', 'PR NUMBER: '), l.pr_no || ''),
        h('table.lp-to', h('tbody',
          h('tr', h('td', 'To:'), h('td.lp-b', p.name || '')),
          h('tr', h('td', 'Tel:'), h('td', p.tel || '')),
          h('tr', h('td', 'Fax:'), h('td', p.fax || '')),
          h('tr', h('td', 'e-mail:'), h('td', p.email || '')),
          h('tr', h('td', 'Contact:'), h('td', h('span.lp-b', p.contact || ''), h('span.lp-gap', p.contact_phone || '')))))),
      h('div.lp-logo', h('img', { src: 'icons/alaker-logo.svg', alt: '' })),
      h('div.lp-co', company.map((x, i) => h('div', { class: i === 0 ? 'lp-co-name' : '' }, x)))),
    h('table.lp-grid',
      h('colgroup', [7, 8, 27, 18, 20, 20].map((w) => h('col', { style: 'width:' + w + '%' }))),
      h('tbody',
        h('tr.lp-th', h('td', { colspan: 2 }, 'P.O.DATE'), h('td', 'REQUISITIONER'), h('td', 'Tender Item'), h('td.lp-small', 'If Non Tender Reason'), h('td', 'Delivery Date')),
        h('tr.lp-c', h('td', { colspan: 2 }, fmtDate(l.date)), h('td', l.requisitioner || ''), h('td', l.tender || ''), h('td', l.non_tender_reason || ''), h('td', fmtDate(l.delivery_date))),
        h('tr.lp-th', h('td', 'QTY'), h('td', 'UNIT'), h('td', { colspan: 2 }, 'DESCRIPTION'), h('td', 'UNIT PRICE'), h('td', 'TOTAL (QR)')),
        lines.map((x) => h('tr.lp-line', h('td.lp-ctr', fmtNum(x.qty)), h('td.lp-ctr', x.unit), h('td.lp-desc', { colspan: 2 }, x.description),
          h('td.lp-ctr', money(x.price)), h('td.lp-ctr', money(x.total)))))),
    h('div.lp-foot',
      h('div.lp-admin', h('div.lp-b', 'For Admin use only'), h('div.lp-b', 'Al Aker'),
        l.status === 'approved' ? h('div.lp-ok', 'Approved by ' + by + ' on ' + fmtDate(String(l.decided_at).slice(0, 10))) : null),
      h('table.lp-sum', h('tbody',
        h('tr', h('td.lp-b', 'SubTotal'), h('td.lp-box', money(total))),
        h('tr', h('td.lp-b', 'Total (QR)'), h('td.lp-box', money(total)))))),
    h('ol.lp-terms', terms.map((x) => h('li', x.replace(/^\d+[.)]\s*/, '')))),
    // the writer's signature always (previews too); the approver's once approved with «إعتماد»
    signBlock(true, l.created_by, l.decided_by, l.status === 'approved' && l.signed === true, '', l.sign_ref ? ho || '' : undefined));
}

