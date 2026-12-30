// Cash purchases (petty cash), a tab of the LPO screen: the purchasing officer writes the day's cash payments
// (shop materials, expenses, payments to suppliers), sends the sheet to the admin, and prints it once approved.
// The cash in hand is a running balance: what the admin hands over less every sent or approved sheet.
import { call } from '../api.js';
import { Outbox } from '../outbox.js';
import { Data } from '../data.js';
import { t, errText, fmtDateTime } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { field } from '../components.js';
import { loadSigs, signBlock, imagesReady } from '../sigs.js';
import { shrink, photoButton } from '../photos.js';

const STATUSES = ['submitted', 'draft', 'approved', 'settled', 'rejected'];
const PILL = { draft: 'out', submitted: 'soon', approved: 'in', settled: 'in', rejected: 'low' };
const isNum = (v) => v !== '' && v !== null && v !== undefined;
const idsOf = (v) => String(v || '').split(',').filter(Boolean);
const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const userName = (id) => (Data.userNames || {})[id] || '';
const SEEN_KEY = 'moro.cash_seen';

/** Sheets waiting for the admin, and this writer's sheets decided and not opened yet (the menu badge). */
export function badgeCount() {
  const b = Data.boot || {};
  let seen = '';
  try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* storage blocked */ }
  return (Number(b.cash_pending) || 0) + (b.cash_decided || []).filter((x) => String(x[2] || '') > seen).length;
}
function markSeen() {
  const last = (Data.boot && Data.boot.cash_decided || []).map((x) => String(x[2] || '')).sort().pop();
  if (last) try { localStorage.setItem(SEEN_KEY, last); } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent('moro:badge'));
}

/** "Al Madina for White napkin 1 box" – how the sheet has always read. */
// a time from the server: Qatar time without a zone, or a full date (a sheet cell turned into a date); never throws
const whenOf = (v) => {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? v : String(v) + '+03:00');
  return isNaN(d) ? String(v || '') : fmtDateTime(d);
};
const whoOf = (x) => (x.party_id ? (Data.parties.get(x.party_id) || {}).name || '' : x.payee || '');

let sentHook = null;
['moro:sent', 'moro:rejected'].forEach((ev) => window.addEventListener(ev, (e) => { if (sentHook) sentHook(e); }));

// the sheet being written is never lost: kept on the device at every change (and brought back when it opens
// again), and saved as a draft on the server when the user closes it, leaves the screen or hides the app
const WIP = () => 'moro.cash.wip.' + ((Data.user || {}).user_id || '');
const wipRead = () => { try { return JSON.parse(localStorage.getItem(WIP()) || 'null'); } catch { return null; } };
const wipClear = () => { try { localStorage.removeItem(WIP()); } catch { /* storage blocked */ } };
let leaveEditor = null;          // saves the open sheet as a draft (set while the editor is open)
let onHide = null;
/** Leaving the screen: the open sheet becomes a draft on the server. */
export function dispose() {
  if (leaveEditor) leaveEditor();
  if (onHide) { document.removeEventListener('visibilitychange', onHide); onHide = null; }
}

