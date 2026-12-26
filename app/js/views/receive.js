// Goods receiving – same fields and rules as MORO v13 (frmReceive), with the v7–v13 habits:
// Enter through the fields, red flash on an empty required field, Enter on Save saves,
// fields clear at once while the save goes out in the background, F2 switches Food/Packaging.
import { call } from '../api.js';
import { Data } from '../data.js';
import { MovStore } from '../movstore.js';
import { Outbox } from '../outbox.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, fmtMoveQty, trackFilled, dialog } from '../ui.js';
import { defineItem } from '../newitem.js';
import { combo, field, enterNav, checkAll, storePicker, doublePress, newId, recordFilters, enteredBy, storePill, completeItem } from '../components.js';

let cleanup = null;

export async function render(root) {
  if (cleanup) cleanup();
  let editing = null;            // movement being edited (from the records list)
  const today = Data.todayIso();

  // ---------- fields
  if (!Data.myStores('receive').length) { root.replaceChildren(h('div.card.no-store', t('no_store'))); return; }
  const zone = storePicker(onZone, 'receive');
  const itemOpts = () => Data.activeItems().filter((i) => Data.storeOf(i) === zone.value)
    .sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: fmtNum(Data.qty(i.item_id)) + ' ' + i.unit }));
  const supplierOpts = () => [...Data.parties.values()].filter((p) => p.kind === 'supplier' && p.active === true)
    .sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.party_id, label: p.name }));
  // the units in use, plus the chosen item's own unit even if it was switched off
  // an item with packaging units is received in one of them (BOX, TRAY…) or its stock unit; others as before
  const unitOpts = () => {
    const it = item && item.value ? Data.items.get(item.value) : null;
    if (it && Data.packsOf(it).length) return Data.unitsOf(it).map((u) => ({ value: u, label: u, hint: Data.factorOf(it, u) === 1 ? '' : Data.packText(it, { unit: u, factor: Data.factorOf(it, u) }) }));
    return Data.unitOptions(it ? it.unit : '');
  };
  const locOpts = () => Data.locations.filter((l) => Data.storeOf(l) === zone.value && l.active !== false).map((l) => ({ value: l.name, label: l.name }));

  // a raw material still to complete is completed (its generic material and unit weight) before it is received
  const item = combo({ id: 'r-item', options: itemOpts, placeholder: t('lookup_hint'), onPick: async (v, o) => {
    if (v && !(await completeItem(v, { call, dialog, toast, errText }))) { item.clear(); item.input.focus(); return; }
    showItem(v, o); drawLpo(lpo.value); } });
  const supplier = combo({ id: 'r-supplier', options: supplierOpts });
  const date = trackFilled(h('input.input#r-date', { type: 'date', value: today }));
  const invoice = trackFilled(h('input.input#r-invoice', { autocomplete: 'off' }));
  // the purchase order this receipt answers: the approved LPOs of the chosen supplier (optional)
  const lpo = h('select.input#r-lpo');
  const drawLpo = (keep) => {
    // the LPOs with the chosen item come first, with what is still to come of it; LPOs received in full are not offered
    const lineOf = (x) => (x[3] || []).find((l) => l[0] === item.value);
    const mine = ((Data.boot || {}).lpo_open || []).filter((x) => x[1] === supplier.value)
      .sort((a, b) => (!!lineOf(b) - !!lineOf(a)) || (a[2] < b[2] ? 1 : -1));
    lpo.replaceChildren(h('option', { value: '' }, '—'), ...mine.map((x) => {
      const l = lineOf(x);
      return h('option', { value: x[0], selected: x[0] === keep }, 'LPO ' + x[0] + ' · ' + x[2] + (l ? ' · ' + fmtNum(l[1]) + ' ' + l[2] + ' · ' + t('lpo_left', { n: fmtNum(l[3]) }) : ''));
    }));
  };
  supplier.input.addEventListener('change', () => { drawLpo(lpo.value); drawLpoList(); });
  drawLpo('');
  // an LPO picked in the list opens it whole (the item typed alone still links to it when the table is closed)
  lpo.addEventListener('change', () => { const x = openLpos().find((y) => y[0] === lpo.value); if (x && !editing) openBatch(x); else closeBatch(); });

  // ---------- receiving a whole purchase order at once: the supplier's approved LPOs not received in full are offered
  // under the supplier; one picked fills a table with every line (what is still to come, its price), marked as filled
  // for the storekeeper; they change only what differs, untick what did not come, and save once
  const lpoList = h('div.lpo-pick', { hidden: true });
  const lpoBox = h('div.lpo-receive', { hidden: true });
  const openLpos = () => ((Data.boot || {}).lpo_open || []).filter((x) => x[1] === supplier.value).sort((a, b) => (a[2] < b[2] ? 1 : -1));
  function drawLpoList() {
    const mine = supplier.value ? openLpos() : [];
    lpoList.hidden = !mine.length;
    lpoList.replaceChildren(h('small.muted', t('lpo_pick_help')), h('div.lpo-chips', mine.map((x) => {
      const left = (x[3] || []).filter((l) => l[3] > 0).length + (x[4] || []).length;
      return h('button.btn.secondary.small', { type: 'button', class: lpoBox.dataset.no === x[0] ? 'on' : '', onclick: () => openBatch(x) },
        'LPO ' + x[0], ' · ', fmtDate(x[2]), ' · ', t('lpo_lines_left', { n: left }));
    })));
    if (lpoBox.dataset.no && !mine.some((x) => x[0] === lpoBox.dataset.no)) closeBatch();
  }
  // expiry is asked in the food stores (as for one item)
  const needsExpiry = (store) => store !== 'PACK' && store !== 'CLEAN' && store !== 'EQUIP';
  let batch = [];
  function closeBatch() { batch = []; lpoBox.hidden = true; delete lpoBox.dataset.no; lpoBox.replaceChildren(); drawLpoListMarks(); }
  function drawLpoListMarks() { lpoList.querySelectorAll('.lpo-chips button').forEach((b) => b.classList.toggle('on', !!lpoBox.dataset.no && b.textContent.startsWith('LPO ' + lpoBox.dataset.no + ' '))); }
  // a filled box is marked until the storekeeper goes into it
  const filled = (el) => { el.classList.add('autofill'); const off = () => el.classList.remove('autofill'); el.addEventListener('focus', off, { once: true }); el.addEventListener('input', off, { once: true }); return el; };
  // one line of the table: l as in lpo_open [item_id, ordered, unit, still to come, price]. nw: a line that named no item, with
  // what the receiver said of it (nw.def); typed: what was in its boxes before it was drawn again
  function lineRow(l, nw, typed) {
    const def = nw && nw.def;
    const it = def && !def.item_id ? { name: def.name, name_ar: def.name_ar, store: def.store, unit: def.unit } : Data.items.get(l[0]);
    const store = it ? Data.storeOf(it) : '';
    const unitOk = !!(it && (def || Data.factorOf(it, l[2])));
    const mine = !!(it && Data.canStore(store, 'receive'));
    const fixed = fixedOf(it);
    const on = h('input', { type: 'checkbox', checked: mine && unitOk, disabled: !mine || !unitOk });
    const box = (el, v) => { const x = trackFilled(el); return typed && v !== undefined ? x : filled(x); };
    const q = box(h('input.input.num.small', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: typed ? typed.q : l[3] }), typed && typed.q);
    const pr = box(h('input.input.num.small', { type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: fixed !== null ? fixed : typed ? typed.pr : l[4] || '' }), typed && typed.pr);
    if (fixed !== null) { pr.readOnly = true; pr.classList.add('locked'); }
    const ex = (it || !nw) && needsExpiry(store) ? trackFilled(h('input.input.small', { type: 'date' })) : null;
    const locs = it ? Data.locations.filter((c) => Data.storeOf(c) === store && c.active !== false) : [];
    const loc = h('select.input.small', { disabled: !it }, h('option', { value: '' }, '—'), locs.map((c) => h('option', { value: c.name, selected: locs.length === 1 }, c.name)));
    const why = nw ? '' : !it ? t('lpo_line_no_item') : !mine ? t('store_not_yours') : !unitOk ? t('err.unit_not_defined') : '';
    const unit = l[2] || (it ? it.unit : '');
    const b = { l, it, store, on, q, pr, ex, loc, fixed, unit, nw };
    const name = !nw ? [h('bdi', it ? Data.nameOf(it) : l[0]), ' ', store ? storePill(store) : '']
      : [h('span.pill.soon', t('ni_pill')), ' ', h('bdi', it ? Data.nameOf(it) : nw.name || nw.description), ' ', store ? storePill(store) : '',
        def ? h('div', h('small.muted', def.item_id ? t('ni_linked', { n: nw.name || nw.description }) : t('ni_will_add'), def.pack_factor ? [' · ', h('bdi.nowrap', '1 ' + unit + ' = ' + fmtNum(def.pack_factor) + ' ' + it.unit)] : ''))
          : nw.name && nw.description !== nw.name ? h('small.muted', ' ', h('bdi', nw.description)) : '',
        h('div', h('button.btn.small', { type: 'button', class: def ? 'secondary' : '', onclick: () => define(b) }, t(def ? 'ni_change' : 'ni_define')))];
    b.row = h('tr', { class: on.checked || (nw && !def) ? '' : 'off' },
      h('td', on), h('td.wrap', ...name, why ? h('small.err-text', ' ' + why) : ''),
      h('td.num', fmtNum(l[1])), h('td', q), h('td', h('bdi', unit)), h('td', pr), h('td', ex || ''), h('td', loc));
    on.addEventListener('change', () => b.row.classList.toggle('off', !on.checked));
    return b;
  }
  const newRow = (nw, typed) => lineRow([(nw.def && nw.def.item_id) || '', nw.qty, nw.unit, nw.qty, nw.price], nw, typed);
  /** The receiver says what a new name is; its line is drawn again, ready to receive. */
  async function define(b) {
    const def = await defineItem(b.nw, b.nw.def);
    const i = batch.indexOf(b);
    if (!def || i < 0) return;
    b.nw.def = def;
    batch[i] = newRow(b.nw, { q: b.q.value, pr: b.pr.value });
    b.row.replaceWith(batch[i].row);
    if (batch[i].ex) batch[i].ex.focus(); else batch[i].loc.focus();
  }
  function openBatch(x) {
    lpo.value = x[0];
    lpoBox.dataset.no = x[0];
    batch = [...(x[3] || []).filter((l) => l[3] > 0).map((l) => lineRow(l)),
      // the lines that name no item: new names, made items (or linked to one) with this receipt
      ...(x[4] || []).map(([line, name, description, q, u, p]) => newRow({ line, name, description, qty: q, unit: u, price: p }))];
    // goods already received under this LPO outside its lines: perhaps these very ones
    const other = (x[4] || []).length ? (x[5] || []) : [];
    const saveAll = h('button.btn.save-btn', { type: 'button', onclick: (e) => saveBatch(x, e.currentTarget) }, t('lpo_receive_save'));
    const closeRest = h('button.btn.secondary', { type: 'button', onclick: () => closeLpo(x) }, t('lpo_close_rest'));
    lpoBox.replaceChildren(
      h('div.card-head', h('h3', t('lpo_receive_title', { no: x[0] })), h('button.btn.secondary.small', { type: 'button', onclick: () => { lpo.value = ''; closeBatch(); } }, t('close'))),
      h('small.muted', t('lpo_receive_help')),
      (x[4] || []).length ? h('p.muted', t('ni_help')) : '',
      other.length ? h('p.notice.warn', t('ni_other_received'), ' ', other.map(([id, q], i) => { const it = Data.items.get(id);
        return [i ? '، ' : '', h('bdi', (it ? Data.nameOf(it) : id) + ' ' + fmtNum(q) + ' ' + (it ? it.unit : ''))]; })) : '',
      h('div.table-wrap', h('table', h('thead', h('tr', h('th', ''), h('th', t('item')), h('th', t('lpo_ordered')), h('th', t('qty')), h('th', t('unit')),
        h('th', t('price')), h('th', t('expiry')), h('th', t('location')))), h('tbody', batch.map((b) => b.row)))),
      h('div.form-actions', saveAll, closeRest));
    lpoBox.hidden = false;
    drawLpoListMarks();
  }
  async function saveBatch(x, btn) {
    const go = batch.filter((b) => b.on.checked);
    if (!go.length) { toast(t('lpo_nothing_ticked'), 'err'); return; }
    // what a single receipt asks: the invoice number, a quantity, a price, the expiry in a food store, the place
    if (!invoice.value.trim()) { flash(invoice); invoice.focus(); toast(t('fill_highlighted'), 'err'); return; }
    if (!date.value) { flash(date); return; }
    const bad = [];
    go.forEach((b) => {
      if (!(Number(b.q.value) > 0)) bad.push(b.q);
      if (b.pr.value === '' || Number(b.pr.value) < 0) bad.push(b.pr);
      if (b.ex && !b.ex.value) bad.push(b.ex);
      if (!b.loc.value) bad.push(b.loc);
    });
    if (bad.length) { bad.forEach((el) => flash(el)); bad[0].focus(); toast(t('fill_highlighted'), 'err'); return; }
    btn.disabled = true;
    const movements = go.map((b) => {
      const q = Number(b.q.value), p = Number(b.pr.value), u = String(b.unit).toUpperCase();
      // the same line sent again after a lost answer keeps its number, so it is not saved twice
      b.id = b.id || newId();
      return { client_id: b.id, kind: 'RECEIPT', date: date.value, party_id: supplier.value, ...(b.nw ? { line: b.nw.line } : { item_id: b.l[0] }), qty: q, unit: u,
        price: String(p), per: u, amount: String(Math.round(q * p * 100) / 100), discount: 0, discount_kind: '',
        doc_no: invoice.value.trim(), location: b.loc.value, expiry: b.ex ? b.ex.value : '', lpo_no: x[0] };
    });
    // sent at once, not queued: the table stays (with what was typed) until the server has saved it, and says
    // why when it refuses (a whole delivery is not left waiting unseen on the device)
    btn.textContent = t('sending');
    try {
      const news = go.filter((b) => b.nw);
      const r = news.length ? await call('lpo.receive', { lpo_no: x[0], movements, items: news.map((b) => ({ ...b.nw.def, line: b.nw.line, description: b.nw.description })) })
        : await call('movements.save', { movements });
      const made = (r && r.created) || [];
      status.textContent = t('lpo_received', { n: movements.length, no: x[0] }) + ' ' + new Date().toLocaleTimeString('en-GB');
      status.className = 'form-status ok';
      toast(t('lpo_received', { n: movements.length, no: x[0] }) + (made.length ? ' · ' + t('ni_added', { n: made.map((i) => i.name + ' (' + i.item_id + ')').join('، ') }) : ''), 'ok');
      // the whole form back to its start (supplier, invoice number, date…): the next delivery is not saved under this invoice
      reset(true);
      Data.refresh().catch(() => {});
      loadRecords();
    } catch (e) {
      status.textContent = t('lpo_not_saved') + ': ' + errText(e);
      status.className = 'form-status err';
      toast(t('lpo_not_saved') + ': ' + errText(e), 'err');
    } finally { btn.disabled = false; btn.textContent = t('lpo_receive_save'); }
  }
  async function closeLpo(x) {
    const ok = await dialog((close) => [h('h3', t('lpo_close_rest')), h('p', t('lpo_close_rest_ask', { no: x[0] })),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')),
        h('button.btn.danger', { type: 'button', onclick: () => close(true) }, t('lpo_close_rest')))]);
    if (!ok) return;
    try {
      await call('lpo.closeReceipt', { lpo_no: x[0] });
      toast(t('lpo_closed', { no: x[0] }), 'ok');
      lpo.value = '';
      closeBatch();
      await Data.refresh().catch(() => {});
      drawLpo(''); drawLpoList();
    } catch (e) { toast(errText(e), 'err'); }
  }
  const parcels = trackFilled(h('input.input.num#r-parcels', { type: 'number', step: 'any', inputmode: 'decimal' }));

  const retail = trackFilled(h('input.input.num#r-retail', { type: 'number', step: 'any', inputmode: 'decimal', value: 1 }));
  const qty = trackFilled(h('input.input.num#r-qty', { type: 'number', step: 'any', inputmode: 'decimal' }));
  const unit = combo({ id: 'r-unit', options: unitOpts });
  const price = trackFilled(h('input.input.num#r-price', { type: 'number', step: 'any', inputmode: 'decimal' }));
  const per = combo({ id: 'r-per', options: unitOpts });
  const amount = trackFilled(h('input.input.num#r-amount', { type: 'number', step: 'any', readonly: true, tabindex: -1 }));
  const discount = trackFilled(h('input.input.num#r-discount', { type: 'number', step: 'any', inputmode: 'decimal', value: 0 }));
  // the discount is a percentage or a value taken off the amount
  const dkind = h('select.input.pack-unit#r-dkind', { 'aria-label': t('discount') }, h('option', { value: '' }, '%'), h('option', { value: 'value' }, t('discount_value')));
  const netOf = (a) => Math.round((dkind.value === 'value' ? a - (Number(discount.value) || 0) : a - a * (Number(discount.value) || 0) / 100) * 100) / 100;
  const net = trackFilled(h('input.input.num#r-net', { type: 'number', step: 'any', readonly: true, tabindex: -1 }));
  const expiry = trackFilled(h('input.input#r-expiry', { type: 'date' }));
  const location = combo({ id: 'r-location', options: locOpts });
  const isReturn = h('input#r-return', { type: 'checkbox', disabled: !Data.can('kind.SUPPLIER_RETURN') });
  const info = h('p.item-info', '');
  const conv = h('p.conv-info', { hidden: true });
  // "goes into stock: 3,600 PC" under a quantity typed in a packaging unit
  const showConv = () => {
    const it = Data.items.get(item.value);
    const f = it ? Data.factorOf(it, unit.input.value) : null;
    const q = Math.abs(Number(qty.value)) || 0;
    conv.hidden = !(it && f && f !== 1 && q);
    if (!conv.hidden) conv.replaceChildren(t('goes_into_stock'), ' ', h('bdi', fmtNum(Math.round(q * f * 1e6) / 1e6) + ' ' + it.unit), '   ·   ', h('bdi', Data.packsText(it)));
  };
  const saveBtn = h('button.btn.save-btn#r-save', { type: 'button', onclick: save, hidden: !Data.can('kind.RECEIPT') && !Data.can('kind.SUPPLIER_RETURN') }, t('save_entry'));
  const newBtn = h('button.btn.secondary', { type: 'button', onclick: () => reset(true) }, t('new_entry'));
  const delBtn = h('button.btn.danger', { type: 'button', hidden: true, onclick: remove }, t('delete'));
  const status = h('p.form-status', '');

  // stock units in one `u` of the chosen item, or null (items without packaging units: only their own unit)
  const fOf = (u) => { const it = Data.items.get(item.value); return it && Data.packsOf(it).length ? Data.factorOf(it, String(u || '').trim()) : null; };
  // the admin's fixed price of a final product (null when not a final product or not set)
  const fixedOf = (it) => (it && Data.storeOf(it) === 'FINAL' && it.final_price !== '' && it.final_price !== undefined && it.final_price !== null ? Number(it.final_price) : null);
  const lockPrice = (on) => { price.readOnly = on; per.input.disabled = on; price.classList.toggle('locked', on); };
  const recalc = () => {
    if (price.readOnly) {
      // final product: quantity × the fixed price per stock unit
      const it = Data.items.get(item.value);
      const p0 = parcels.value === '' ? null : Number(parcels.value), r0 = retail.value === '' ? null : Number(retail.value);
      if (p0 !== null && r0 !== null) qty.value = String(Math.round(p0 * r0 * 1e6) / 1e6);
      const a = Math.round(Math.abs(Number(qty.value) || 0) * (Data.factorOf(it, unit.input.value) || 1) * Number(price.value) * 100) / 100;
      amount.value = qty.value === '' ? '' : String(a);
      net.value = qty.value === '' ? '' : String(netOf(a));
      [qty, amount, net].forEach((x) => x.dispatchEvent(new Event('change')));
      return;
    }
    const p = parcels.value === '' ? null : Number(parcels.value);
    const r = retail.value === '' ? null : Number(retail.value);
    if (p !== null && r !== null) qty.value = String(Math.round(p * r * 1e6) / 1e6);
    const fu = fOf(unit.input.value), fp = fOf(per.input.value);
    if (fu && fp && price.value !== '' && qty.value !== '') {
      // packaging units: the price is per `Per`, whatever unit the quantity is in (24 TRAY at 90 per BOX = 180)
      const a = Math.round(Math.abs(Number(qty.value)) * (fu / fp) * Number(price.value) * 100) / 100;
      amount.value = String(a);
      net.value = String(netOf(a));
    } else if (p !== null && price.value !== '') {
      const a = Math.round(p * Number(price.value) * 100) / 100;
      amount.value = String(a);
      net.value = String(netOf(a));
    } else if (price.value !== '' && qty.value !== '') {
      const a = Math.round(Math.abs(Number(qty.value)) * Number(price.value) * 100) / 100;
      amount.value = String(a);
      net.value = String(netOf(a));
    } else { amount.value = ''; net.value = ''; }
    [qty, amount, net].forEach((x) => x.dispatchEvent(new Event('change')));
  };
  [parcels, retail, price, discount, qty].forEach((x) => x.addEventListener('input', recalc));
  dkind.addEventListener('change', recalc);
  // items with a purchase unit: "Per" follows the unit typed (BOX → BOX), and can still be changed
  let lastUnit = '';
  unit.input.addEventListener('change', () => {
    const u = unit.input.value.trim().toUpperCase();
    if (!price.readOnly && fOf(u) && (!per.input.value || per.input.value.trim().toUpperCase() === lastUnit)) per.set(u);
    lastUnit = u;
    recalc();
  });
  per.input.addEventListener('change', recalc);
  [qty, unit.input, parcels].forEach((x) => { x.addEventListener('input', showConv); x.addEventListener('change', showConv); });

  function showItem(id) {
    const it = Data.items.get(id);
    if (!it) { info.textContent = ''; lockPrice(false); return; }
    const fixed = fixedOf(it);
    lockPrice(fixed !== null);
    if (fixed !== null) { price.value = String(fixed); per.set(it.unit); price.dispatchEvent(new Event('change')); }
    // packaging units: the report / purchase unit is offered first (as on the supplier invoice)
    // purchasing's display unit (chosen in the item form)
    const first = it.report_unit && Data.factorOf(it, it.report_unit) ? String(it.report_unit).toUpperCase() : it.unit;
    if (!unit.value) unit.set(first);
    if (!per.value) per.set(first);
    lastUnit = unit.input.value.trim().toUpperCase();
    recalc();
    showConv();
    const q = Data.qty(id);
    const b = Data.balances.get(id);
    const low = Number(it.min_stock) > 0 && q <= Number(it.min_stock);
    info.className = 'item-info' + (low ? ' low' : '');
    info.textContent = t('available') + ': ' + fmtNum(q) + ' ' + it.unit +
      (Number(it.min_stock) > 0 ? '   |   ' + t('min_stock') + ': ' + fmtNum(it.min_stock) : '') +
      (b && b.last_expiry ? '   |   ' + t('last_expiry') + ': ' + fmtDate(b.last_expiry) : '') +
      (fixed !== null ? '   |   ' + t('final_price_fixed') : Data.storeOf(it) === 'FINAL' ? '   |   ' + t('err.final_price_missing') : '');
  }

  // required fields follow v13: a return to the supplier needs only supplier, date, item, unit and quantity
  const isRet = () => isReturn.checked;
  const steps = [
    { input: supplier.input, required: () => true, valid: () => !!supplier.value },
    { input: item.input, required: () => true, valid: () => !!item.value },
    { input: date, required: () => true },
    { input: invoice, required: () => !isRet() },
    { input: parcels, required: () => qty.value === '' },
    { input: retail, required: () => parcels.value !== '' },
    { input: qty, required: () => true, valid: () => Number(qty.value) !== 0 },
    { input: unit.input, required: () => true },
    { input: price, required: () => !isRet() },
    { input: per.input, required: () => !isRet() },
    { input: discount, required: () => false, valid: () => Number(discount.value) >= 0 &&
      (dkind.value === 'value' ? Number(discount.value) <= (Number(amount.value) || 0) : Number(discount.value) <= 100) },
    { input: expiry, required: () => !isRet() && zone.value !== 'PACK' && zone.value !== 'CLEAN' && zone.value !== 'EQUIP' },
    { input: location.input, required: () => !isRet() },
  ];
  enterNav(steps, () => saveBtn.focus());

  function onZone() {
    item.clear(); location.clear(); info.textContent = ''; lockPrice(false);
    loadRecords();
    item.input.focus();
  }

  function reset(full) {
    editing = null;
    item.clear(); lockPrice(false); parcels.value = ''; retail.value = '1'; qty.value = ''; unit.clear(); price.value = '';
    per.clear(); amount.value = ''; discount.value = '0'; dkind.value = ''; net.value = ''; expiry.value = ''; isReturn.checked = false;
    if (full) { supplier.clear(); invoice.value = ''; location.clear(); date.value = Data.todayIso(); lpo.value = ''; closeBatch(); drawLpoList(); }
    [parcels, retail, qty, price, amount, discount, net, expiry, invoice, date].forEach((x) => x.dispatchEvent(new Event('change')));
    info.textContent = '';
    saveBtn.textContent = t('save_entry');
    delBtn.hidden = true;
    (full || !supplier.value ? supplier.input : item.input).focus();
  }

  function movement() {
    return {
      client_id: newId(), kind: isRet() ? 'SUPPLIER_RETURN' : 'RECEIPT', date: date.value, party_id: supplier.value,
      item_id: item.value, qty: Math.abs(Number(qty.value)), unit: unit.input.value.trim().toUpperCase(),
      price: price.value, per: per.input.value.trim().toUpperCase(), amount: amount.value, discount: discount.value || 0, discount_kind: dkind.value,
      doc_no: invoice.value.trim(), location: location.input.value.trim(), expiry: expiry.value,
      lpo_no: isRet() ? '' : lpo.value,
    };
  }

  let saving = false;
  async function save() {
    if (saving) return;                  // a second Enter while saving must not save twice
    if (!checkAll(steps)) { status.textContent = t('fill_highlighted'); status.className = 'form-status err'; return; }
    saving = true;
    const m = movement();
    const name = Data.items.get(m.item_id).name;
    const wasEditing = editing;
    reset(false);                        // the form is free again at once; the save continues in the background
    status.textContent = (wasEditing ? t('updated') : t('entry_saved')) + ' ' + new Date().toLocaleTimeString('en-GB');
    status.className = 'form-status ok';
    try {
      if (wasEditing) {
        const changes = { ...m };
        ['client_id', 'kind'].forEach((k) => delete changes[k]);
        await Outbox.add('movements.update', { movement_id: wasEditing.movement_id, changes }, name);
      } else {
        await Outbox.add('movements.save', { movements: [m] }, name);
      }
    } finally { saving = false; }
    loadRecords();
  }

  async function remove() {
    if (!editing) return;
    if (!doublePress('del-' + editing.movement_id)) {
      status.textContent = t('press_again_delete'); status.className = 'form-status warn'; return;
    }
    await Outbox.add('movements.delete', { movement_id: editing.movement_id }, Data.items.get(editing.item_id)?.name);
    status.textContent = t('deleted'); status.className = 'form-status ok';
    reset(false);
    loadRecords();
  }

  function edit(m) {
    if (m.pending) return;
    if (!Data.canEdit(m)) { toast(t('own_records_only'), 'err'); return; }
    const it = Data.items.get(m.item_id);
    if (!Data.canStore(Data.storeOf(it), 'receive')) { toast(t('store_not_yours'), 'err'); return; }
    if (Data.storeOf(it) !== zone.value) zone.set(Data.storeOf(it), true);
    editing = m;
    item.set(m.item_id); supplier.set(m.party_id); date.value = m.date; invoice.value = m.doc_no; drawLpo(String(m.lpo_no || ''));
    parcels.value = ''; retail.value = '1';
    // edited as it was typed (10 BOX), not as stored (3600 PC)
    qty.value = String(m.entry_unit ? m.entry_qty : Math.abs(Number(m.qty)));
    unit.set(m.entry_unit || m.unit); per.set(m.per); price.value = m.price; discount.value = m.discount || 0; dkind.value = m.discount_kind === 'value' ? 'value' : '';
    // an edited final-product receipt keeps its own price, locked
    lockPrice(fixedOf(Data.items.get(m.item_id)) !== null || (Data.storeOf(Data.items.get(m.item_id)) === 'FINAL' && m.price !== ''));
    amount.value = m.amount; net.value = m.final_amount; expiry.value = m.expiry || '';
    location.set(m.location); isReturn.checked = m.kind === 'SUPPLIER_RETURN';
    if (!location.value && m.location) location.input.value = m.location;
    [date, invoice, parcels, retail, qty, price, discount, amount, net, expiry].forEach((x) => x.dispatchEvent(new Event('change')));
    saveBtn.textContent = t('save_changes');
    delBtn.hidden = !Data.canDelete(m);
    status.textContent = t('editing_record', { id: m.movement_id }); status.className = 'form-status';
    item.input.focus();
  }

  // ---------- records (latest receipts, searchable)
  const search = trackFilled(h('input.input#r-search', { type: 'search', placeholder: t('search_records') }));
  const recBody = h('tbody');
  let records = [];
  const filters = recordFilters(() => fillRecords(), zone);
  const fillRecords = () => {
    const q = search.value.trim().toLowerCase();
    const rows = records.filter((m) => {
      if (!filters.test(m)) return false;
      if (!q) return true;
      const it = Data.items.get(m.item_id); const p = Data.parties.get(m.party_id);
      return [it && it.name, it && it.name_ar, p && p.name, m.doc_no].some((x) => String(x || '').toLowerCase().includes(q));
    }).slice(0, 300);
    recBody.replaceChildren(...(rows.length ? rows.map((m) => {
      const it = Data.items.get(m.item_id); const p = Data.parties.get(m.party_id);
      return h('tr.click', { class: m.pending ? 'pending' : '', onclick: () => edit(m) },
        h('td.num', fmtDate(m.date)), h('td.wrap', h('bdi', it ? Data.nameOf(it) : m.item_id), filters.all() && it ? h('span', ' ', storePill(Data.storeOf(it))) : ''),
        h('td.num', { class: Number(m.qty) < 0 || m.kind === 'SUPPLIER_RETURN' ? 'qty-neg' : '' },
          (m.kind === 'SUPPLIER_RETURN' ? '-' : '') + fmtMoveQty(m)),
        h('td.num', m.expiry ? fmtDate(m.expiry) : ''),
        h('td.num', m.final_amount === '' ? '' : fmtNum(m.final_amount)), h('td.num', m.doc_no || ''),
        h('td', m.pending ? h('span.pill.soon', t('pending')) : ''), h('td.wrap', h('bdi', p ? p.name : '')), h('td.wrap.muted', enteredBy(m)));
    }) : [h('tr', h('td.empty', { colspan: 9 }, t('no_rows')))]));
  };
  search.addEventListener('input', fillRecords);

  async function loadRecords() {
    const keep = (m) => m.kind === 'RECEIPT' || m.kind === 'SUPPLIER_RETURN';   // the store is chosen in the filters
    try {
      const res = await MovStore.all();          // local copy: works without internet
      records = res.list.filter(keep);            // the whole history kept on this device; filters narrow it
      fillRecords();
    } catch (e) { if (!records.length) recBody.replaceChildren(h('tr', h('td.empty', { colspan: 9 }, errText(e)))); }
  }

  root.replaceChildren(h('div.work',
    h('div.card.form-card',
      h('div.card-head', h('h2', t('entry_data')), zone.el),
      h('div.form-grid',
        // the supplier first, then its purchase order (a whole LPO received at once), then the item
        field(t('supplier'), supplier, { wide: true }),
        field(t('lpo_no_field'), lpo), field(t('date'), date), field(t('invoice_no'), invoice),
        h('div.wide', lpoList), h('div.wide', lpoBox),
        field(t('item'), item, { wide: true }), info,
        field(t('parcels'), parcels), field(t('per_parcel'), retail),
        field(t('qty'), qty), field(t('unit'), unit), conv,
        field(t('price'), price), field(t('per'), per),
        field(t('amount'), amount), field(t('discount'), h('div.unit-pair', discount, dkind)),
        field(t('net'), net), field(t('expiry'), expiry),
        field(t('location'), location, { wide: true }),
        h('label.check.wide', isReturn, ' ', t('supplier_return'))),
      h('div.form-actions', saveBtn, newBtn, delBtn), status,
      h('small.muted', t('receive_help'))),
    h('div.card',
      h('div.card-head', h('h2', t('records'))), search, filters.el,
      h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', t('date')), h('th', t('item')),
        h('th', t('qty')), h('th', t('expiry')), h('th', t('net')), h('th', t('invoice_no')), h('th', ''), h('th', t('supplier')), h('th', t('entered_by')))), recBody)))));

  const onSent = () => loadRecords();
  const onRejected = (e) => { toast(t('rejected', { what: e.detail.label || '' }) + ': ' + errText({ code: e.detail.error, detail: e.detail.detail }), 'err'); loadRecords(); };
  window.addEventListener('moro:sent', onSent);
  window.addEventListener('moro:rejected', onRejected);
  window.addEventListener('moro:data', loadRecords);      // new server data → refresh the records list
  const onData = () => { if (!lpoBox.dataset.no) { drawLpo(lpo.value); drawLpoList(); } };
  window.addEventListener('moro:data', onData);
  cleanup = () => { zone.dispose(); window.removeEventListener('moro:sent', onSent); window.removeEventListener('moro:rejected', onRejected);
    window.removeEventListener('moro:data', loadRecords); window.removeEventListener('moro:data', onData); cleanup = null; };
  supplier.input.focus();
  loadRecords();
}

export function dispose() { if (cleanup) cleanup(); }
