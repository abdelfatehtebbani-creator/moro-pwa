// Department issues – an issue slip with several lines, posted together (MORO v13 frmIssue).
// Enter: department → item → quantity → adds the line and returns to item; Enter on an empty item
// moves to "Post"; Enter there posts. The slip number D-MMDD-NNN is given by the server.
import { call } from '../api.js';
import { Data } from '../data.js';
import { MovStore } from '../movstore.js';
import { Outbox } from '../outbox.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, fmtMoveQty, trackFilled, dialog } from '../ui.js';
import { combo, field, storePicker, storePill, doublePress, newId, recordFilters, enteredBy, completeItem } from '../components.js';

let cleanup = null;

export async function render(root) {
  if (cleanup) cleanup();
  let lines = [];          // {item_id, qty, unit, category}
  let editIndex = -1;

  if (!Data.myStores('issue').length) { root.replaceChildren(h('div.card.no-store', t('no_store'))); return; }
  document.body.classList.remove('dept-return');
  const zone = storePicker(() => { item.clear(); info.textContent = ''; loadRecords(); item.input.focus(); }, 'issue');
  // "Disposal" (damaged / expired stock thrown away) is chosen like a department and needs a reason
  const DISPOSAL = '__DISPOSAL__';
  const deptOpts = () => (Data.can('kind.DISPOSAL') ? [{ value: DISPOSAL, label: '⚠ ' + t('disposal') }] : []).concat([...Data.parties.values()]
    .filter((p) => ['section', 'shop', 'affiliate'].includes(p.kind) && p.active === true && (isReturn.checked || directOk(p)))
    .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.party_id, label: p.name })));
  const reason = trackFilled(h('input.input#i-reason', { placeholder: t('disposal_reason') }));
  const reasonField = h('div.field.wide', { hidden: true }, h('label', { for: 'i-reason' }, t('disposal_reason')), reason);
  const itemOpts = () => Data.activeItems().filter((i) => Data.storeOf(i) === zone.value)
    .sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: fmtNum(Data.qty(i.item_id)) + ' ' + i.unit }));

  // direct issuing may be closed (all or some departments and shops): they then ask through their requests
  function directOk(p) {
    const s = Data.settings || {};
    const mode = s.issue_direct || 'all';
    if (p.kind === 'affiliate' || mode === 'all') return true;
    return mode === 'chosen' && String(s.issue_direct_list || '').split(',').includes(p.party_id);
  }
  const dept = combo({ id: 'i-dept', options: deptOpts, onPick: (v) => { reasonField.hidden = v !== DISPOSAL; } });
  // a raw material coming back from a department: the same slip, the stock goes up (like a return to the supplier when receiving)
  const isReturn = h('input#i-return', { type: 'checkbox' });
  const returnBox = Data.can('kind.DEPT_RETURN') ? h('label.check.ret-box', isReturn, ' ', h('b', t('dept_return_box'))) : null;
  isReturn.addEventListener('change', () => {
    document.body.classList.toggle('dept-return', isReturn.checked);
    postBtn.textContent = isReturn.checked ? t('dept_return_post') : t('post_slip');
    postBtn.hidden = isReturn.checked ? false : !Data.can('kind.ISSUE');
  });
  const date = trackFilled(h('input.input#i-date', { type: 'date', value: Data.todayIso() }));
  // a raw material still to complete is completed (its generic material and unit weight) before it is issued
  const item = combo({ id: 'i-item', options: itemOpts, placeholder: t('lookup_hint'), onPick: async (v, o) => {
    if (v && !(await completeItem(v, { call, dialog, toast, errText }))) { item.clear(); item.input.focus(); return; }
    showItem(v, o); } });
  const qty = trackFilled(h('input.input.num#i-qty', { type: 'number', step: 'any', min: 0, inputmode: 'decimal' }));
  const info = h('p.item-info', '');
  const unitSel = h('select.input#i-unit');
  const unitField = h('div.field', { hidden: true }, h('label', { for: 'i-unit' }, t('unit')), unitSel);
  const conv = h('p.conv-info', { hidden: true });
  const showConv = () => {
    const it = Data.items.get(item.value);
    const f = it ? Data.factorOf(it, unitSel.value) : null;
    const q = Number(qty.value) || 0;
    conv.hidden = !(it && f && f !== 1 && q);
    if (!conv.hidden) conv.replaceChildren(t('taken_from_stock'), ' ', h('bdi', fmtNum(Math.round(q * f * 1e6) / 1e6) + ' ' + it.unit));
  };
  qty.addEventListener('input', showConv);
  unitSel.addEventListener('change', showConv);
  const addBtn = h('button.btn#i-add', { type: 'button', onclick: addLine }, t('add_line'));
  const postBtn = h('button.btn.save-btn#i-post', { type: 'button', hidden: !Data.can('kind.ISSUE'), onclick: post }, t('post_slip'));
  const clearBtn = h('button.btn.secondary', { type: 'button', onclick: clearSlip }, t('new_slip'));
  const status = h('p.form-status', '');
  const lineBody = h('tbody');
  const count = h('span.muted', '');

  function showItem(id) {
    const it = Data.items.get(id);
    const units = it ? Data.unitsOf(it) : [];
    unitSel.replaceChildren(...units.map((u) => h('option', { value: u }, u)));
    unitField.hidden = units.length < 2;
    // the storekeeper's display unit (chosen in the item form)
    if (it && it.store_unit && units.includes(String(it.store_unit).toUpperCase())) unitSel.value = String(it.store_unit).toUpperCase();
    showConv();
    if (!it) { info.textContent = ''; return; }
    const q = Data.qty(id);
    const low = Number(it.min_stock) > 0 && q <= Number(it.min_stock);
    // expired stock: shown apart from the balance, and not issued until the date is corrected or the disposal recorded
    const ex = Data.expiredOf(id);
    info.className = 'item-info' + (low || ex ? ' low' : '');
    info.textContent = t('available') + ': ' + fmtNum(q) + ' ' + it.unit + (Number(it.min_stock) > 0 ? '   |   ' + t('min_stock') + ': ' + fmtNum(it.min_stock) : '') +
      (Data.packsOf(it).length ? '   |   ' + Data.packsText(it) : '') +
      (ex ? '\n⚠ ' + t('expired_held', { n: fmtNum(ex.qty) + ' ' + it.unit, d: fmtDate(ex.expiry) }) : '');
  }

  function drawLines() {
    lineBody.replaceChildren(...(lines.length ? lines.map((l, i) => {
      const it = Data.items.get(l.item_id);
      return h('tr.click', { class: i === editIndex ? 'selected' : '', onclick: () => pickLine(i) },
        h('td.num', i + 1), h('td.wrap', h('bdi', Data.nameOf(it))), h('td', storePill(Data.storeOf(it))),
        h('td.num', fmtNum(l.qty) + ' ' + l.unit + (l.unit !== it.unit ? ' (' + fmtNum(Math.round(l.qty * (Data.factorOf(it, l.unit) || 1) * 1e6) / 1e6) + ' ' + it.unit + ')' : '')),
        h('td', h('button.link', { type: 'button', onclick: (e) => { e.stopPropagation(); removeLine(i, e.currentTarget); } }, t('delete'))));
    }).reverse() : [h('tr', h('td.empty', { colspan: 5 }, t('no_lines')))]));   // newest line on top
    count.textContent = t('lines_count', { n: lines.length });
    dept.input.disabled = lines.length > 0;      // department fixed while the slip has lines (v13)
    // the store may change within a slip: it stays one slip with one number
  }

  function addLine() {
    const bad = [];
    if (!dept.value) bad.push(dept.input);
    if (!date.value) bad.push(date);
    if (!item.value) bad.push(item.input);
    if (!(Number(qty.value) > 0)) bad.push(qty);
    if (bad.length) { bad.forEach((b) => flash(b)); bad[0].focus(); status.textContent = t('fill_highlighted'); status.className = 'form-status err'; return; }
    const it = Data.items.get(item.value);
    const line = { item_id: it.item_id, qty: Number(qty.value), unit: unitField.hidden ? it.unit : unitSel.value, store: Data.storeOf(it) };
    if (editIndex >= 0) lines[editIndex] = line; else lines.push(line);
    editIndex = -1;
    addBtn.textContent = t('add_line');
    item.clear(); qty.value = ''; qty.dispatchEvent(new Event('change')); info.textContent = ''; unitField.hidden = true; conv.hidden = true;
    status.textContent = t('dont_forget_post'); status.className = 'form-status warn';
    drawLines();
    item.input.focus();
  }

  function pickLine(i) {
    editIndex = i;
    const l = lines[i];
    if (l.store && l.store !== zone.value) zone.set(l.store, true);     // the line's own store, quietly
    item.set(l.item_id); qty.value = String(l.qty); qty.dispatchEvent(new Event('change'));
    if (!unitField.hidden) { unitSel.value = l.unit; showConv(); }
    addBtn.textContent = t('update_line');
    drawLines();
    qty.focus();
  }

  function removeLine(i, btn) {
    if (!doublePress('line-' + i)) { flash(btn); status.textContent = t('press_again_delete'); status.className = 'form-status warn'; return; }
    lines.splice(i, 1);
    editIndex = -1;
    addBtn.textContent = t('add_line');
    drawLines();
  }

  async function post() {
    if (!lines.length) { flash(item.input); status.textContent = t('no_lines'); status.className = 'form-status warn'; item.input.focus(); return; }
    if (!dept.value) { flash(dept.input); dept.input.disabled = false; dept.input.focus(); return; }
    const dispose = dept.value === DISPOSAL;
    const back = isReturn.checked;
    if (back && dispose) { flash(dept.input); dept.input.focus(); return; }
    if (dispose && !reason.value.trim()) { flash(reason); reason.focus(); return; }
    const movements = lines.map((l) => (dispose
      ? { client_id: newId(), kind: 'DISPOSAL', date: date.value, party_id: '', item_id: l.item_id, qty: l.qty, unit: l.unit, purpose: reason.value.trim() }
      : { client_id: newId(), kind: back ? 'DEPT_RETURN' : 'ISSUE', date: date.value, party_id: dept.value, item_id: l.item_id, qty: l.qty, unit: l.unit }));
    const deptName = dispose ? t('disposal') : (back ? t('kind_DEPT_RETURN') + ': ' : '') + Data.parties.get(dept.value).name;
    if (back) { isReturn.checked = false; isReturn.dispatchEvent(new Event('change')); }
    reason.value = ''; reasonField.hidden = true;
    const n = lines.length;
    lines = []; editIndex = -1;          // cleared before the await: a second Enter finds nothing to post
    drawLines();
    dept.input.disabled = false; dept.clear();
    await Outbox.add('movements.save', { movements }, deptName);
    status.textContent = t('posted_lines', { n }); status.className = 'form-status ok';
    loadRecords();
    dept.input.focus();
  }

  function clearSlip() {
    if (lines.length && !doublePress('clear-slip')) { flash(clearBtn); status.textContent = t('press_again_clear'); status.className = 'form-status warn'; return; }
    lines = []; editIndex = -1; drawLines(); dept.input.disabled = false; dept.clear(); item.clear(); qty.value = '';
    status.textContent = ''; dept.input.focus();
  }

  // keyboard: department → item → qty → add; Enter on an empty item with lines → Post
  dept.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    if (!dept.value) { flash(dept.input); return; }
    item.input.focus();
  });
  item.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    if (e.shiftKey) { if (!dept.input.disabled) dept.input.focus(); return; }
    if (!item.input.value.trim()) { if (lines.length) postBtn.focus(); else flash(item.input); return; }
    if (!item.value) { flash(item.input); return; }
    qty.focus();
  });
  qty.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return; e.preventDefault();
    if (e.shiftKey) { item.input.focus(); return; }
    addLine();
  });

  // ---------- recent issues
  const search = trackFilled(h('input.input#i-search', { type: 'search', placeholder: t('search_records') }));
  const recBody = h('tbody');
  let records = [];
  const filters = recordFilters(() => fillRecords(), zone);
  // where an issue came from: a department's request, a shop order, or typed directly in this screen
  const srcOf = (m) => (m.kind !== 'ISSUE' ? '' : /^Request /.test(m.purpose || '') ? 'request' : /^Shop order /.test(m.purpose || '') ? 'shop' : 'direct');
  const srcSel = h('select.input.src-sel#i-src', ['', 'direct', 'request', 'shop'].map((k) => h('option', { value: k }, t(k ? 'isrc_' + k : 'isrc_all'))));
  srcSel.addEventListener('change', () => fillRecords());
  const fillRecords = () => {
    const q = search.value.trim().toLowerCase();
    const rows = records.filter((m) => {
      if (!filters.test(m)) return false;
      if (srcSel.value && srcOf(m) !== srcSel.value) return false;
      if (!q) return true;
      const it = Data.items.get(m.item_id); const p = Data.parties.get(m.party_id);
      return [it && it.name, it && it.name_ar, p && p.name, m.doc_no].some((x) => String(x || '').toLowerCase().includes(q));
    }).slice(0, 300);
    recBody.replaceChildren(...(rows.length ? rows.map((m) => {
      const it = Data.items.get(m.item_id); const p = Data.parties.get(m.party_id);
      return h('tr.click', { class: m.pending ? 'pending' : '', onclick: () => editRecord(m) },
        h('td.num', fmtDate(m.date)), h('td.wrap', m.kind === 'DISPOSAL' ? h('span.pill.low', t('disposal')) : h('bdi', p ? p.name : ''), m.kind === 'DEPT_RETURN' ? h('span.pill.in', ' ↩ ' + t('kind_DEPT_RETURN')) : '',
          srcOf(m) ? h('span', { class: 'pill isrc isrc-' + srcOf(m), title: srcOf(m) === 'direct' ? '' : String(m.purpose || '').replace(/^(Request|Shop order) /, '') }, t('isrc_' + srcOf(m)) + (srcOf(m) === 'direct' ? '' : ' ' + String(m.purpose || '').replace(/^(Request|Shop order) /, ''))) : ''),
        h('td.wrap', h('bdi', it ? Data.nameOf(it) : m.item_id), filters.all() && it ? h('span', ' ', storePill(Data.storeOf(it))) : ''), h('td.num', { class: m.kind === 'DEPT_RETURN' ? '' : 'qty-neg' }, m.kind === 'DEPT_RETURN' ? '+' : '', fmtMoveQty(m)),
        h('td', m.pending ? h('span.pill.soon', t('pending')) : ''), h('td.num', m.doc_no || ''), h('td.wrap.muted', enteredBy(m)));
    }) : [h('tr', h('td.empty', { colspan: 7 }, t('no_rows')))]));
  };
  search.addEventListener('input', fillRecords);

  async function loadRecords() {
    try {
      const res = await MovStore.all();          // local copy: works without internet
      records = res.list.filter((m) => m.kind === 'ISSUE' || m.kind === 'DISPOSAL' || m.kind === 'DEPT_RETURN').map((m) => (m.pending ? { ...m, doc_no: '…' } : m));
      fillRecords();
    } catch (e) { if (!records.length) recBody.replaceChildren(h('tr', h('td.empty', { colspan: 6 }, errText(e)))); }
  }

  async function editRecord(m) {
    if (m.pending) return;
    if (!Data.canEdit(m)) { toast(t('own_records_only'), 'err'); return; }
    const it = Data.items.get(m.item_id);
    if (!Data.canStore(Data.storeOf(it), 'issue')) { toast(t('store_not_yours'), 'err'); return; }
    const res = await dialog((close) => {
      const q = trackFilled(h('input.input.num#e-qty', { type: 'number', step: 'any', min: 0, value: Math.abs(Number(m.qty)) }));
      const d = trackFilled(h('input.input#e-date', { type: 'date', value: m.date }));
      const del = h('button.btn.danger', { type: 'button', hidden: !Data.canDelete(m),
        onclick: () => { if (doublePress('del-' + m.movement_id)) close({ del: true }); else flash(del); } }, t('delete'));
      const ok = () => { if (!(Number(q.value) > 0)) return flash(q); close({ qty: Number(q.value), date: d.value }); };
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      return [h('h3', h('bdi', it ? Data.nameOf(it) : m.item_id)), h('p.muted', (m.doc_no || '') + ' · ' + (Data.parties.get(m.party_id) || {}).name),
        field(t('date'), d), field(t('qty'), q),
        h('div.actions', del, h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (!res) return;
    if (res.del) await Outbox.add('movements.delete', { movement_id: m.movement_id }, it && it.name);
    else await Outbox.add('movements.update', { movement_id: m.movement_id, changes: { qty: res.qty, date: res.date } }, it && it.name);
    toast(res.del ? t('deleted') : t('updated'), 'ok');
    loadRecords();
  }

  root.replaceChildren(h('div.work',
    h('div.card.form-card',
      h('div.card-head', h('h2', t('issue_slip')), zone.el),
      h('div.form-grid',
        returnBox, field(t('department'), dept, { wide: true }), reasonField, field(t('date'), date), h('div.field', h('label', t('slip_no')), h('div.slip-auto', t('slip_auto'))),
        field(t('item'), item, { wide: true }), info, field(t('qty'), qty), unitField, h('div.field.end', addBtn), conv),
      h('div.card-head', h('h2', t('slip_lines')), count),
      h('div.table-wrap', h('table', h('thead', h('tr', h('th', '#'), h('th', t('item')), h('th', t('kind')), h('th', t('qty')), h('th', ''))), lineBody)),
      h('div.form-actions', postBtn, clearBtn), status,
      h('small.muted', t('issue_help'))),
    h('div.card', h('div.card-head', h('h2', t('recent_issues'))), h('div.search', search, srcSel), filters.el,
      h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', t('date')), h('th', t('department')), h('th', t('item')), h('th', t('qty')), h('th', ''), h('th', t('slip_no')), h('th', t('entered_by')))), recBody)))));

  const onSent = (e) => {
    const r = e.detail.result;
    if (e.detail.action === 'movements.save' && r && r.saved && r.saved[0] && /^D-/.test(r.saved[0].doc_no || '')) toast(t('slip_saved', { no: r.saved[0].doc_no }), 'ok');
    loadRecords();
  };
  const onRejected = (e) => { toast(t('rejected', { what: e.detail.label || '' }) + ': ' + errText({ code: e.detail.error, detail: e.detail.detail }), 'err'); loadRecords(); };
  window.addEventListener('moro:sent', onSent);
  window.addEventListener('moro:rejected', onRejected);
  window.addEventListener('moro:data', loadRecords);      // new server data → refresh the records list
  cleanup = () => { zone.dispose(); document.body.classList.remove('dept-return'); window.removeEventListener('moro:sent', onSent); window.removeEventListener('moro:rejected', onRejected);
    window.removeEventListener('moro:data', loadRecords); cleanup = null; };
  drawLines();
  loadRecords();
  dept.input.focus();
}

export function dispose() { if (cleanup) cleanup(); }