export async function render(root) {
  dispose();
  onHide = () => { if (document.visibilityState === 'hidden' && leaveEditor) leaveEditor(true); };
  document.addEventListener('visibilitychange', onHide);
  const canWrite = Data.can('cash.save');
  const canDecide = Data.can('cash.decide');
  const list = h('tbody', h('tr', h('td.empty', { colspan: 6 }, '…')));
  const detail = h('div');
  const balanceEl = h('b.num', '…');
  let filter = canDecide && Data.boot.cash_pending > 0 ? 'submitted' : '';
  let names = { payee: [], paid_by: [], requested_by: [] };
  let balance = 0;
  const tabs = h('div.tabs');
  const drawTabs = () => tabs.replaceChildren(...['', ...STATUSES].map((s) => h('button', { type: 'button', class: filter === s ? 'on' : '',
    onclick: () => { filter = s; drawTabs(); loadList(); } }, s ? t('lpo_st_' + s) : t('all'))));

  sentHook = (e) => { if (e.detail && e.detail.action === 'cash.decide') loadList(e.detail.payload.sheet_id); };
  async function loadList(openId) {
    let res;
    try { res = await call('cash.list', filter ? { status: filter } : {}); } catch (e) { toast(errText(e), 'err'); return; }
    names = res.names || names;
    Object.keys(names).forEach((k) => { names[k] = (names[k] || []).map(String); });
    balance = res.balance;
    balanceEl.textContent = money(balance) + ' QR';
    balanceEl.classList.toggle('qty-neg', balance < 0);
    list.replaceChildren(...(res.sheets.length ? res.sheets.map((s) => h('tr.click', { onclick: () => show(s.sheet_id) },
      h('td.num', s.sheet_id), h('td.num', fmtDate(s.date)), h('td.num', money(s.total)),
      h('td', h('span', { class: 'pill ' + PILL[s.status] }, t('lpo_st_' + s.status))), h('td', userName(s.created_by), s.edited_by ? h('small.cash-edited', { title: t('cash_edited_by') + ' ' + userName(s.edited_by) }, ' ✎ ' + userName(s.edited_by)) : null),
      h('td', h('button.btn.small', { type: 'button', onclick: (e) => { e.stopPropagation(); show(s.sheet_id); } }, t('view')))))
      : [h('tr', h('td.empty', { colspan: 6 }, t('cash_none')))]));
    if (openId) show(openId);
  }

  async function show(id) {
    if (leaveEditor) leaveEditor();
    let res;
    try { res = await call('cash.get', { sheet_id: id }); } catch (e) { toast(errText(e), 'err'); return; }
    const s = res.sheet;
    if (s.created_by === Data.user.user_id) markSeen();
    // a draft or rejected sheet opens for editing to whoever may write sheets (another writer's edit is marked with their name)
    if (canWrite && (s.status === 'draft' || s.status === 'rejected')) return editor(s, res.lines, res.balance);
    viewer(s, res.lines);
  }

  function viewer(s, lines) {
    // approve: «موافق» (no signature) or «إعتماد» (sign: the approver's signature prints on the sheet)
    const decide = async (approve, sign) => {
      let note = '';
      if (!approve) {
        note = await dialog((close) => {
          const why = trackFilled(h('textarea.input#cash-why', { rows: 3 }));
          return [h('h3', t('lpo_reject')), field(t('lpo_reject_why'), why),
            h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
              h('button.btn.danger', { type: 'button', onclick: () => (why.value.trim() ? close(why.value.trim()) : flash(why)) }, t('lpo_reject')))];
        });
        if (!note) return;
      }
      // lines the admin refuses while approving: each needs its reason
      const rejected_lines = [];
      if (approve) {
        for (const r of refuse) {
          if (!r.box.checked) continue;
          if (!r.why.value.trim()) { toast(t('err.reason_required'), 'err'); return flash(r.why); }
          rejected_lines.push({ line: r.line, note: r.why.value.trim() });
        }
        if (rejected_lines.length === lines.length) { toast(t('err.cash_all_rejected'), 'err'); return; }
      }
      try { await Outbox.add('cash.decide', { sheet_id: s.sheet_id, approve, note, rejected_lines, sign: approve && sign === true }, s.sheet_id); toast(t(approve ? 'cash_approved_msg' : 'lpo_rejected_msg'), 'ok'); }
      catch (e) { toast(errText(e), 'err'); return; }
      loadList(s.sheet_id);
    };
    const going = Outbox.queued('cash.decide').some((j) => j.payload.sheet_id === s.sheet_id);
    const deciding = canDecide && s.status === 'submitted';
    const refuse = [];
    const approvedTotal = s.status === 'approved' && s.approved_total !== '' ? Number(s.approved_total) : Number(s.total);
    const totalCell = h('b', money(approvedTotal));
    const totalCell2 = h('span', money(approvedTotal) + ' QR');
    const afterCell = h('span', s.opening === '' ? '' : money(Number(s.opening) - approvedTotal));
    // while deciding, the total leaves out the lines ticked "refuse"
    const retotal = () => {
      const off = new Set(refuse.filter((r) => r.box.checked).map((r) => String(r.line)));
      totalCell.textContent = money(lines.filter((x) => !off.has(String(x.line))).reduce((sum, x) => sum + Number(x.amount || 0), 0));
      totalCell2.textContent = totalCell.textContent + ' QR';
      if (s.opening !== '') afterCell.textContent = money(Number(s.opening) - Number(totalCell.textContent.replace(/,/g, '')));
    };
    // after buying: the actual amount beside the approved one (lines bought outside the request have no approved amount)
    const showActual = s.status === 'settled' || lines.some((x) => isNum(x.actual) || x.extra === true);
    const actualCell = (x) => x.status === 'rejected' ? h('td') : h('td.num', x.not_bought === true ? h('span.muted', t('cash_not_bought')) : isNum(x.actual) ? h('b', money(x.actual)) : '—',
      idsOf(x.photos).length ? [' ', photoButton(idsOf(x.photos))] : null);
    const lineRow = (x) => {
      const cells = [h('td.wrap', h('bdi', whoOf(x))), h('td', x.branch || ''), h('td.wrap', h('bdi', x.description),
        x.status === 'rejected' ? h('div.err-text.cash-refused', t('cash_line_refused') + ': ' + x.reject_note) : null),
        h('td.num', x.qty === '' || x.qty === undefined ? '' : fmtNum(x.qty)), h('td', x.uom || ''),
        h('td.num', x.status === 'rejected' ? h('s', money(x.amount)) : isNum(x.amount) ? money(x.amount) : h('span.muted', '+')),
        showActual ? actualCell(x) : null, h('td', x.paid_by)];
      let tr;
      if (deciding) {
        const why = h('input.input.cash-why', { placeholder: t('lpo_reject_why'), hidden: true });
        const box = h('input', { type: 'checkbox', onchange: () => { why.hidden = !box.checked; tr.classList.toggle('cash-off', box.checked); if (box.checked) why.focus(); retotal(); } });
        refuse.push({ line: x.line, box, why });
        cells.push(h('td', h('label.check', box, ' ', t('cash_refuse_line')), why));
      }
      tr = h('tr', { class: x.status === 'rejected' ? 'cash-off' : x.extra === true ? 'cash-extra' : '' }, cells);
      return tr;
    };
    detail.replaceChildren(h('div.card',
      h('h2', t('cash_sheet'), ' ', s.sheet_id, ' ', h('span', { class: 'pill ' + PILL[s.status] }, t('lpo_st_' + s.status))),
      h('div.lpo-facts',
        fact(t('date'), fmtDate(s.date)), fact(t('cash_on_hand'), s.opening === '' ? '' : money(s.opening)),
        fact(t('total'), money(s.total)), approvedTotal !== Number(s.total) ? fact(t('cash_approved_total'), h('b', money(approvedTotal))) : null,
        fact(t('cash_after'), s.opening === '' ? '' : afterCell),
        fact(t('note'), s.note),
        fact(t('lpo_written_by'), userName(s.created_by) + (s.submitted_at ? ' · ' + fmtDateTime(new Date(s.submitted_at + '+03:00')) : '')),
        s.decided_by ? fact(t(s.status === 'approved' ? 'lpo_approved_by' : 'lpo_rejected_by'),
          userName(s.decided_by) + ' · ' + fmtDateTime(new Date(s.decided_at + '+03:00'))) : null,
        s.decision_note ? fact(t('lpo_reject_why'), h('b.err-text', s.decision_note)) : null,
        s.edited_by ? fact(t('cash_edited_by'), h('b.cash-edited', '✎ ' + userName(s.edited_by) + (s.edited_at ? ' · ' + whenOf(s.edited_at) : ''))) : null,
        s.status === 'settled' ? fact(t('cash_actual'), h('b', money(s.settled_total))) : null,
        s.status === 'settled' ? fact(t('cash_diff'), h('b', money(approvedTotal - Number(s.settled_total || 0)))) : null,
        s.status === 'settled' ? fact(t('cash_settled_by'), userName(s.settled_by) + (s.settled_at ? ' · ' + whenOf(s.settled_at) : '')) : null,
        s.settle_note ? fact(t('note') + ' · ' + t('cash_settle'), s.settle_note) : null),
      s.status === 'approved' ? h('p.notice', t('cash_settle_pending')) : null,
      h('div.table-wrap', h('table.cash-zebra', h('thead', h('tr', h('th', t('cash_supplier')), h('th', t('cash_branch')), h('th', t('cash_item')), h('th', t('qty')), h('th', t('cash_uom')),
        h('th', t('cash_total_qar')), showActual ? h('th', t('cash_actual')) : null, h('th', t('cash_remarks')), deciding ? h('th', '') : null)),
        h('tbody', lines.map(lineRow)),
        h('tfoot', h('tr', h('td', { colspan: 5 }, h('b', t('total') + ' (QR)')), h('td.num', totalCell),
          showActual ? h('td.num', h('b', money(lines.reduce((sum, x) => sum + (Number(x.actual) || 0), 0)))) : null, h('td'), deciding ? h('td') : null)))),
      h('div.grand-total', t('lpo_grand_total') + ': ', h('b.num', totalCell2)),
      deciding ? h('small.muted', t('cash_refuse_help')) : null,
      h('div.form-actions',
        going ? h('span.pill.soon', t('sending')) : null,
        !going && canDecide && s.status === 'submitted' ? h('button.btn.secondary', { type: 'button', title: t('lpo_ok_nosign_help'), onclick: () => decide(true, false) }, t('lpo_ok_nosign')) : null,
        !going && canDecide && s.status === 'submitted' && !Data.user.ho_sign ? h('button.btn', { type: 'button', title: t('lpo_approve_sign_help'), onclick: () => decide(true, true) }, t('lpo_approve_sign')) : null,
        !going && canDecide && s.status === 'submitted' ? h('button.btn.danger', { type: 'button', onclick: () => decide(false) }, t('lpo_reject')) : null,
        s.status === 'approved' && canWrite ? h('button.btn', { type: 'button', onclick: () => settler(s, lines) }, t('cash_settle')) : null,
        s.status === 'approved' || s.status === 'settled' ? h('button.btn' + (s.status === 'approved' && canWrite ? '.secondary' : ''), { type: 'button', onclick: () => printSheet(s, lines) }, t('cash_print')) : null,
        h('button.btn.secondary', { type: 'button', onclick: () => detail.replaceChildren() }, t('close')))));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function editor(s, lines, before) {
    if (leaveEditor) leaveEditor();
    // what was being typed in this sheet (or a new one) and not saved by hand comes back
    let sheetId = s ? s.sheet_id : '';
    const wip = wipRead();
    let dirty = false, wDate = '', wNote = null;
    if (wip && (wip.sheet_id || '') === sheetId && Array.isArray(wip.lines) && wip.lines.length) {
      lines = wip.lines; wDate = wip.date || ''; wNote = wip.note; dirty = true;
      toast(t('cash_restored'), 'ok');
    }
    const suppliers = [...Data.parties.values()].filter((p) => p.kind === 'supplier' && p.active === true).sort((a, b) => a.name.localeCompare(b.name));
    const storeItems = Data.activeItems().filter((i) => Data.storeOf(i) !== 'FINAL').sort((a, b) => a.name.localeCompare(b.name));
    const itemByName = new Map(storeItems.map((i) => [i.name.trim().toLowerCase(), i]));
    const byName = new Map(suppliers.map((p) => [p.name.trim().toLowerCase(), p.party_id]));
    const lists = h('div', { hidden: true },
      h('datalist#cash-who', [...new Set([...suppliers.map((p) => p.name), ...names.payee])].map((n) => h('option', { value: n }))),
      h('datalist#cash-paid', names.paid_by.map((n) => h('option', { value: n }))),
      // the item description: picked from the stores' items (not the final products), or typed freely (petrol, a transfer…)
      h('datalist#cash-items', storeItems.map((i) => h('option', { value: i.name }, Data.nameOf(i) !== i.name ? Data.nameOf(i) : (i.unit || '')))),
      h('datalist#cash-req', names.requested_by.map((n) => h('option', { value: n }))),
      // branch: the factory, the house or a shop
      h('datalist#cash-branch', ['Factory', 'House', ...[...Data.parties.values()].filter((p) => p.kind === 'shop' && p.active === true).map((p) => p.name).sort()]
        .map((n) => h('option', { value: n }))),
      h('datalist#cash-uom', Data.unitOptions().map((o) => h('option', { value: o.value }))));
    const date = trackFilled(h('input.input#cash-date', { type: 'date', value: wDate || (s ? s.date : Data.todayIso()) }));
    const note = trackFilled(h('input.input#cash-note', { value: wNote !== null ? wNote : s ? s.note : '' }));
    const body = h('tbody');
    // on a computer, Enter moves to the next field of the line; on the line's last field, to the next line
    // (a new line is added after the last one)
    body.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.target.tagName !== 'INPUT') return;
      const row = rows.find((r) => r.tr.contains(e.target));
      if (!row) return;
      e.preventDefault();
      const fields = [row.who, row.branch, row.desc, row.qty, row.uom, row.amount, row.paid];
      const i = fields.indexOf(e.target);
      if (i >= 0 && i < fields.length - 1) { fields[i + 1].focus(); fields[i + 1].select(); return; }
      const next = rows[rows.indexOf(row) + 1];
      if (next) next.who.focus(); else addLine();
    });
    const totalEl = h('b.num', '0.00'), afterEl = h('b.num', '');
    const onHand = s ? before : balance;
    const rows = [];
    const recalc = () => {
      const tot = rows.reduce((sum, r) => sum + (Number(r.amount.value) || 0), 0);
      totalEl.textContent = money(tot);
      afterEl.textContent = money(onHand - tot);
      afterEl.classList.toggle('qty-neg', onHand - tot < 0);
    };

    // a line like the paper «Petty Cash Request Form»: supplier, branch, item, qty, UOM, total, remarks
    // (the type and «requested by» of older sheets are kept as they were)
    function addLine(x = {}) {
      const who = trackFilled(h('input.input.cash-who', { list: 'cash-who', placeholder: t('cash_who_hint'),
        value: x.party_id ? (Data.parties.get(x.party_id) || {}).name || '' : x.payee || '' }));
      const branch = trackFilled(h('input.input.cash-branch', { list: 'cash-branch', value: x.branch || '', placeholder: 'Factory' }));
      const desc = trackFilled(h('input.input.cash-desc', { list: 'cash-items', value: x.description || '', placeholder: t('cash_desc_hint') }));
      const qty = trackFilled(h('input.input.num.cash-qty', { type: 'number', min: 0, step: 'any', value: x.qty === undefined ? '' : x.qty }));
      const uom = trackFilled(h('input.input.cash-uom', { list: 'cash-uom', value: x.uom || '' }));
      const amount = trackFilled(h('input.input.num.cash-amount', { type: 'number', min: 0, step: 'any', value: x.amount === undefined ? '' : x.amount }));
      const paid = trackFilled(h('input.input.cash-paid', { list: 'cash-paid', value: x.paid_by || '' }));
      amount.addEventListener('input', recalc);
      const row = { who, branch, desc, qty, uom, amount, paid, kind: x.kind || 'material', req: x.requested_by || '', item_id: x.item_id || '' };
      // an item picked from the list is linked to it (its unit fills an empty UOM); typed text stays free
      desc.addEventListener('change', () => {
        const it = itemByName.get(desc.value.trim().toLowerCase());
        row.item_id = it ? it.item_id : '';
        if (it && !uom.value && it.unit) uom.value = it.unit;
      });
      // a remark typed once is offered again in the next lines
      paid.addEventListener('change', () => {
        const v = paid.value.trim(), dl = document.getElementById('cash-paid');
        if (v && dl && ![...dl.options].some((o) => o.value === v)) dl.append(h('option', { value: v }));
      });
      row.tr = h('tr', h('td', who), h('td', branch), h('td', desc), h('td', qty), h('td', uom), h('td', amount), h('td', paid),
        h('td', h('button.btn.small.secondary', { type: 'button', title: t('delete'), onclick: () => { rows.splice(rows.indexOf(row), 1); row.tr.remove(); recalc(); changed(); } }, '✕')));
      rows.push(row);
      body.append(row.tr);
      recalc();
      if (!x.description) who.focus();
    }

    const lineOf = (r) => ({ kind: r.kind, payee: r.who.value, item_id: r.item_id, description: r.desc.value, amount: r.amount.value,
      paid_by: r.paid.value, requested_by: r.req, branch: r.branch.value, qty: r.qty.value, uom: r.uom.value });
    const keep = () => {
      try { localStorage.setItem(WIP(), JSON.stringify({ sheet_id: sheetId, date: date.value, note: note.value, lines: rows.map(lineOf) })); }
      catch { /* storage blocked or full */ }
    };
    const changed = () => { dirty = true; keep(); };
    // a draft on the server, by itself: only complete lines (described, with an amount); the rest stays on the device
    const autoSave = async () => {
      if (!dirty || !date.value) return;
      const done = rows.filter((r) => r.desc.value.trim() && Number(r.amount.value) > 0 && !(r.kind === 'supplier' && !byName.get(r.who.value.trim().toLowerCase())));
      if (!done.length) return;
      const pl = payload(false);
      pl.lines = pl.lines.filter((x, i) => done.includes(rows[i]));
      dirty = false;
      try {
        const r = await call('cash.save', pl);
        sheetId = r.sheet_id;
        if (done.length === rows.length) wipClear(); else keep();
      } catch { dirty = true; }
    };
    leaveEditor = () => { autoSave(); };
    const payload = (submit) => ({
      sheet_id: sheetId || undefined, date: date.value, note: note.value, submit,
      lines: rows.map((r) => {
        const pid = byName.get(r.who.value.trim().toLowerCase()) || '';
        return { kind: r.kind, party_id: pid, payee: pid ? '' : r.who.value, item_id: r.item_id, description: r.desc.value,
                 amount: r.amount.value, paid_by: r.paid.value, requested_by: r.req, branch: r.branch.value, qty: r.qty.value, uom: r.uom.value };
      }),
    });
    const save = async (submit) => {
      if (!date.value) return flash(date);
      for (const r of rows) {
        if (r.kind === 'supplier' && !byName.get(r.who.value.trim().toLowerCase())) { toast(t('cash_need_supplier'), 'err'); return flash(r.who); }
        if (!r.desc.value.trim()) return flash(r.desc);
        if (!(Number(r.amount.value) > 0)) return flash(r.amount);
      }
      if (!rows.length) { toast(t('err.nothing_to_save'), 'err'); return; }
      if (submit && !(await confirmBox(t('cash_send_confirm', { total: totalEl.textContent })))) return;
      try {
        const r = await call('cash.save', payload(submit));
        sheetId = r.sheet_id; dirty = false; wipClear(); leaveEditor = null;
        toast(t(submit ? 'lpo_sent_msg' : 'saved'), 'ok');
        loadList(r.sheet_id);
      } catch (e) { toast(errText(e), 'err'); }
    };
    const remove = async () => {
      if (!(await confirmBox(t('lpo_delete_confirm')))) return;
      try { await call('cash.delete', { sheet_id: sheetId }); wipClear(); dirty = false; leaveEditor = null; toast(t('deleted'), 'ok'); detail.replaceChildren(); loadList(); }
      catch (e) { toast(errText(e), 'err'); }
    };

    detail.replaceChildren(h('div.card',
      h('h2', s ? t('cash_sheet') + ' ' + s.sheet_id : t('cash_new'), s ? [' ', h('span', { class: 'pill ' + PILL[s.status] }, t('lpo_st_' + s.status))] : null),
      s && s.decision_note ? h('p.err-text', t('lpo_rejected_by') + ' ' + userName(s.decided_by) + ': ' + s.decision_note) : null,
      // someone else's sheet: said plainly before any change; saving marks it with this user's name
      s && s.created_by && s.created_by !== Data.user.user_id ? h('p.notice.warn', '✎ ' + t('cash_other_writer', { w: userName(s.created_by) })) : null,
      s && s.edited_by ? h('p.muted', h('span.cash-edited', '✎ ' + t('cash_edited_by') + ' ' + userName(s.edited_by) + (s.edited_at ? ' · ' + whenOf(s.edited_at) : ''))) : null,
      h('div.lpo-form', field(t('date'), date), field(t('note'), note, { wide: true })),
      h('div.cash-sum', h('span', t('cash_on_hand') + ': ', h('b.num', money(onHand))), h('span', t('total') + ': ', totalEl), h('span', t('cash_after') + ': ', afterEl)),
      h('div.table-wrap', h('table.lpo-edit.cash-edit.cash-zebra', h('thead', h('tr', h('th', t('cash_supplier')), h('th', t('cash_branch')), h('th', t('cash_item')),
        h('th', t('qty')), h('th', t('cash_uom')), h('th', t('cash_total_qar')), h('th', t('cash_remarks')), h('th', ''))), body)),
      h('div', h('button.btn.secondary', { type: 'button', onclick: () => addLine() }, '+ ' + t('lpo_add_line'))),
      h('small.muted', t('cash_help')), h('div', h('small.muted', '💾 ' + t('cash_autosave'))),
      lists,
      h('div.form-actions',
        h('button.btn.secondary', { type: 'button', onclick: () => save(false) }, t('lpo_save_draft')),
        h('button.btn', { type: 'button', onclick: () => save(true) }, t('lpo_send')),
        s && (s.created_by === Data.user.user_id || canDecide) ? h('button.btn.danger', { type: 'button', onclick: remove }, t('delete')) : null,
        // closing keeps what was written: saved as a draft
        h('button.btn.secondary', { type: 'button', onclick: async () => { const f = leaveEditor; leaveEditor = null; detail.replaceChildren(); if (f) { await f(); loadList(); } } }, t('close')))));
    detail.firstChild.addEventListener('input', changed);
    detail.firstChild.addEventListener('change', changed);
    if (lines && lines.length) lines.forEach((x) => addLine(x)); else addLine();
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // after buying: what was really paid per approved line (or «not bought»), with the invoice photo, and what was
  // bought outside the request; kept as it is typed (Save), then the sheet is closed (only the actual leaves the cash)
  function settler(s, lines) {
    if (leaveEditor) leaveEditor();
    const approvedTotal = s.approved_total !== '' && s.approved_total !== undefined ? Number(s.approved_total) : Number(s.total);
    const actualEl = h('b.num'), diffEl = h('b.num');
    const rows = [], extras = [];
    const recalc = () => {
      const tot = rows.concat(extras).reduce((sum, r) => sum + (r.nb && r.nb.checked ? 0 : Number(r.actual.value) || 0), 0);
      actualEl.textContent = money(tot);
      diffEl.textContent = money(approvedTotal - tot);
      diffEl.classList.toggle('qty-neg', approvedTotal - tot < 0);
    };
    // the invoice photo(s) of a line: kept ones and new ones (made small on the phone)
    const picker = (ids) => {
      const p = { kept: ids.slice(), added: [] };
      const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
      const view = h('span');
      const draw = () => view.replaceChildren(photoButton(p.kept, p.added) || '');
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0]; file.value = '';
        if (!f) return;
        try { p.added.push(await shrink(f)); draw(); } catch { toast(t('err.photo_invalid'), 'err'); }
      });
      p.el = h('span.cash-pics', h('button.btn.small.secondary', { type: 'button', onclick: () => { if (p.kept.length + p.added.length < 3) file.click(); } }, t('cash_invoice')), ' ', view, file);
      draw();
      return p;
    };
    const body = h('tbody', lines.filter((x) => x.extra !== true).map((x) => {
      if (x.status === 'rejected') return h('tr.cash-off', h('td.wrap', h('bdi', whoOf(x))), h('td.wrap', h('bdi', x.description), h('div.err-text.cash-refused', t('cash_line_refused') + ': ' + x.reject_note)),
        h('td.num', isNum(x.qty) ? fmtNum(x.qty) : ''), h('td', x.uom || ''), h('td.num', h('s', money(x.amount))), h('td'), h('td'), h('td'));
      // the approved amount is offered: only what differs is typed
      const actual = trackFilled(h('input.input.num.cash-actual', { type: 'number', min: 0, step: 'any', value: isNum(x.actual) ? x.actual : x.amount }));
      const nb = h('input', { type: 'checkbox', checked: x.not_bought === true });
      const pics = picker(idsOf(x.photos));
      const r = { line: x.line, actual, nb, pics };
      const sync = () => { actual.disabled = nb.checked; r.tr.classList.toggle('cash-off', nb.checked); recalc(); };
      nb.addEventListener('change', sync);
      actual.addEventListener('input', recalc);
      r.tr = h('tr', h('td.wrap', h('bdi', whoOf(x))), h('td.wrap', h('bdi', x.description)), h('td.num', isNum(x.qty) ? fmtNum(x.qty) : ''), h('td', x.uom || ''),
        h('td.num', money(x.amount)), h('td', actual), h('td', h('label.check', nb, ' ', t('cash_not_bought'))), h('td', pics.el));
      rows.push(r);
      if (nb.checked) actual.disabled = true, r.tr.classList.add('cash-off');
      return r.tr;
    }));
    const suppliers = [...Data.parties.values()].filter((p) => p.kind === 'supplier' && p.active === true);
    const byName = new Map(suppliers.map((p) => [p.name.trim().toLowerCase(), p.party_id]));
    const extraBody = h('tbody');
    const addExtra = (x = {}) => {
      const who = trackFilled(h('input.input.cash-who', { list: 'cash-who', placeholder: t('cash_who_hint'), value: whoOf(x) }));
      const desc = trackFilled(h('input.input.cash-desc', { value: x.description || '' }));
      const qty = trackFilled(h('input.input.num.cash-qty', { type: 'number', min: 0, step: 'any', value: isNum(x.qty) ? x.qty : '' }));
      const uom = trackFilled(h('input.input.cash-uom', { list: 'cash-uom', value: x.uom || '' }));
      const actual = trackFilled(h('input.input.num.cash-actual', { type: 'number', min: 0, step: 'any', value: isNum(x.actual) ? x.actual : '' }));
      const paid = trackFilled(h('input.input.cash-paid', { value: x.paid_by || '' }));
      const pics = picker(idsOf(x.photos));
      const r = { who, desc, qty, uom, actual, paid, pics, branch: x.branch || '' };
      actual.addEventListener('input', recalc);
      r.tr = h('tr.cash-extra', h('td', who), h('td', desc), h('td', qty), h('td', uom), h('td.muted', '+'), h('td', actual), h('td', paid), h('td', pics.el,
        h('button.btn.small.secondary', { type: 'button', title: t('delete'), onclick: () => { extras.splice(extras.indexOf(r), 1); r.tr.remove(); recalc(); } }, '✕')));
      extras.push(r); extraBody.append(r.tr); recalc();
      if (!x.description) who.focus();
    };
    const note = trackFilled(h('input.input#cash-settle-note', { value: s.settle_note || '' }));
    const payload = (close) => ({
      sheet_id: s.sheet_id, close, note: note.value,
      lines: rows.map((r) => ({ line: r.line, actual: r.actual.value, not_bought: r.nb.checked, photos: r.pics.kept, new_photos: r.pics.added })),
      extra: extras.map((r) => {
        const pid = byName.get(r.who.value.trim().toLowerCase()) || '';
        return { party_id: pid, payee: pid ? '' : r.who.value, branch: r.branch, description: r.desc.value, qty: r.qty.value, uom: r.uom.value,
          actual: r.actual.value, paid_by: r.paid.value, photos: r.pics.kept, new_photos: r.pics.added };
      }),
    });
    const go = async (close) => {
      for (const r of rows) if (close && !r.nb.checked && r.actual.value === '') { toast(t('err.cash_actual_required'), 'err'); return flash(r.actual); }
      for (const r of extras) {
        if (!r.desc.value.trim()) return flash(r.desc);
        if (!(Number(r.actual.value) > 0)) return flash(r.actual);
      }
      if (close && !(await confirmBox(t('cash_settle_confirm', { actual: actualEl.textContent, diff: diffEl.textContent })))) return;
      try { await call('cash.settle', payload(close)); toast(t('saved'), 'ok'); loadList(s.sheet_id); }
      catch (e) { toast(errText(e), 'err'); }
    };
    detail.replaceChildren(h('div.card',
      h('h2', t('cash_settle'), ' · ', t('cash_sheet'), ' ', s.sheet_id),
      h('small.muted', t('cash_settle_help')),
      h('div.cash-sum', h('span', t('cash_approved_col') + ': ', h('b.num', money(approvedTotal))), h('span', t('cash_actual') + ': ', actualEl), h('span', t('cash_diff') + ': ', diffEl)),
      h('div.table-wrap', h('table.lpo-edit.cash-edit.cash-settle.cash-zebra', h('thead', h('tr', h('th', t('cash_supplier')), h('th', t('cash_item')), h('th', t('qty')), h('th', t('cash_uom')),
        h('th', t('cash_approved_col')), h('th', t('cash_actual')), h('th', ''), h('th', ''))), body)),
      h('h3', t('cash_extra_lines')),
      h('div.table-wrap', h('table.lpo-edit.cash-edit.cash-settle.cash-zebra', h('thead', h('tr', h('th', t('cash_supplier')), h('th', t('cash_item')), h('th', t('qty')), h('th', t('cash_uom')),
        h('th', ''), h('th', t('cash_actual')), h('th', t('cash_remarks')), h('th', ''))), extraBody)),
      h('div', h('button.btn.secondary', { type: 'button', onclick: () => addExtra() }, '+ ' + t('cash_add_extra'))),
      h('div.lpo-form', field(t('note'), note, { wide: true })),
      h('div', { hidden: true }, h('datalist#cash-who', [...new Set([...suppliers.map((p) => p.name), ...names.payee])].map((n) => h('option', { value: n }))),
        h('datalist#cash-uom', Data.unitOptions().map((o) => h('option', { value: o.value })))),
      h('div.form-actions',
        h('button.btn.secondary', { type: 'button', onclick: () => go(false) }, t('cash_settle_save')),
        h('button.btn', { type: 'button', onclick: () => go(true) }, t('cash_settle_close')),
        h('button.btn.secondary', { type: 'button', onclick: () => viewer(s, lines) }, t('close')))));
    lines.filter((x) => x.extra === true).forEach((x) => addExtra(x));
    recalc();
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // the cash history: every hand-over and every sheet, with the balance after each
  async function ledger() {
    let res;
    try { res = await call('cash.ledger', {}); } catch (e) { toast(errText(e), 'err'); return; }
    await dialog((close) => [h('h3', t('cash_ledger')),
      h('div', t('cash_balance') + ': ', h('b.num', money(res.balance) + ' QR')),
      h('div.table-wrap.cash-ledger', h('table', h('thead', h('tr', h('th', t('date')), h('th', t('cash_movement')), h('th', t('cash_amount')), h('th', t('cash_balance')), h('th', t('entered_by')))),
        h('tbody', res.rows.length ? res.rows.map((r) => h('tr',
          h('td.num', fmtDate(r.date)),
          h('td.wrap', r.kind === 'float' ? t(r.amount > 0 ? 'cash_l_float' : 'cash_l_back') : t('cash_sheet') + ' ' + r.ref + ' · ' + t('lpo_st_' + r.status), r.note ? h('small.muted', ' · ' + r.note) : null),
          h('td.num', { class: r.amount < 0 ? 'qty-neg' : 'qty-pos' }, (r.amount > 0 ? '+' : '') + money(r.amount)),
          h('td.num', h('b', money(r.balance))), h('td', userName(r.by)))) : [h('tr', h('td.empty', { colspan: 5 }, t('no_rows')))]))),
      h('div.actions', h('button.btn', { type: 'button', onclick: () => close() }, t('close')))]);
  }

  // admin: cash handed over to the purchasing officer (a negative amount takes cash back)
  async function handOver() {
    const r = await dialog((close) => {
      const date = trackFilled(h('input.input#cf-date', { type: 'date', value: Data.todayIso() }));
      const amount = trackFilled(h('input.input.num#cf-amount', { type: 'number', step: 'any' }));
      const note = trackFilled(h('input.input#cf-note'));
      const ok = () => { if (!date.value) return flash(date); if (!Number(amount.value)) return flash(amount); close({ date: date.value, amount: amount.value, note: note.value }); };
      return [h('h3', t('cash_hand_over')), h('small.muted', t('cash_hand_over_help')), field(t('date'), date), field(t('cash_amount'), amount), field(t('note'), note),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!r) return;
    try { const res = await call('cash.float', r); toast(t('saved') + ' · ' + t('cash_balance') + ' ' + money(res.balance), 'ok'); loadList(); }
    catch (e) { toast(errText(e), 'err'); }
  }

  drawTabs();
  root.replaceChildren(h('div.card',
    h('div.cash-head', h('h2', t('cash_purchases')),
      h('button.btn.secondary.cash-bal', { type: 'button', title: t('cash_ledger'), onclick: ledger }, t('cash_balance') + ': ', balanceEl, ' ›')),
    h('div.form-actions', tabs, h('div.spacer'),
      canWrite ? h('button.btn', { type: 'button', onclick: () => { try { editor(null, [], balance); } catch (e) { toast(String(e && e.message || e), 'err'); } } }, '+ ' + t('cash_new')) : null,
      Data.can('cash.float') ? h('button.btn.secondary', { type: 'button', onclick: handOver }, t('cash_hand_over')) : null)),
    // the open sheet (new, edited or viewed) above the list
    detail,
    h('div.card', h('div.table-wrap', h('table.cash-zebra', h('thead', h('tr', h('th', 'ID'), h('th', t('date')), h('th', t('total') + ' (QR)'), h('th', ''), h('th', t('lpo_written_by')), h('th', ''))), list))));
  await loadList();
  if (!canDecide) markSeen();
  // a new sheet left half written comes back open
  const w = wipRead();
  if (canWrite && w && !w.sheet_id && Array.isArray(w.lines) && w.lines.length) editor(null, [], balance);
}

function fact(label, value) {
  return value === '' || value === null || value === undefined ? null : h('div', h('small.muted', label), h('div', h('bdi', value)));
}

function confirmBox(text) {
  return dialog((close) => [h('p', text), h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
    h('button.btn', { type: 'button', onclick: () => close(true) }, t('ok')))]);
}

