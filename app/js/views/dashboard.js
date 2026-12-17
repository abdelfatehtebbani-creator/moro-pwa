// Dashboard: KPI tiles, quick item search, alerts (minimum stock / expiry), latest movements.
import { call } from '../api.js';
import { kv } from '../db.js';
import { Data, objects, STORES } from '../data.js';
import { storePill, enteredBy } from '../components.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, trackFilled, fmtNum, fmtDate, dialog } from '../ui.js';
import { getLang } from '../i18n.js';
import { reportToXlsx } from '../xlsx.js';

// the one part of the dashboard unfolded (none at first): a card's table (items, low, exp, today), today's takings
// ('takings') or the day's orders ('dayo'); opening one folds the others, and a press outside folds it.
// Kept while the app is open, so a refresh of the data does not close what the user opened
let panel = '';
let lookStore = '';
// the latest-movements filter: '' all, 'in' receipts (and supplier returns), 'out' issues (and department returns)
let recentKind = '';
// the day's orders of every shop (the day shown)
let dayDate = '';
const RECENT_KINDS = { in: ['RECEIPT', 'SUPPLIER_RETURN'], out: ['ISSUE', 'DEPT_RETURN', 'DISPOSAL'] };
const money = (n) => (n === '' || n === null || n === undefined ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));



export async function render(root) {
  const canEditMin = Data.can('min_stock');
  // the user's stores: the cards and tables count only these (the admin has every store)
  const mine = Data.myStores();
  const inMine = (item) => !!item && mine.includes(Data.storeOf(item));
  if (lookStore && !mine.includes(lookStore)) lookStore = '';

  // ---------- KPIs
  const kItems = h('b', '…'), kLow = h('b', '…'), kExp = h('b', '…'), kToday = h('b', '…');
  const card = (cls, key, num, label) => h('button.kpi.' + cls, { type: 'button', 'data-panel': key, 'aria-expanded': String(panel === key),
    onclick: () => open(panel === key ? '' : key) }, num, h('span', label));
  // expired stock: the expiry card turns red and blinks, with how many lines are already expired
  const kExpired = h('em.kpi-alarm', { hidden: true });
  const expCard = card('k3', 'exp', kExp, t('kpi_exp'));
  expCard.append(kExpired);
  const kpis = h('div.kpis',
    card('k1', 'items', kItems, t('kpi_items')),
    card('k2', 'low', kLow, t('kpi_low')),
    expCard,
    card('k4', 'today', kToday, t('kpi_today')));
  let todays = null;       // today's movements (from the server), counted per store on the card
  function updateCards() {
    // a final product counts once received into the store (Receive goods), not when made and sent out at once
    kItems.textContent = fmtNum(Data.activeItems().filter((i) => inStore(i) && Data.inStoreRecord(i) && Data.qty(i.item_id) > 0).length);
    kLow.textContent = fmtNum(Data.lowStock().filter((r) => inStore(r.item)).length);
    const exp = Data.expiring(30).filter((r) => inStore(r.item));
    kExp.textContent = fmtNum(exp.length);
    const expired = exp.filter((r) => r.left < 0).length;
    kExpired.hidden = !expired;
    kExpired.textContent = expired ? '⚠ ' + t('kpi_expired', { n: expired }) : '';
    expCard.classList.toggle('alarm', expired > 0);
    if (todays) {
      const tr = objects(todays).filter((m) => inStore(Data.items.get(m.item_id)));
      kToday.textContent = tr.filter((m) => Number(m.qty) > 0).length + ' / ' + tr.filter((m) => Number(m.qty) < 0).length;
    }
  }
  const hint = h('p.muted.kpi-hint', t('kpi_hint'));
  const panelBox = h('div.panel-box');

  // ---------- quick search
  const search = trackFilled(h('input.input#lookup', { type: 'search', placeholder: t('lookup_hint'), autocomplete: 'off' }));
  const count = h('span.muted.num', '');
  const lookBody = h('tbody');
  const fillLookup = () => {
    const q = search.value.trim().toLowerCase();
    const rows = Data.activeItems().filter((i) => (!q || (i.name + ' ' + (i.name_ar || '')).toLowerCase().includes(q)) && inStore(i) && Data.inStoreRecord(i))
      .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300);
    count.textContent = t('items_count', { n: rows.length });
    lookBody.replaceChildren(...rows.map((i) => {
      const b = Data.balances.get(i.item_id);
      const qty = Data.qty(i.item_id);
      const low = Number(i.min_stock) > 0 && qty <= Number(i.min_stock);
      return h('tr', { class: canEditMin ? 'click' : '', onclick: canEditMin ? () => editMin(i) : null },
        h('td.wrap', h('bdi', Data.nameOf(i)), ' ', storePill(Data.storeOf(i))),
        h('td', Data.inStoreUnit(i, 0)[1]),
        h('td.num', { class: low ? 'qty-neg' : '' }, fmtNum(Data.inStoreUnit(i, qty)[0]), Data.reserved(i.item_id) ? h('small.muted.reserved', ' (' + t('reserved') + ' ' + fmtNum(Data.inStoreUnit(i, Data.reserved(i.item_id))[0]) + ')') : ''),
        h('td.num', Number(i.min_stock) > 0 ? fmtNum(Data.inStoreUnit(i, Number(i.min_stock))[0]) : ''),
        h('td.num', b && b.last_expiry ? fmtDate(b.last_expiry) : ''));
    }));
  };
  search.addEventListener('input', fillLookup);
  const inStore = (item) => inMine(item) && (!lookStore || Data.storeOf(item) === lookStore);
  // buttons: "all" + each of the user's stores; none when the user has a single store
  const choices = mine.length > 1 ? ['', ...STORES.filter((s) => mine.includes(s))] : [];
  const storeBar = h('div.tabs.store-tabs.dash-stores');
  function drawStoreTabs() {
    [storeBar].forEach((bar) => bar.replaceChildren(...choices.map((s) => h('button', { type: 'button', class: s === lookStore ? 'on' : '',
      onclick: () => { lookStore = s; drawStoreTabs(); refill(); } }, s ? t('store_' + s) : mine.length === STORES.length ? t('all_stores') : t('my_stores')))));
  }
  const refill = () => {
    updateCards();
    fillLookup();
    if (panel === 'low' || panel === 'exp') showAlerts(panel);
    if (lastRecent) fillRecent(lastRecent);
    if (panel === 'items') search.focus();
  };
  const lookup = h('div.card',
    h('div.card-head', h('h2', t('lookup')), count),
    h('div.search', search),
    canEditMin ? h('small.muted', t('click_to_edit')) : null,
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('unit')), h('th', t('balance')), h('th', t('min_stock')), h('th', t('last_expiry')))), lookBody)));

  // ---------- alerts
  const alertTitle = h('h2', '');
  const alertHead = h('thead');
  const alertBody = h('tbody');
  const alertNote = h('p.exp-note', { hidden: true });
  const alerts = h('div.card', h('div.card-head', alertTitle), alertNote,
    h('div.table-wrap', h('table', alertHead, alertBody)));
  // expired stock is not handed out: the storekeeper corrects a date typed wrong, or records the disposal
  const canFix = Data.can('stock.fixExpiry'), canDispose = Data.can('stock.disposeExpired');
  async function fixExpiry(r) {
    const inp = h('input.input', { type: 'date', value: r.expiry });
    const to = await dialog((close) => [h('h3', t('exp_fix_title')), h('p', h('bdi', Data.nameOf(r.item)), ' · ', Data.fmtStore(r.item, r.qty, fmtNum)),
      h('p.muted', t('exp_fix_help', { d: fmtDate(r.expiry) })), h('label.field', h('span', t('expiry')), inp),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        h('button.btn', { type: 'button', onclick: () => (inp.value && inp.value !== r.expiry ? close(inp.value) : flash(inp)) }, t('save')))]);
    if (!to) return;
    try { await call('stock.fixExpiry', { item_id: r.item.item_id, from: r.expiry, to }); toast(t('saved'), 'ok'); await Data.refresh(); refill(); }
    catch (e) { toast(errText(e), 'err'); }
  }
  // the storekeeper asks; distribution approves, then the quantity leaves the stock
  const waiting = () => (Data.boot || {}).disposals || [];
  const waitingOf = (r) => waiting().find((d) => d.item_id === r.item.item_id);
  async function disposeExpired(r) {
    const note = h('input.input', { type: 'text', maxlength: 200 });
    const ok = await dialog((close) => [h('h3', t('exp_dispose_title')), h('p', h('bdi', Data.nameOf(r.item)), ' · ', Data.fmtStore(r.item, r.qty, fmtNum), ' · ', fmtDate(r.expiry)),
      h('p.err-text', t('exp_dispose_help')), h('label.field', h('span', t('note_optional')), note),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        h('button.btn.danger', { type: 'button', onclick: () => close(true) }, t('exp_dispose_go')))]);
    if (!ok) return;
    try { await call('stock.disposeExpired', { item_id: r.item.item_id, expiry: r.expiry, note: note.value, client_id: 'expdisp-' + r.item.item_id + '-' + r.expiry + '-' + Date.now() }); toast(t('exp_dispose_sent'), 'ok'); await Data.refresh(); refill(); drawDisposals(); }
    catch (e) { toast(errText(e), 'err'); }
  }
  // distribution: the requests waiting, approved or refused here
  const canDecide = Data.can('stock.disposalDecide');
  const disposalsCard = h('div.card.disposals', { hidden: true });
  async function decide(d, approve) {
    let note = '';
    if (!approve) {
      const inp = h('input.input', { type: 'text', maxlength: 200 });
      note = await dialog((close) => [h('h3', t('disp_refuse_title')), h('p', h('bdi', Data.nameOf(Data.items.get(d.item_id) || { name: d.item_id })), ' · ', fmtNum(d.qty) + ' ' + d.unit),
        h('label.field', h('span', t('return_reason')), inp),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn.danger', { type: 'button', onclick: () => (inp.value.trim() ? close(inp.value.trim()) : flash(inp)) }, t('disp_refuse')))]);
      if (!note) return;
    }
    try { await call('stock.disposalDecide', { disposal_id: d.disposal_id, approve, note }); toast(t('saved'), 'ok'); await Data.refresh(); drawDisposals(); refill(); }
    catch (e) { toast(errText(e), 'err'); await Data.refresh(); drawDisposals(); }
  }
  function drawDisposals() {
    const list = canDecide ? waiting() : [];
    disposalsCard.hidden = !list.length;
    disposalsCard.replaceChildren(h('div.card-head', h('h2', t('disp_waiting')), h('b.num', String(list.length))),
      h('p.muted', t('disp_waiting_help')),
      h('div.table-wrap', h('table', h('tbody', list.map((d) => {
        const it = Data.items.get(d.item_id) || { name: d.item_id };
        return h('tr', h('td.wrap', h('bdi', Data.nameOf(it)), ' ', it.store ? storePill(Data.storeOf(it)) : '', d.note ? h('small.muted', ' · ' + d.note) : ''),
          h('td.num', fmtNum(d.qty) + ' ' + d.unit), h('td', fmtDate(d.expiry)), h('td', h('small.muted', d.requested_name)),
          h('td.exp-acts', h('button.btn.small', { type: 'button', onclick: () => decide(d, true) }, t('disp_approve')),
            h('button.btn.secondary.small', { type: 'button', onclick: () => decide(d, false) }, t('disp_refuse'))));
      })))));
  }
  function showAlerts(tab) {
    alertTitle.textContent = t(tab === 'low' ? 'kpi_low' : 'kpi_exp');
    alertNote.hidden = true;
    if (tab === 'low') {
      alertHead.replaceChildren(h('tr', h('th', t('item')), h('th', t('available')), h('th', t('min_stock'))));
      const rows = Data.lowStock().filter((r) => inStore(r.item));
      alertBody.replaceChildren(...(rows.length ? rows.map((r) => h('tr', { class: canEditMin ? 'click' : '', onclick: canEditMin ? () => editMin(r.item) : null },
        h('td.wrap', h('bdi', Data.nameOf(r.item)), ' ', storePill(Data.storeOf(r.item))), h('td.num.qty-neg', Data.fmtStore(r.item, r.qty, fmtNum)), h('td.num', Data.fmtStore(r.item, r.min, fmtNum))))
        : [h('tr', h('td.empty', { colspan: 3 }, t('no_low')))]));
    } else {
      alertHead.replaceChildren(h('tr', h('th', t('item')), h('th', t('balance')), h('th', t('expiry'))));
      const rows = Data.expiring(30).filter((r) => inStore(r.item));
      alertNote.hidden = !rows.some((r) => r.left < 0);
      alertNote.textContent = '⚠ ' + t('exp_held_note');
      alertBody.replaceChildren(...(rows.length ? rows.map((r) => h('tr', { class: r.left < 0 ? 'exp-row' : '' },
        h('td.wrap', h('bdi', Data.nameOf(r.item)), ' ', storePill(Data.storeOf(r.item))), h('td.num', Data.fmtStore(r.item, r.qty, fmtNum)),
        h('td', fmtDate(r.expiry), ' ', h('span', { class: 'pill ' + (r.left < 0 ? 'low' : 'soon') }, r.left < 0 ? t('expired') : t('days_left', { n: r.left })),
          r.left < 0 && (canFix || canDispose) ? h('span.exp-acts',
            canFix ? h('button.btn.secondary.small', { type: 'button', onclick: () => fixExpiry(r) }, t('exp_fix')) : '',
            canDispose ? (waitingOf(r) ? h('span.pill.soon', t('exp_dispose_waiting'))
              : h('button.btn.danger.small', { type: 'button', onclick: () => disposeExpired(r) }, t('exp_dispose'))) : '') : '')))
        : [h('tr', h('td.empty', { colspan: 3 }, t('no_exp')))]));
    }
  }

  // ---------- latest movements: who entered what, from / to whom, and at what price (the admin and
  // purchasing follow the storekeepers' entries here), filtered by receipts / issues
  const prices = Data.can('see_prices');
  const cols = 8 + (prices ? 2 : 0);
  const recentBody = h('tbody', h('tr', h('td.empty', { colspan: cols }, '…')));
  let lastRecent = null;
  const kindTabs = h('div.tabs');
  const drawKindTabs = () => kindTabs.replaceChildren(...[['', 'all'], ['in', 'recent_in'], ['out', 'recent_out']].map(([k, label]) =>
    h('button', { type: 'button', class: recentKind === k ? 'on' : '', onclick: () => { recentKind = k; drawKindTabs(); if (lastRecent) fillRecent(lastRecent); } }, t(label))));
  drawKindTabs();
  const recentCard = h('div.card', h('div.recent-head', h('h2', t('recent')), kindTabs),
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('date')), h('th', t('kind')), h('th', t('party')), h('th', t('item')), h('th', t('qty')),
      prices ? h('th', t('price')) : null, prices ? h('th', t('net_amount')) : null, h('th', t('entered_by')), h('th', t('doc')), h('th', ''))), recentBody)));
  const fillRecent = (res) => {
    lastRecent = res;
    const keep = RECENT_KINDS[recentKind];
    const rows = objects(res).filter((m) => inStore(Data.items.get(m.item_id)) && (!keep || keep.includes(m.kind))).slice(0, 60);
    recentBody.replaceChildren(...(rows.length ? rows.map((m) => {
      const it = Data.items.get(m.item_id);
      const p = Data.parties.get(m.party_id);
      const q = Number(m.qty);
      const priced = m.price !== '' && m.price !== undefined && m.price !== null;
      return h('tr', h('td.num', fmtDate(m.date)), h('td', h('span', { class: 'pill ' + (q >= 0 ? 'in' : 'out') }, t('kind_' + m.kind))),
        h('td.wrap', h('bdi', p ? p.name : m.party_id)), h('td.wrap', h('bdi', it ? Data.nameOf(it) : m.item_id), it ? h('span', ' ', storePill(Data.storeOf(it))) : ''),
        h('td.num', { class: q < 0 ? 'qty-neg' : '' }, m.entry_unit && m.entry_unit !== m.unit ? (q < 0 ? '-' : '') + fmtNum(m.entry_qty) + ' ' + m.entry_unit
          : it && q ? (q < 0 ? '-' : '') + Data.fmtStore(it, Math.abs(q), fmtNum) : fmtNum(q) + ' ' + (m.unit || '')),
        prices ? h('td.num', priced ? money(m.price) + (m.per ? ' / ' + m.per : '') : '') : null,
        prices ? h('td.num', money(m.final_amount !== '' ? m.final_amount : m.amount)) : null,
        h('td', enteredBy(m)), h('td.num', m.doc_no || ''), h('td.muted', m.updated_at ? h('small', { title: t('edited') }, '✎') : ''));
    }) : [h('tr', h('td.empty', { colspan: cols }, t('no_rows')))]));
  };

  const requestsNote = h('div');
  // the folding parts below the cards (today's takings, the day's orders): one open at a time with the cards' tables
  const folds = [];
  const fold = (det, key) => {
    det.dataset.panel = key;
    det.addEventListener('toggle', () => { if (det.open && panel !== key) open(key); else if (!det.open && panel === key) open(''); });
    folds.push(det);
    return det;
  };
  function open(key) {
    panel = key;
    kpis.querySelectorAll('.kpi').forEach((b) => { b.classList.toggle('on', b.dataset.panel === key); b.setAttribute('aria-expanded', String(b.dataset.panel === key)); });
    folds.forEach((d) => { if (d.open !== (d.dataset.panel === key)) d.open = d.dataset.panel === key; });
    const card = kpis.querySelector('.kpi[data-panel="' + key + '"]');
    hint.hidden = !!key;
    if (key === 'low' || key === 'exp') showAlerts(key);
    panelBox.replaceChildren(...(key === 'items' ? [lookup] : key === 'low' || key === 'exp' ? [alerts] : key === 'today' ? [recentCard] : []));
    // a card's table opens right under the row of that card (2 cards a row on a phone, 4 on a computer)
    if (card) {
      const cards = [...kpis.querySelectorAll('.kpi')];
      const cols = Math.max(1, getComputedStyle(kpis).gridTemplateColumns.split(' ').filter(Boolean).length);
      const i = cards.indexOf(card);
      cards[Math.min(cards.length, (Math.floor(i / cols) + 1) * cols) - 1].after(panelBox);
      panelBox.hidden = false;
    } else panelBox.hidden = true;
    if (key === 'items') search.focus();
    if (card) panelBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  // a press anywhere outside the open part folds it (not in a dialog it opened, nor on the store buttons)
  const outside = (e) => {
    // this drawing of the dashboard was replaced (the screen opened again): its listener goes
    if (!kpis.isConnected) { document.removeEventListener('click', outside, true); return; }
    if (!panel || !e.isTrusted || !e.target.isConnected) return;
    if (e.target.closest('.dialog-back, .toast, .dash-stores, .kpi, .panel-box, details[open]')) return;
    open('');
  };
  document.addEventListener('click', outside, true);
  drawStoreTabs();
  updateCards();
  // today's takings per shop: the cash of the shifts ended today, and the shifts still open
  const tk = (Data.boot || {}).takings_today || [];
  const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const takingsCard = tk.length ? fold(h('details.card.takings-today.fold', h('summary.card-head', h('h2', t('takings_today')),
    h('b.num', money(tk.reduce((a, x) => a + x.amount, 0)) + ' QR')),
    h('div.table-wrap', h('table', h('tbody', tk.sort((a, b) => b.amount - a.amount).map((x) => h('tr',
      h('td.wrap', h('bdi', (Data.parties.get(x.shop_party_id) || {}).name || x.shop_party_id)), h('td.num', money(x.amount) + ' QR'),
      h('td', h('small.muted', (x.sheet ? t('takings_sheet') : t('takings_shifts', { n: x.shifts })) + (x.open ? ' · ' + t('takings_open', { n: x.open }) : ''))))))))), 'takings') : null;
  const dayCard = Data.can('dash.dayorders') ? fold(dayOrders(), 'dayo') : null;
  drawDisposals();
  root.replaceChildren(...[requestsNote, disposalsCard, choices.length ? storeBar : '', kpis, takingsCard, dayCard, hint, panelBox].filter((x) => x !== null));
  fillLookup();
  open(panel);

  // movements: cached copy first (offline), then the server
  const cached = await kv.get('recent');
  if (cached) { fillRecent(cached.recent); if (cached.todays) { todays = cached.todays; updateCards(); } }
  try {
    const today = Data.todayIso();
    const [recent, todayRows] = await Promise.all([
      call('movements.query', { limit: 250, kinds: ['RECEIPT', 'ISSUE', 'SUPPLIER_RETURN', 'DEPT_RETURN', 'DISPOSAL', 'PROD_CONSUME', 'PROD_OUTPUT'] }),
      call('movements.query', { from: today, to: today }),
    ]);
    todays = todayRows;
    updateCards();
    fillRecent(recent);
    kv.set('recent', { recent, todays });
    // department requests waiting for this user (lines to give, or their own requests to answer)
    const open = Data.can('nav.requests') ? Number(Data.boot.requests_todo) || 0 : 0;
    requestsNote.replaceChildren(open ? h('div.card', h('a.link', { href: '#/requests' }, t('open_requests', { n: open }))) : '');
  } catch (e) {
    if (!cached) { kToday.textContent = '–'; recentBody.replaceChildren(h('tr', h('td.empty', { colspan: cols }, errText(e)))); }
  }

  async function editMin(item) {
    const val = await dialog((close) => {
      const inp = trackFilled(h('input.input.num#min', { type: 'number', min: 0, step: 'any', value: Number(item.min_stock) || 0 }));
      const err = h('p.err-text', '');
      const save = async () => {
        if (inp.value === '' || Number(inp.value) < 0) { flash(inp); return; }
        try {
          await call('items.save', { item_id: item.item_id, name: item.name, min_stock: Number(inp.value) });
          close(Number(inp.value));
        } catch (e) { err.textContent = errText(e); flash(inp); }
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      return [h('h3', t('edit_min_for', { name: '' }), h('bdi', Data.nameOf(item))), h('small.muted', t('min_stock_in', { u: item.unit })), inp, err,
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn', { type: 'button', onclick: save }, t('save')))];
    });
    if (val === undefined) return;
    toast(t('saved'), 'ok');
    await Data.refresh();
  }
}

// ---------- the day's orders of every shop, added up item by item (requested → received), each item opening its shops
const secParts = (n) => { const m = /^\s*section\s*\(([^)]+)\)\s*(.+)$/i.exec(String(n || '')); return m ? { en: m[2].trim(), ar: m[1].trim() } : { en: String(n || ''), ar: String(n || '') }; };
function dayOrders() {
  if (!dayDate) dayDate = Data.todayIso();
  const shopName = (id) => (Data.parties.get(id) || {}).name || id;
  const date = h('input.input', { type: 'date', value: dayDate, onchange: () => { dayDate = date.value || Data.todayIso(); load(); } });
  const sum = h('small.muted');
  const box = h('div.table-wrap.dayo-box', h('p.empty', '…'));
  let last = null;
  const xlsBtn = h('button.btn.secondary.small', { type: 'button', disabled: true, onclick: () => excel() }, t('save_excel'));
  const det = h('details.card.dayo.fold', { ontoggle: () => { if (det.open && !last) load(); } },
    h('summary.card-head', h('h2', t('dayo_title')), sum),
    h('div.dayo-bar', h('label', t('dayo_date'), ' ', date), xlsBtn), box);
  const item = (r) => (r.item_id ? Data.items.get(r.item_id) : null);
  const name = (r) => { const it = item(r); return it ? Data.nameOf(it) : r.description || r.item_id; };
  const q = (r, v) => { const it = item(r); if (!it) return fmtNum(v) + ' ' + (r.unit || ''); const [x, u] = Data.inStoreUnit(it, v); return fmtNum(x) + ' ' + u; };
  const group = (r) => {
    const it = item(r);
    if (!it) return { k: '9', label: t('ld_special') };
    const st = Data.storeOf(it);
    if (st === 'FINAL') { const p = it.dept ? Data.parties.get(it.dept) : null; const n = secParts(p ? p.name : it.dept || ''); return { k: '1|' + n.en, label: (getLang() === 'ar' ? n.ar : n.en) || t('store_FINAL') }; }
    return { k: '5|' + st, label: t('store_' + st) };
  };
  // less than requested in red ▼, more in blue ▲
  // nothing received yet (the order is still on its way): a dash, not a shortage
  // c: what it is compared with (the item, or the item in one shop); r: the item (its unit)
  const mk = (c, v, r) => h('td.num', { class: v < c.qty ? 'q-lt' : v > c.qty ? 'q-gt' : '' }, q(r, v), v < c.qty ? ' ▼' : v > c.qty ? ' ▲' : '');
  const rc = (c, v, r) => (v ? mk(c, v, r) : h('td.num.muted', '–'));
  const COLS = ['dayo_req', 'dayo_appr', 'dayo_issued', 'dayo_loaded', 'dayo_recv'];
  function draw(res) {
    last = res;
    xlsBtn.disabled = !res.rows.length;
    sum.textContent = t('dayo_sum', { o: res.orders, s: res.shops });
    if (!res.rows.length) { box.replaceChildren(h('p.empty', t('no_rows'))); return; }
    const body = [];
    let g0 = null;
    res.rows.map((r) => ({ r, g: group(r) })).sort((a, b) => a.g.k.localeCompare(b.g.k) || name(a.r).localeCompare(name(b.r))).forEach(({ r, g }) => {
      if (g.k !== g0) { g0 = g.k; body.push(h('tr.ld-group', h('td', { colspan: 6 }, g.label))); }
      const sub = r.shops.sort((a, b) => shopName(a.shop).localeCompare(shopName(b.shop))).map((s) => h('tr.dayo-shop', { hidden: true },
        h('td.wrap', '↳ ', h('bdi', shopName(s.shop)), ' ', h('small.muted', s.orders.join(', '))),
        h('td.num', q(r, s.qty)), mk(s, s.approved, r), mk(s, s.issued, r), mk(s, s.loaded, r), rc(s, s.received, r)));
      const row = h('tr.dayo-item', { onclick: () => { const open = sub[0] && sub[0].hidden; sub.forEach((x) => { x.hidden = !open; }); row.classList.toggle('on', open); } },
        h('td.wrap', h('bdi', name(r)), ' ', h('small.muted', '(' + r.shops.length + ')')),
        h('td.num', h('b', q(r, r.qty))), mk(r, r.approved, r), mk(r, r.issued, r), mk(r, r.loaded, r), rc(r, r.received, r));
      body.push(row, ...sub);
    });
    box.replaceChildren(h('table.table.dayo-table', h('thead', h('tr', h('th', t('item')), ...COLS.map((c) => h('th.num', t(c))))), h('tbody', body)));
  }
  async function load() {
    box.replaceChildren(h('p.empty', '…'));
    try { draw(await call('orders.daySum', { date: dayDate })); } catch (e) { box.replaceChildren(h('p.empty', errText(e))); }
  }
  function excel() {
    if (!last) return;
    const rows = [];
    last.rows.map((r) => ({ r, g: group(r) })).sort((a, b) => a.g.k.localeCompare(b.g.k) || name(a.r).localeCompare(name(b.r))).forEach(({ r, g }) => {
      const it = item(r);
      const u = (v) => (it ? Data.inStoreUnit(it, v)[0] : v);
      const unit = it ? Data.inStoreUnit(it, 1)[1] : r.unit;
      rows.push([g.label, name(r), t('dayo_all'), unit, u(r.qty), u(r.approved), u(r.issued), u(r.loaded), u(r.received)]);
      r.shops.forEach((s) => rows.push([g.label, name(r), shopName(s.shop), unit, u(s.qty), u(s.approved), u(s.issued), u(s.loaded), u(s.received)]));
    });
    const blob = reportToXlsx({ title: t('dayo_title') + ' ' + last.date, subtitle: t('dayo_sum', { o: last.orders, s: last.shops }), rtl: getLang() === 'ar',
      company: 'ALAKER SWEETS', columns: [{ label: t('dayo_group'), type: 't' }, { label: t('item'), type: 't' }, { label: t('shop'), type: 't' }, { label: t('unit'), type: 't' }]
        .concat(COLS.map((c) => ({ label: t(c), type: 'n' }))), rows });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'day-orders_' + last.date + '.xlsx' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return det;
}