/** The approved sheet on A4, like the paper «Petty Cash Request Form - Procurement Purchase». */
async function printSheet(s, lines) {
  await loadSigs();
  const d = String(s.date);
  const opening = s.opening === '' ? 0 : Number(s.opening);
  const approved = s.approved_total !== '' && s.approved_total !== undefined ? Number(s.approved_total) : Number(s.total);
  // a settled sheet: the actual amount beside the approved one, and the difference that went back to the cash
  const settled = s.status === 'settled';
  const actualTotal = Number(s.settled_total) || 0;
  const cols = settled ? 8 : 7;
  // a blank row between suppliers, like the paper form
  const rows = [];
  lines.forEach((x, i) => {
    if (i && whoOf(x).trim().toLowerCase() !== whoOf(lines[i - 1]).trim().toLowerCase()) rows.push(h('tr.cp-gap', Array.from({ length: cols }, () => h('td'))));
    const off = x.status === 'rejected';
    rows.push(h('tr', { class: off ? 'cp-off' : '' },
      h('td', whoOf(x)), h('td', x.branch || ''),
      h('td', x.description, off ? h('div.cp-note', 'NOT APPROVED: ' + x.reject_note) : null),
      h('td.cp-ctr', x.qty === '' || x.qty === undefined ? '' : fmtNum(x.qty)), h('td.cp-ctr', x.uom || ''),
      h('td.cp-ctr', off ? h('s', money(x.amount)) : isNum(x.amount) ? money(x.amount) : 'EXTRA'),
      settled ? h('td.cp-ctr', off ? '' : x.not_bought === true ? 'NOT BOUGHT' : isNum(x.actual) ? money(x.actual) : '') : null,
      h('td', x.paid_by || '')));
  });
  const area = h('div#print-area.lpo-print.cash-print', { dir: 'ltr' },
    h('div.cp-logo', h('img', { src: 'icons/alaker-logo.svg', alt: '' })),
    h('div.cp-title', 'Petty Cash Request Form - Procurement Purchase'),
    h('div.cp-meta', h('b', 'Request Date : ' + d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4)), h('b', 'Request :  Factory / Branch')),
    h('table.cp-grid',
      h('colgroup', (settled ? [14, 9, 30, 6, 8, 10, 10, 13] : [15, 10, 36, 7, 9, 10, 13]).map((w) => h('col', { style: 'width:' + w + '%' }))),
      h('thead', h('tr.cp-th', (settled ? ['Supplier Name', 'Branch', 'Item Description', 'Qty', 'UOM', 'Approved QAR', 'Actual QAR', 'Remarks']
        : ['Supplier Name', 'Branch', 'Item Description', 'Qty', 'UOM', 'Total QAR', 'Remarks']).map((c) => h('th', c)))),
      h('tbody', rows)),
    h('table.cp-sum', h('tbody',
      h('tr', h('td', 'Total  Amount QAR'), h('td.cp-box', fmtNum(approved))),
      h('tr', h('td', 'Cash on hand'), h('td.cp-box', fmtNum(opening))),
      h('tr', h('td', 'Required Amount QAR'), h('td.cp-box', fmtNum(approved - opening))),
      settled ? h('tr', h('td', 'Actual Spent QAR'), h('td.cp-box', fmtNum(actualTotal))) : null,
      settled ? h('tr', h('td', 'Difference (back to cash) QAR'), h('td.cp-box', fmtNum(approved - actualTotal))) : null)),
    settled && s.settle_note ? h('div.cp-foot-note', s.settle_note) : null,
    s.note ? h('div.cp-foot-note', s.note) : null,
    signBlock(true, s.submitted_by || s.edited_by || s.created_by, s.decided_by, s.signed === true, 'Procurement Manager'));
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  // the logo and the signatures must be loaded before the print dialog opens
  imagesReady(area).then(() => window.print());
}
