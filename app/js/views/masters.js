// Items, suppliers/departments and recipes. Changes need a connection (saved directly).
// Renaming changes one cell: every movement keeps pointing at the same ID.
import { call } from '../api.js';
import { Data } from '../data.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { combo, field, storePill } from '../components.js';
import { STORES } from '../data.js';
import { readXlsx } from '../xlsx-read.js';
import { reportToXlsx } from '../xlsx.js';
import { shrink } from '../photos.js';

let tab = 'items';
let cleanup = null;
let openPartyId = '';

/** Opens «Materials & suppliers – Parties» on one party's card (from the LPO send dialog: a missing phone or e-mail). */
export function openParty(id) {
  tab = 'parties';
  openPartyId = id || '';
  if (location.hash === '#/masters') window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/masters';
}

export function render(root) {
  if (cleanup) cleanup();
  // tabs and renames follow the user's ticks, tab by tab
  const tabs = h('div.tabs');
  const body = h('div');
  const names = { items: t('items'), parties: t('parties'), locations: t('locations'), units: t('units'), recipes: t('recipes') };
  const may = (k) => Data.can('tab.' + k);
  if (!may(tab)) tab = Object.keys(names).find(may) || 'items';
  Object.keys(names).filter(may).forEach((k) =>
    tabs.append(h('button', { type: 'button', class: k === tab ? 'on' : '', onclick: () => { tab = k; render(root); } }, names[k])));
  root.replaceChildren(h('div.card', h('div.card-head', h('h2', t('masters')), tabs), body));
  ({ items, parties, locations, units, recipes })[tab](body, Data.can('rename.' + tab));
}

function watch(fill) {
  window.addEventListener('moro:data', fill);
  cleanup = () => { window.removeEventListener('moro:data', fill); cleanup = null; };
}

export function dispose() { if (cleanup) cleanup(); }

// the window closes as soon as the server has saved; the data on the device is read again in the background
// (the list follows when it arrives) instead of keeping the window open for a second slow request
const refreshSoon = (then) => Data.refresh().then(() => { if (then) then(); }).catch(() => { /* the next sync */ });
async function save(action, payload, close, err, after) {
  try {
    await call(action, payload);
    toast(t('saved'), 'ok');
    close(true);
    if (after) after();
    refreshSoon();
  } catch (e) { err.textContent = errText(e); }
}

function items(body, isAdmin) {
  const canMin = Data.can('min_stock');
  const search = trackFilled(h('input.input#m-search', { type: 'search', placeholder: t('items_search_hint') }));
  const showInactive = h('input#m-inactive', { type: 'checkbox' });
  // final products without a picture (the picture behind their card in the order)
  const noPicOnly = h('input#m-nopic', { type: 'checkbox' });
  // the star: a most-ordered item, shown first on the cashier's "My order"
  const star = (i) => {
    const can = Data.can('items.feature');
    if (!can && i.featured !== true) return null;
    return h('button.item-star' + (i.featured === true ? '.on' : ''), { type: 'button', title: t('item_featured'), 'aria-pressed': String(i.featured === true), disabled: !can,
      onclick: async (e) => {
        e.stopPropagation();
        // shown at once; saved in the background (put back if the server refuses)
        const btn = e.currentTarget, on = i.featured !== true;
        const show = (v) => { i.featured = v; btn.classList.toggle('on', v); btn.textContent = v ? '★' : '☆'; btn.setAttribute('aria-pressed', String(v)); };
        show(on);
        try { await call('items.feature', { item_id: i.item_id, on }); }
        catch (ex) { if (i.featured === on) show(!on); toast(errText(ex), 'err'); }
      } }, i.featured === true ? '★' : '☆');
  };
  // 📷 on every item that has a picture (products and store materials); "no picture" is pointed out only on products
  const picMark = (i) => (i.online_photo ? h('span.pic-mark.has', { title: t('item_pic') }, '📷') : Data.storeOf(i) === 'FINAL' || noPicOnly.checked ? h('span.pill.low.pic-mark', t('no_pic')) : null);
  // by department, or by store (the four material stores)
  const deptFilter = h('select.input#m-dept', h('option', { value: '' }, t('all_depts')),
    h('optgroup', { label: t('departments') }, Data.producingDepts().map((p) => h('option', { value: p.party_id }, p.name))),
    h('optgroup', { label: t('m_stores') }, ['CHILLED', 'DRY', 'PACK', 'CLEAN', 'EQUIP', 'FINAL'].map((s) => h('option', { value: 'st:' + s }, t('store_' + s)))));
  // the finished products store: only those received into it (Receive goods), not those made and sent out at once
  const byFilter = (i) => !deptFilter.value || (deptFilter.value.startsWith('st:') ? Data.storeOf(i) === deptFilter.value.slice(3) && Data.inStoreRecord(i) : String(i.dept || '') === deptFilter.value);
  // by generic material (the brands classed under it), or the raw materials not classed yet
  const famCount = {};
  Data.items.forEach((i) => { if (i.family_id) famCount[i.family_id] = (famCount[i.family_id] || 0) + 1; });
  const famFilter = h('select.input#m-fam', h('option', { value: '' }, t('m_all_families')), h('option', { value: '-' }, t('m_no_family')),
    [...Data.families.values()].filter((f) => famCount[f.family_id]).sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)))
      .map((f) => h('option', { value: f.family_id }, Data.nameOf(f) + ' (' + famCount[f.family_id] + ')')));
  const byFamily = (i) => !famFilter.value || (famFilter.value === '-' ? !i.family_id && Data.storeOf(i) !== 'FINAL' : String(i.family_id || '') === famFilter.value);
  const tb = h('tbody');
  // the price as the loading invoice takes it: a final product's fixed price; a store item's last purchase price
  // (per stock unit), else the price set on it
  const showPrice = Data.can('see_prices') || Data.can('final_price');
  let lastCosts = {}, finalCosts = {};
  const set = (i) => (i.final_price === '' || i.final_price === undefined || i.final_price === null ? '' : Number(i.final_price));
  // (a final product with no price: its cost, as the invoice takes it)
  const priceOf = (i) => (Data.storeOf(i) !== 'FINAL' && i.item_id in lastCosts ? Math.round(lastCosts[i.item_id] * 1000) / 1000
    : set(i) === '' && i.item_id in finalCosts ? Math.round(finalCosts[i.item_id] * 100) / 100 : set(i));
  // the price list of the department chosen (or of every department), printed
  // the columns printed are chosen first (remembered on this device)
  const PRINT_COLS = [['id', 'ID', (i) => i.item_id], ['name', 'Product', (i) => i.name], ['name_ar', 'الاسم', (i) => i.name_ar || ''],
    ['unit', 'Unit', (i) => i.unit], ['price', 'Price', (i) => (priceOf(i) === '' ? '—' : fmtNum(priceOf(i)))]];
  const choosePrint = async () => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('moro.priceCols') || 'null'); } catch (e) { /* none */ }
    const boxes = PRINT_COLS.map(([k]) => h('input', { type: 'checkbox', checked: !saved || saved.includes(k) }));
    const cols = await dialog((close) => [h('h3', t('price_list_print')), h('p', t('price_list_cols')),
      h('div.pcols', PRINT_COLS.map(([k, label], ix) => h('label.check', boxes[ix], ' ', t('pcol_' + k)))),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        ...['xlsx', 'print'].map((mode) => h('button.btn' + (mode === 'xlsx' ? '.secondary' : ''), { type: 'button', onclick: () => { const on = PRINT_COLS.filter((c, ix) => boxes[ix].checked).map((c) => c[0]); if (on.length) close({ on, mode }); else flash(boxes[0]); } },
          mode === 'xlsx' ? t('save_excel') : t('print'))))]);
    if (!cols) return;
    try { localStorage.setItem('moro.priceCols', JSON.stringify(cols.on)); } catch (e) { /* private mode */ }
    (cols.mode === 'xlsx' ? excelPrices : printPrices)(PRINT_COLS.filter((c) => cols.on.includes(c[0])));
  };
  // the products of the department chosen (or of every department), or of a store
  const priceGroups = () => {
    const st = deptFilter.value.startsWith('st:') ? deptFilter.value.slice(3) : '';
    const depts = st ? [{ party_id: '', name: t('store_' + st) }] : deptFilter.value ? [Data.parties.get(deptFilter.value)].filter(Boolean) : Data.producingDepts();
    return depts.map((d) => ({ d, rows: [...Data.items.values()].filter((i) => i.active === true && (st ? Data.storeOf(i) === st : String(i.dept || '') === d.party_id))
      .sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.rows.length);
  };
  // the same list as an Excel file: one sheet, the department in the first column
  const excelPrices = (cols) => {
    const groups = priceGroups();
    if (!groups.length) { toast(t('price_list_empty'), 'err'); return; }
    const rows = [];
    groups.forEach((g) => g.rows.forEach((i) => rows.push([g.d.name, ...cols.map(([k, , v]) => (k === 'price' ? (priceOf(i) === '' ? '' : priceOf(i)) : v(i)))])));
    const blob = reportToXlsx({ title: 'Price list', subtitle: deptFilter.value ? groups[0].d.name : 'All departments', company: 'ALAKER SWEETS',
      columns: [{ label: 'Department', type: 't' }].concat(cols.map(([k, label]) => ({ label, type: k === 'price' ? 'm' : 't' }))), rows });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'price-list_' + Data.todayIso() + '.xlsx' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const printPrices = (cols) => {
    const groups = priceGroups();
    if (!groups.length) { toast(t('price_list_empty'), 'err'); return; }
    const area = h('div#print-area', { dir: 'ltr' }, h('div.pr-company', 'ALAKER SWEETS'), h('div.pr-sub', 'Inventory Management System'),
      h('div.pr-title', 'Price list'), h('div.pr-meta', h('b', deptFilter.value ? groups[0].d.name : 'All departments'), h('span', 'Printed: ' + new Date().toLocaleString('en-GB'))),
      groups.map((g) => [groups.length > 1 ? h('div.pr-title', g.d.name) : null,
        h('table.pr-table', h('thead', h('tr', cols.map((c) => h('th', c[1])))),
          h('tbody', g.rows.map((i) => h('tr', cols.map(([k, , v]) => h('td', k === 'price' ? { class: 'num' } : k === 'name_ar' ? { dir: 'rtl' } : {}, v(i))))))),
        h('div.pr-count', 'Number of products: ' + g.rows.length)]));
    document.body.append(area);
    const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const counts = h('div.item-counts');
  // the search finds the item number (ID) too: I0689, or the number alone (689)
  const byId = (i, q) => /^\d+$/.test(q) && Number(String(i.item_id).replace(/\D/g, '')) === Number(q);
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    const rows = [...Data.items.values()].filter((i) => (showInactive.checked || i.active === true) && (!q || (i.name + ' ' + (i.name_ar || '') + ' ' + i.item_id).toLowerCase().includes(q) || byId(i, q))
      && byFilter(i) && byFamily(i) && (!noPicOnly.checked || !i.online_photo))
      .sort((a, b) => a.name.localeCompare(b.name));
    // how many items are shown, in each store and in all
    const per = {}; rows.forEach((i) => { const s = Data.storeOf(i); per[s] = (per[s] || 0) + 1; });
    counts.replaceChildren(...STORES.filter((s) => per[s]).map((s) => h('span.item-count', t('store_' + s), ': ', h('b', fmtNum(per[s])))),
      h('span.item-count', t('items_total'), ': ', h('b', fmtNum(rows.length))));
    tb.replaceChildren(...rows.map((i) => h('tr.click', { onclick: () => edit(i) },
      h('td.num', i.item_id), h('td.wrap', star(i), h('bdi', i.name), ' ', picMark(i), i.name_ar ? h('small.muted.name-ar', h('bdi', i.name_ar)) : null), h('td', storePill(Data.storeOf(i))),
      h('td', i.unit), h('td.nowrap', (() => { const s = Data.storeUnit(i); return s.f === 1 ? h('span.muted', '—') : h('span', s.u, h('small.muted', ' = ' + fmtNum(Math.round(s.f * 1e6) / 1e6) + ' ' + i.unit)); })()), showPrice ? h('td.num', priceOf(i) === '' ? '' : fmtNum(priceOf(i))) : null, h('td.num', fmtNum(Data.qty(i.item_id))),
      h('td', i.active === true ? '' : h('span.pill.out', t('inactive'))))));
  };
  search.addEventListener('input', fill);
  if (showPrice) call('items.lastCosts', {}).then((r) => { lastCosts = (r && r.costs) || {}; finalCosts = (r && r.final_costs) || {}; fill(); }).catch(() => {});
  showInactive.addEventListener('change', fill);
  noPicOnly.addEventListener('change', fill);
  deptFilter.addEventListener('change', fill);
  famFilter.addEventListener('change', fill);
  watch(fill);

  const edit = (it) => dialog((close) => {
    const name = trackFilled(h('input.input#e-name', { value: it ? it.name : '', disabled: it && !isAdmin }));
    // shown to Arabic users instead of the name (the name stays the item's name in the data and the reports)
    const nameAr = trackFilled(h('input.input#e-name-ar', { value: it ? it.name_ar || '' : '', dir: 'rtl', disabled: it && !Data.can('rename.items') }));
    const cat = storeSelect('e-cat', it ? Data.storeOf(it) : 'DRY', it && !isAdmin);
    // a final product is made by one department: its shop-order lines go to that department
    const deptSel = h('select.input#e-dept', { disabled: it && !Data.can('rename.items') }, h('option', { value: '' }, '—'),
      Data.producingDepts().map((p) => h('option', { value: p.party_id }, p.name)));
    deptSel.value = it ? it.dept || '' : '';
    const deptField = field(t('made_by_dept'), deptSel);
    const showDept = () => { deptField.hidden = cat.value !== 'FINAL'; };
    cat.addEventListener('change', showDept);
    showDept();
    const unit = combo({ id: 'e-unit', options: () => Data.unitOptions(it && it.unit) });
    // a raw material is classed in a generic material (family), with what one of its units holds; a new one can be made here
    const RAW = ['DRY', 'CHILLED'];
    const canFam = Data.can('add_items') || Data.can('rename.items') || Data.can('families.save');
    const famSel = h('select.input#e-fam', { disabled: !canFam }, h('option', { value: '' }, '—'),
      [...Data.families.values()].filter((f) => f.active === true || (it && f.family_id === it.family_id)).sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)))
        .map((f) => h('option', { value: f.family_id }, Data.nameOf(f) + ' (' + f.unit + ')')),
      h('option', { value: 'new' }, '+ ' + t('fam_new')));
    famSel.value = it ? String(it.family_id || '') : '';
    const nfName = trackFilled(h('input.input#e-nf-name', { placeholder: 'Vegetable ghee', dir: 'ltr' }));
    const nfAr = trackFilled(h('input.input#e-nf-ar', { placeholder: 'سمنة نباتية', dir: 'rtl' }));
    const nfUnit = trackFilled(h('input.input#e-nf-unit', { value: 'KG', dir: 'ltr' }));
    const newBox = h('div.form-grid', field(t('fam_name'), nfName, { wide: true }), field(t('fam_name_ar'), nfAr, { wide: true }), field(t('fam_unit'), nfUnit));
    const famFactor = trackFilled(h('input.input.num#e-fam-factor', { type: 'number', min: 0, step: 'any', disabled: !canFam,
      value: it && it.family_factor !== undefined && it.family_factor !== '' ? it.family_factor : '' }));
    const factorLbl = h('label', { for: 'e-fam-factor' });
    const famUnit = () => famSel.value === 'new' ? (nfUnit.value.trim().toUpperCase() || 'KG') : ((Data.families.get(famSel.value) || {}).unit || '…');
    const drawFam = () => {
      newBox.hidden = famSel.value !== 'new';
      factorLbl.textContent = t('fam_factor', { f: famUnit(), u: (unit.input.value.trim().toUpperCase() || '…') });
    };
    const famField = h('div.fam-field', field(t('fam_word_title'), famSel), newBox, h('div.field', factorLbl, famFactor), h('small.muted', t('fam_item_help')));
    const showFam = () => { famField.hidden = !RAW.includes(cat.value) && !(it && it.family_id); };
    [famSel, nfUnit].forEach((x) => x.addEventListener('input', drawFam));
    famSel.addEventListener('change', drawFam);
    unit.input.addEventListener('input', drawFam);
    unit.input.addEventListener('change', drawFam);
    cat.addEventListener('change', showFam);
    drawFam(); showFam();
    if (it) { unit.set(it.unit); unit.input.readOnly = true; unit.input.classList.add('locked'); }
    const convertBtn = it && Data.can('items.convertUnit') ? h('button.link', { type: 'button', onclick: () => ok(() => convertUnit(Data.items.get(it.item_id) || it)) }, t('change_stock_unit')) : null;
    // an item kept in its larger unit (TIN while KG exists): the admin moves it to the smallest unit once
    const smaller = it ? Data.packsOf(it).filter((x) => x.factor < 1).sort((a, b) => a.factor - b.factor)[0] : null;
    const toBaseBtn = smaller && Data.can('items.convertUnit')
      ? h('div.notice', t('base_not_smallest', { u: smaller.unit }), ' ',
        h('button.link', { type: 'button', onclick: () => ok(() => convertUnit(Data.items.get(it.item_id) || it, { new_unit: smaller.unit, factor: Math.round((1 / smaller.factor) * 1e6) / 1e6 })) }, t('make_base', { u: smaller.unit })))
      : null;
    const min = trackFilled(h('input.input.num#e-min', { type: 'number', min: 0, step: 'any', value: it ? Number(it.min_stock) || 0 : 0, disabled: !canMin }));
    const active = h('input#e-active', { type: 'checkbox', checked: !it || it.active === true, disabled: !isAdmin });
    const canPack = Data.can('packaging');
    // the purchase unit (carton, box…) with how many stock units it holds; reports and the dashboard use it
    const allPacks = it ? Data.packsOf(it) : [];
    // the larger unit of the item (BOX = 12 PC); the base unit is always the smallest
    // (it may hold one stock unit or less than one too: 1 PC = 0.5 KG)
    const cur = allPacks.find((x) => x.unit === String((it && it.report_unit) || '').toUpperCase())
      || allPacks.find((x) => x.unit === String((it && it.store_unit) || '').toUpperCase())
      || allPacks.find((x) => x.factor > 1) || allPacks[0] || null;
    const r6 = (n) => Math.round(n * 1e6) / 1e6;
    const buyUnit = trackFilled(h('input.input#e-buyunit', { value: cur ? cur.unit : '', placeholder: 'BOX', dir: 'ltr', disabled: !canPack, autocomplete: 'off' }));
    const buyQty = trackFilled(h('input.input.num#e-buyqty', { type: 'number', min: 0, step: 'any', value: cur ? r6(cur.factor) : '', placeholder: '12', disabled: !canPack }));
    const stockLbl = h('span.buy-stock', it ? it.unit : '');
    // display units: chosen from the item's two units only
    const role = (Data.user && Data.user.role) || '';
    const buyShow = h('select.input#e-buyshow', { disabled: !canPack || role === 'storekeeper' });
    const storeShow = h('select.input#e-storeshow', { disabled: !canPack || role === 'purchasing' });
    const fillShow = () => {
      const base = unit.input.value.trim().toUpperCase(), big = buyUnit.value.trim().toUpperCase();
      const opts = [base, ...(big && big !== base ? [big] : [])].filter(Boolean);
      [[buyShow, (it && it.report_unit) || ''], [storeShow, (it && it.store_unit) || '']].forEach(([s, saved]) => {
        const keep = s.options.length ? s.value : String(saved).toUpperCase();
        s.replaceChildren(...opts.map((u) => h('option', { value: u }, u)));
        s.value = opts.includes(keep) ? keep : base;
      });
    };
    unit.input.addEventListener('input', () => { stockLbl.textContent = unit.input.value.trim().toUpperCase(); fillShow(); });
    unit.input.addEventListener('change', () => { stockLbl.textContent = unit.input.value.trim().toUpperCase(); fillShow(); });
    buyUnit.addEventListener('input', fillShow);
    fillShow();
    // the item's picture (shown faintly behind its card in the cashier's order and on the online page):
    // seen here, replaced or removed at once (not with Save)
    const canPic = it && (Data.can('rename.items') || Data.can('final_price'));
    const picBox = h('div.item-pic');
    const drawPic = (id) => {
      const img = h('img.item-pic-img', { alt: '', hidden: true });
      const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
      const status = h('small.muted', id ? '…' : t('item_pic_none'));
      file.addEventListener('change', async () => {
        const f = file.files[0];
        if (!f) return;
        status.textContent = '…';
        try {
          const data = await shrink(f);
          const r = await call('items.setPhoto', { item_id: it.item_id, photo: data });
          it.online_photo = r.photo; const cached = Data.items.get(it.item_id); if (cached) cached.online_photo = r.photo;
          toast(t('saved'), 'ok'); drawPic(r.photo);
        } catch (e) { status.textContent = ''; toast(errText(e), 'err'); }
      });
      const remove = h('button.link.err-text', { type: 'button', hidden: !id, onclick: async () => {
        if (!(await dialog((close) => [h('p', t('item_pic_remove_confirm')), h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn.danger', { type: 'button', onclick: () => close(true) }, t('item_pic_remove')))]))) return;
        try {
          await call('items.setPhoto', { item_id: it.item_id, photo: '' });
          it.online_photo = ''; const cached = Data.items.get(it.item_id); if (cached) cached.online_photo = '';
          toast(t('saved'), 'ok'); drawPic('');
        } catch (e) { toast(errText(e), 'err'); }
      } }, t('item_pic_remove'));
      picBox.replaceChildren(img, h('div.item-pic-side', status,
        h('button.btn.secondary.small', { type: 'button', onclick: () => file.click() }, id ? t('item_pic_change') : t('item_pic_add')), remove, file));
      if (id) call('items.photos', { ids: [id] }).then((got) => { if (got && got[id]) { img.src = got[id]; img.hidden = false; status.textContent = ''; } else status.textContent = t('item_pic_none'); }).catch(() => { status.textContent = ''; });
    };
    if (canPic) drawPic(it.online_photo || '');
    // final products: a fixed price per stock unit, set by the admin, used by every receipt
    const canFinal = Data.can('final_price');
    const finalPrice = trackFilled(h('input.input.num#e-fprice', { type: 'number', min: 0, step: 'any', value: it && it.final_price !== undefined ? it.final_price : '', disabled: !canFinal }));
    const costBox = h('div.cost-box');
    // its shelf life in days: the expiry of each production is worked out from it
    const shelf = trackFilled(h('input.input.num#e-shelf', { type: 'number', min: 1, max: 3650, step: 1, inputmode: 'numeric', value: it && it.shelf_days !== undefined ? it.shelf_days : '', disabled: !canFinal }));
    // the product's cost, a field like the others, for every final product (worked out from its recipe)
    costBox.append(h('span.muted', it ? '…' : t('cost_after_save')));
    // the price: a final product's price; a store item's price on the shop invoices when it has no purchase yet
    const priceLbl = h('label', { for: 'e-fprice' }, t('final_price'));
    const priceHelp = h('small.muted', t('store_price_help'));
    const priceField = h('div.field', priceLbl, finalPrice, priceHelp);
    // its own % of the price on the priced loading invoices (empty: the shop's %)
    const invPct = trackFilled(h('input.input.num#e-invpct', { type: 'number', min: 1, max: 1000, step: 'any', inputmode: 'decimal',
      value: it && it.inv_pct !== undefined && it.inv_pct !== null ? it.inv_pct : '', disabled: !canFinal }));
    // its code on the shop invoices (the accounting system's); empty: the MORO id
    const invCode = trackFilled(h('input.input.num#e-invcode', { type: 'text', dir: 'ltr', maxlength: 20, autocomplete: 'off',
      value: it && it.inv_code ? it.inv_code : '', placeholder: it ? it.item_id : '', disabled: !canFinal }));
    const invCodeField = h('div.field', h('label', { for: 'e-invcode' }, t('item_inv_code')), invCode, h('small.muted', t('item_inv_code_help')));
    const finalField = h('div', h('div.field', h('label', t('cost_fold')), costBox),
      h('div.field', h('label', { for: 'e-invpct' }, t('item_inv_pct')), invPct, h('small.muted', t('item_inv_pct_help'))),
      h('div.field', h('label', { for: 'e-shelf' }, t('shelf_days')), shelf, h('small.muted', t('shelf_days_help'))));
    const hasRecipe = it && Data.recipes.some((r) => String(r.product).trim().toUpperCase() === String(it.name).trim().toUpperCase());
    if (it && (!hasRecipe || !Data.can('recipes.cost'))) costBox.replaceChildren(h('span.muted', hasRecipe ? '—' : t('cost_no_recipe')));
    if (hasRecipe && Data.can('recipes.cost')) {
      call('recipes.cost', { product: it.name }).then((c) => {
        if (!c.lines.length) { costBox.replaceChildren(h('span.muted', t('cost_no_recipe'))); return; }
        const nm = (id) => Data.recipePart(id).name;
        // folded under one line: the full cost (or the materials' when there are no running costs), opened for the detail
        const over = c.cost !== '' && finalPrice.value !== '' && (c.total || c.cost) > Number(finalPrice.value);
        costBox.replaceChildren(h('details.cost-fold', h('summary',
          c.cost === '' ? h('span.err-text', t('recipe_cost_missing')) : h('b.num', fmtNum(c.total !== '' && c.total !== undefined ? c.total : c.cost) + ' QR / ' + it.unit),
          over ? h('span.pill.low', ' ' + t('cost_over_price')) : ''), ...[
          h('div', h('b', t('recipe_cost')), ' ', c.cost === '' ? h('span.err-text', t('recipe_cost_missing')) : h('b.num', fmtNum(c.cost) + ' QR / ' + it.unit)),
          // the running costs (electricity, salaries…) as a share of the materials, and the full cost
          c.cost !== '' && (c.overhead_rate || c.overhead_own) ? h('div', c.overhead_own ? t('overhead_own_line', { v: fmtNum(c.overhead) }) : t('overhead_line', { p: fmtNum(Math.round(c.overhead_rate * 1000) / 10), v: fmtNum(c.overhead) }), ' · ',
            h('b', t('overhead_total')), ' ', h('b.num', fmtNum(c.total) + ' QR / ' + it.unit)) : null,
          Data.can('overhead.product') ? h('button.link', { type: 'button', onclick: () => editProductOverhead(it, c.overhead_own, close) }, c.overhead_own ? t('overhead_own_edit') : t('overhead_own_new')) : null,
          h('small.muted', c.lines.map((l) => nm(l.item_id) + ' ' + fmtNum(l.qty) + ' × ' + (l.unit_cost === '' ? '?' : fmtNum(l.unit_cost)) + (l.date ? ' (' + l.date + ')' : '')).join(' · ')),
          c.cost !== '' ? h('button.link', { type: 'button', onclick: () => { finalPrice.value = String(c.total || c.cost); finalPrice.dispatchEvent(new Event('input')); } }, t('recipe_cost_use')) : null].filter(Boolean)));
      }).catch(() => {});
    }
    const showFinal = () => { const fin = cat.value === 'FINAL'; finalField.hidden = !fin; priceLbl.textContent = t(fin ? 'final_price' : 'store_price'); priceHelp.hidden = fin; };
    cat.addEventListener('change', showFinal);
    showFinal();
    const err = h('p.err-text', '');
    // after: what to open once the item is saved (the unit windows)
    const ok = (after) => {
      if (!name.value.trim()) return flash(name);
      if (!unit.input.value.trim()) return flash(unit.input);
      const p = { name: name.value, store: cat.value, unit: it ? it.unit : unit.input.value.trim().toUpperCase() };
      if (it) { p.item_id = it.item_id; if (!isAdmin) p.name = it.name; p.active = active.checked; }
      if (canMin) p.min_stock = Number(min.value) || 0;
      if (!it || Data.can('rename.items')) p.dept = cat.value === 'FINAL' ? deptSel.value : '';
      if (!it || Data.can('rename.items')) p.name_ar = nameAr.value.trim();
      if (canPack) {
        const bu = buyUnit.value.trim().toUpperCase(), bq = Number(buyQty.value);
        // the other unit holds any positive number of base units (more than one, one, or a part of one)
        if (bu && !(bq > 0)) return flash(buyQty);
        if (bu && bu === unit.input.value.trim().toUpperCase()) return flash(buyUnit);
        if (!bu && buyQty.value !== '') return flash(buyUnit);
        // other units written in the sheet (TRAY…) are kept as they are
        const others = allPacks.filter((x) => !cur || x.unit !== cur.unit).filter((x) => x.unit !== bu).map((x) => ({ unit: x.unit, factor: x.factor }));
        p.pack_units = [...(bu ? [{ unit: bu, factor: bq }] : []), ...others];
        if (!buyShow.disabled) p.report_unit = buyShow.value === unit.input.value.trim().toUpperCase() ? '' : buyShow.value;
        if (!storeShow.disabled) p.store_unit = storeShow.value === unit.input.value.trim().toUpperCase() ? '' : storeShow.value;
      }
      // the generic material: required for a new raw material; sent when it was chosen or changed
      if (!famField.hidden && canFam) {
        const was = it ? String(it.family_id || '') : '', wasF = it && it.family_factor !== undefined ? String(it.family_factor) : '';
        if (!it && RAW.includes(cat.value) && !famSel.value) return flash(famSel);
        if (famSel.value && !(Number(famFactor.value) > 0)) return flash(famFactor);
        if (famSel.value === 'new' && !nfName.value.trim()) return flash(nfName);
        if (famSel.value !== was || (famSel.value && String(Number(famFactor.value)) !== wasF)) {
          if (famSel.value === 'new') p.new_family = { name: nfName.value.trim(), name_ar: nfAr.value.trim(), unit: nfUnit.value.trim() || 'KG' };
          else p.family_id = famSel.value;
          p.family_factor = famSel.value ? Number(famFactor.value) : '';
        }
      }
      if (canFinal) {
        if (finalPrice.value !== '' && !(Number(finalPrice.value) >= 0)) return flash(finalPrice);
        p.final_price = finalPrice.value;
        const ic = invCode.value.trim();
        if (!/^[A-Za-z0-9._/-]{0,20}$/.test(ic)) return flash(invCode);
        if (ic !== String((it && it.inv_code) || '')) p.inv_code = ic;
      }
      if (canFinal && cat.value === 'FINAL') {
        const sd = shelf.value.trim();
        if (sd !== '' && !(Number(sd) >= 1 && Number.isInteger(Number(sd)))) return flash(shelf);
        p.shelf_days = sd;
        const ip = invPct.value.trim();
        if (ip !== '' && !(Number(ip) > 0 && Number(ip) <= 1000)) return flash(invPct);
        if (ip !== String(it && it.inv_pct !== undefined && it.inv_pct !== null ? it.inv_pct : '')) p.inv_pct = ip;
      }
      save('items.save', p, close, err, typeof after === 'function' ? after : null);
    };
    return [h('h3', it ? t('edit_item') : t('new_item')), field(t('name'), name), field(t('name_ar'), nameAr), field(t('store'), cat), deptField, priceField, invCodeField, finalField,
      h('fieldset.units-box', h('legend', t('units_of_item')),
        field(t('base_unit'), unit), toBaseBtn,
        h('div.field', h('label', { for: 'e-buyunit' }, t('big_unit')),
          h('div.buy-line', { dir: 'ltr' }, h('span', '1'), buyUnit, h('span', '='), buyQty, stockLbl)),
        h('div.show-units', field(t('show_purchasing'), buyShow), field(t('show_store'), storeShow)),
        h('small.muted', t('item_units_help')), convertBtn),
      famField,
      field(t('min_stock_in', { u: it ? it.unit : '' }), min),
      canPic ? h('div.field', h('label', t('item_pic')), picBox) : null,
      h('label.check', active, ' ', t('active')), it && !isAdmin ? h('small.muted', t('rename_admin_only')) : null, err,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
  }).then((r) => { if (r) fill(); });

  // a list of Arabic names (CSV: item_id, …, name_ar) read from a file and saved at once
  const importAr = async () => {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      const rows = csvRows(await fileText(f));
      const head = (rows.shift() || []).map((x) => x.trim().toLowerCase());
      const ci = head.indexOf('item_id'), ai = head.indexOf('name_ar');
      if (ci < 0 || ai < 0) { toast(t('names_ar_bad_file'), 'err'); return; }
      const names = rows.filter((r) => r[ci] && Data.items.has(r[ci].trim())).map((r) => ({ item_id: r[ci].trim(), name_ar: (r[ai] || '').trim() }));
      if (!names.length) { toast(t('names_ar_bad_file'), 'err'); return; }
      try { const r = await call('items.namesAr', { names }); toast(t('names_ar_saved', { n: r.changed }), 'ok'); refreshSoon(fill); }
      catch (e) { toast(errText(e), 'err'); }
    });
    file.click();
  };
  // the items' codes on the shop invoices (CSV: item_id, …, inv_code) read from a file, saved once confirmed
  const importCodes = () => {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      const rows = csvRows(await fileText(f));
      const head = (rows.shift() || []).map((x) => x.trim().toLowerCase());
      const ci = head.indexOf('item_id'), ki = head.indexOf('inv_code');
      const all = ci < 0 || ki < 0 ? [] : rows.map((r) => ({ item_id: (r[ci] || '').trim(), inv_code: (r[ki] || '').trim() })).filter((r) => r.item_id && r.inv_code);
      if (!all.length) { toast(t('inv_codes_bad_file'), 'err'); return; }
      const codes = all.filter((r) => Data.items.has(r.item_id));
      const go = await dialog((close) => [h('h3', t('inv_codes_import')),
        h('p', t('inv_codes_summary', { n: codes.length, x: all.length - codes.length })),
        h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', 'ID'), h('th', t('item')), h('th', t('item_inv_code')))),
          h('tbody', codes.map((r) => h('tr', h('td.num', r.item_id), h('td.wrap', h('bdi', Data.nameOf(Data.items.get(r.item_id)))), h('td.num', r.inv_code)))))),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn', { type: 'button', disabled: !codes.length, onclick: () => close(true) }, t('import_save')))]);
      if (!go) return;
      try { const r = await call('items.invCodes', { codes }); toast(t('inv_codes_saved', { n: r.changed }), 'ok'); refreshSoon(fill); }
      catch (e) { toast(errText(e), 'err'); }
    });
    file.click();
  };
  // raw materials from an Excel sheet (name, name_ar, unit, store, family, family_ar, family_unit, factor): checked, then saved
  const importRaw = () => {
    const file = h('input', { type: 'file', accept: '.xlsx' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      let rows;
      try {
        const all = await readXlsx(f);
        const hi = Math.max(0, all.slice(0, 6).findIndex((r) => (r || []).some((x) => String(x || '').trim().toLowerCase() === 'name')));
        const head = (all[hi] || []).map((x) => String(x || '').trim().toLowerCase());
        const col = (k) => head.indexOf(k);
        if (col('name') < 0 || col('factor') < 0) { toast(t('raw_import_bad'), 'err'); return; }
        const cell = (r, k) => (col(k) >= 0 ? String(r[col(k)] === undefined || r[col(k)] === null ? '' : r[col(k)]).trim() : '');
        rows = all.slice(hi + 1).filter((r) => cell(r, 'name')).map((r) => ({ name: cell(r, 'name'), name_ar: cell(r, 'name_ar'), unit: cell(r, 'unit'), store: cell(r, 'store'),
          family: cell(r, 'family'), family_ar: cell(r, 'family_ar'), family_unit: cell(r, 'family_unit'), factor: cell(r, 'factor') }));
      } catch (e) { toast(t('raw_import_bad'), 'err'); return; }
      let pv;
      try { pv = await call('items.importRaw', { rows }); } catch (e) { toast(errText(e), 'err'); return; }
      const c = pv.counts || {};
      const go = await dialog((close) => [h('h3', t('raw_import')),
        h('p', t('raw_import_summary', { n: c.new || 0, s: c.exists || 0, x: (c.bad || 0) + (c.dup || 0) })),
        pv.new_families.length ? h('p', t('raw_import_new_fam'), ' ', h('b', pv.new_families.join('، '))) : null,
        h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', '#'), h('th', t('item')), h('th', t('unit')), h('th', t('store')), h('th', t('fam_word_title')), h('th', t('family_factor_short')), h('th', ''))),
          h('tbody', pv.plan.map((l) => h('tr', h('td', String(l.line)), h('td', h('bdi', l.name), l.name_ar ? h('small.muted', ' ', l.name_ar) : ''), h('td', l.unit), h('td', l.store ? t('store_' + l.store) : ''),
            h('td', h('bdi', l.family_ar || l.family)), h('td.num', l.factor ? fmtNum(l.factor) + ' ' + (l.family_unit || '') : ''),
            h('td', h('span', { class: 'pill imp-' + (l.action === 'exists' ? 'same' : l.action) }, t('raw_imp_' + l.action)), l.why && l.action === 'bad' ? h('small.muted', ' ' + t('err.' + l.why)) : l.action === 'dup' ? h('small.muted', ' #' + l.why) : '')))))),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn', { type: 'button', disabled: !c.new, onclick: () => close(true) }, t('import_save')))]);
      if (!go) return;
      try { const r = await call('items.importRaw', { rows, apply: true }); toast(t('raw_import_done', { n: r.created }), 'ok'); refreshSoon(fill); }
      catch (e) { toast(errText(e), 'err'); }
    });
    file.click();
  };
  // final products from a price list (CSV: dept, name, name_ar, unit, price): checked first, then saved at once
  const importItems = async () => {
    const file = h('input', { type: 'file', accept: '.csv,text/csv' });
    file.addEventListener('change', async () => {
      const f = file.files[0];
      if (!f) return;
      const all = csvRows(await fileText(f));
      const head = (all.shift() || []).map((x) => x.trim().toLowerCase());
      const col = (k) => head.indexOf(k);
      if (col('name') < 0 || col('dept') < 0) { toast(t('import_bad_file'), 'err'); return; }
      const rows = all.map((r) => ({ dept: r[col('dept')] || '', name: r[col('name')] || '', name_ar: col('name_ar') >= 0 ? r[col('name_ar')] || '' : '',
        unit: col('unit') >= 0 ? r[col('unit')] || '' : '', price: col('price') >= 0 ? r[col('price')] || '' : '',
        old_name: col('old_name') >= 0 ? r[col('old_name')] || '' : '' }));
      let pv;
      try { pv = await call('items.import', { rows }); } catch (e) { toast(errText(e), 'err'); return; }
      const c = pv.counts || {};
      const tag = (a) => h('span.pill.imp-' + a, t('imp_' + a));
      const go = await dialog((close) => [h('h3', t('import_items')),
        h('p', t('import_summary', { n: c.new || 0, u: c.update || 0, s: c.same || 0, x: (c.conflict || 0) + (c.dup || 0) + (c.bad || 0) })),
        pv.new_depts.length ? h('p', t('import_new_depts'), ' ', h('b', pv.new_depts.join('، '))) : null,
        pv.prices ? null : h('p.muted', t('import_no_prices')),
        h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', '#'), h('th', t('item')), h('th', t('department')), h('th', t('unit')), h('th', t('final_price')), h('th', ''))),
          h('tbody', pv.plan.map((l) => h('tr', h('td', String(l.line)), h('td', h('bdi', l.name), l.name_ar ? h('small.muted', ' ', l.name_ar) : null, l.renamed_from ? h('small.muted', ' ← ', h('bdi', l.renamed_from)) : null),
            h('td', l.dept_name || l.dept, l.dept_id ? h('small.muted', ' ' + l.dept_id) : l.dept_name ? h('small.muted', ' ' + t('imp_new')) : null), h('td', l.unit, l.unit_differs ? h('small.muted', ' (' + l.unit_differs + ')') : null), h('td.num', l.price === '' ? '—' : fmtNum(l.price)),
            h('td', tag(l.action), l.action === 'conflict' ? h('small.muted', ' ' + t('imp_conflict_help', { s: l.why })) : l.action === 'dup' ? h('small.muted', ' #' + l.why) : null)))))),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
          h('button.btn', { type: 'button', disabled: !(c.new || c.update), onclick: () => close(true) }, t('import_save')))]);
      if (!go) return;
      try {
        const r = await call('items.import', { rows, apply: true });
        toast(t('import_done', { n: r.created, u: r.updated, d: r.departments }), 'ok');
        refreshSoon(fill);
      } catch (e) { toast(errText(e), 'err'); }
    });
    file.click();
  };
  // the search and the filter on one line (the search takes the room), the buttons on the next
  body.replaceChildren(h('div.search', search, deptFilter, famFilter), h('div.tool-row', Data.can('add_items') ? h('button.btn', { type: 'button', onclick: () => edit(null) }, '+ ' + t('new_item')) : null,
      Data.can('items.namesAr') ? h('button.btn.secondary', { type: 'button', onclick: importAr }, t('names_ar_import')) : null,
      Data.can('items.import') ? h('button.btn.secondary', { type: 'button', onclick: importItems }, t('import_items')) : null,
      Data.can('items.invCodes') ? h('button.btn.secondary', { type: 'button', onclick: importCodes }, t('inv_codes_import')) : null,
      Data.can('items.importRaw') ? h('button.btn.secondary', { type: 'button', onclick: importRaw }, t('raw_import')) : null,
      showPrice ? h('button.btn.secondary', { type: 'button', onclick: choosePrint }, t('price_list_print')) : null),
    h('label.check', showInactive, ' ', t('show_inactive')), h('label.check', noPicOnly, ' ', t('no_pic_only')), counts,
    h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', 'ID'), h('th', t('item')), h('th', t('store')), h('th', t('unit')), h('th', t('store_unit_col')),
      showPrice ? h('th', t('price')) : null, h('th', t('balance')), h('th', ''))), tb)));
  fill();
}

function parties(body, isAdmin) {
  const tb = h('tbody');
  // search by name or ID, and by kind (suppliers / departments)
  const search = trackFilled(h('input.input#p-search', { type: 'search', placeholder: t('party_search_hint') }));
  const kindSel = h('select.input#p-kind', h('option', { value: '' }, t('all')), h('option', { value: 'supplier' }, t('party_supplier')), h('option', { value: 'section' }, t('party_section')), h('option', { value: 'shop' }, t('party_shop')), h('option', { value: 'affiliate' }, t('party_affiliate')));
  const pInactive = h('input#p-inactive', { type: 'checkbox' });
  const fill = () => tb.replaceChildren(...[...Data.parties.values()].filter((p) => ['supplier', 'section', 'shop', 'affiliate'].includes(p.kind))
    .filter((p) => (pInactive.checked || p.active === true) && (!kindSel.value || p.kind === kindSel.value) &&
      (!search.value.trim() || (p.name + ' ' + p.party_id).toLowerCase().includes(search.value.trim().toLowerCase())))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
    .map((p) => h('tr.click', { onclick: () => edit(p) }, h('td.num', p.party_id), h('td.wrap', h('bdi', p.name)),
      h('td', t('party_' + p.kind)), h('td', p.active === true ? '' : h('span.pill.out', t('inactive'))))));
  watch(fill);
  const edit = (p) => dialog((close) => {
    const name = trackFilled(h('input.input#e-pname', { value: p ? p.name : '', disabled: p && !isAdmin }));
    // the admin may turn a department into a shop (or back): its ID and history stay
    const swap = p && isAdmin && ['section', 'shop', 'affiliate'].includes(p.kind);
    const kind = h('select.input#e-kind', { disabled: !!p && !swap }, swap ? null : h('option', { value: 'supplier' }, t('party_supplier')), h('option', { value: 'section' }, t('party_section')), h('option', { value: 'shop' }, t('party_shop')), h('option', { value: 'affiliate' }, t('party_affiliate')));
    kind.value = p ? p.kind : 'supplier';
    const active = h('input#e-pactive', { type: 'checkbox', checked: !p || p.active === true, disabled: !isAdmin });
    // a supplier's contact details, printed on its LPOs
    const canSave = Data.can('parties.save');
    const contact = Object.fromEntries(['tel', 'fax', 'email', 'contact', 'contact_phone'].map((c) =>
      [c, trackFilled(h('input.input#e-p' + c, { value: p ? p[c] || '' : '', disabled: !canSave, dir: c === 'contact' ? 'auto' : 'ltr' }))]));
    const contactBox = h('div.party-contact', h('small.muted', t('party_contact_help')),
      ...Object.entries(contact).map(([c, el]) => field(t('party_' + c), el)));
    // a department makes products, or not (cleaning, management…): only those that make products take shop orders
    const producing = h('input#e-pproducing', { type: 'checkbox', checked: !!(p && p.producing === true), disabled: p && !isAdmin });
    const atShop = h('select.input#e-patshop', { disabled: p && !isAdmin }, h('option', { value: '' }, t('dept_at_factory')),
      [...Data.parties.values()].filter((x) => x.kind === 'shop' && x.active === true).sort((a, b) => a.name.localeCompare(b.name)).map((x) => h('option', { value: x.party_id }, x.name)));
    atShop.value = p ? p.at_shop || '' : '';
    const producingBox = h('div', h('label.check', producing, ' ', t('dept_producing')), field(t('dept_at'), atShop), h('small.muted', t('dept_at_help')));
    // a shop: its loading invoice (printed by distribution for the driver) shows the unit price and the amount
    const invPrices = h('input#e-pinvprices', { type: 'checkbox', checked: !!(p && p.inv_prices === true), disabled: p && !isAdmin });
    // the share of the real price billed for its final products (empty = 100%); not printed on the invoice
    const invPct = trackFilled(h('input.input.num#e-pinvpct', { type: 'number', min: 1, max: 1000, step: 'any', inputmode: 'decimal',
      value: p && p.inv_pct !== undefined && p.inv_pct !== null ? p.inv_pct : '', placeholder: '100', disabled: p && !isAdmin }));
    const invPctStore = trackFilled(h('input.input.num#e-pinvpctstore', { type: 'number', min: 1, max: 1000, step: 'any', inputmode: 'decimal',
      value: p && p.inv_pct_store !== undefined && p.inv_pct_store !== null ? p.inv_pct_store : '', placeholder: '100', disabled: p && !isAdmin }));
    const pctField = h('div', h('div.field', h('label', { for: 'e-pinvpct' }, t('shop_inv_pct')), invPct, h('small.muted', t('shop_inv_pct_help'))),
      h('div.field', h('label', { for: 'e-pinvpctstore' }, t('shop_inv_pct_store')), invPctStore, h('small.muted', t('shop_inv_pct_store_help'))));
    const showPct = () => { pctField.hidden = !invPrices.checked; };
    invPrices.addEventListener('change', showPct); showPct();
    const shopBox = h('div', h('label.check', invPrices, ' ', t('shop_inv_prices')), h('small.muted', t('shop_inv_prices_help')), pctField);
    const showContact = () => { contactBox.hidden = kind.value !== 'supplier'; producingBox.hidden = kind.value !== 'section'; shopBox.hidden = kind.value !== 'shop'; };
    kind.addEventListener('change', showContact);
    showContact();
    const err = h('p.err-text', '');
    const ok = () => {
      if (!name.value.trim()) return flash(name);
      const pl = { name: name.value, kind: kind.value };
      if (p) { pl.party_id = p.party_id; pl.active = active.checked; }
      if (kind.value === 'supplier') Object.entries(contact).forEach(([c, el]) => { pl[c] = el.value; });
      if (kind.value === 'section') { pl.producing = producing.checked; pl.at_shop = atShop.value; }
      if (kind.value === 'shop') {
        pl.inv_prices = invPrices.checked;
        const v = invPct.value.trim();
        if (v !== '' && !(Number(v) > 0 && Number(v) <= 1000)) return flash(invPct);
        pl.inv_pct = v;
        const vs = invPctStore.value.trim();
        if (vs !== '' && !(Number(vs) > 0 && Number(vs) <= 1000)) return flash(invPctStore);
        pl.inv_pct_store = vs;
      }
      save('parties.save', pl, close, err);
    };
    return [h('h3', p ? t('edit_party') : t('new_party')), field(t('name'), name), field(t('kind'), kind),
      h('label.check', active, ' ', t('active')), producingBox, shopBox, contactBox, err,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
  }).then((r) => { if (r) fill(); });
  search.addEventListener('input', fill);
  kindSel.addEventListener('change', fill);
  pInactive.addEventListener('change', fill);
  body.replaceChildren(h('div.search', search, kindSel, Data.can('parties.save') ? h('button.btn', { type: 'button', onclick: () => edit(null) }, '+ ' + t('new_party')) : null),
    h('label.check', pInactive, ' ', t('show_inactive')),
    h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', 'ID'), h('th', t('name')), h('th', t('kind')), h('th', ''))), tb)));
  fill();
  if (openPartyId) { const p = Data.parties.get(openPartyId); openPartyId = ''; if (p) edit(p); }
}

/** Admin: the item's stock unit becomes a smaller one (BOX → PC, 1 BOX = 360 PC); preview first. */
async function convertUnit(it, preset) {
  const asked = await dialog((close) => {
    // written as the relation itself, "1 TIN = [18.4] [KG]", with no factor filled in by default
    const nu = trackFilled(h('input.input#cv-unit', { placeholder: 'KG', dir: 'ltr', value: preset ? preset.new_unit : '', autocomplete: 'off' }));
    const f = trackFilled(h('input.input.num#cv-factor', { type: 'number', min: 0, step: 'any', value: preset ? preset.factor : '', placeholder: '18.4' }));
    // a unit the item already knows (1 TIN = 18 KG) fills in its factor
    nu.addEventListener('input', () => {
      const p = Data.packsOf(it).find((x) => x.unit === nu.value.trim().toUpperCase());
      if (p && f.value === '') f.value = String(Math.round((1 / p.factor) * 1e6) / 1e6);
    });
    const ok = () => { if (!nu.value.trim()) return flash(nu); if (!(Number(f.value) > 0)) return flash(f); close({ new_unit: nu.value.trim().toUpperCase(), factor: Number(f.value) }); };
    return [h('h3', t('change_stock_unit'), ': ', h('bdi', it.name)), h('small.muted', t('change_stock_unit_help', { u: it.unit })),
      h('div.field', h('label', { for: 'cv-factor' }, t('convert_relation')),
        h('div.buy-line', { dir: 'ltr' }, h('span.nowrap', '1 ' + it.unit + ' ='), f, nu)),
      h('small.muted', ...t('factor_one_rename').split(/(\d[\d.]* [A-Z]+ = [\d.]+ [A-Z]+)/).map((s, i) => (i % 2 ? h('bdi', { dir: 'ltr' }, s) : s))),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('preview_change')))];
  });
  if (!asked) return;
  let pv;
  try { pv = await call('items.convertUnit', { item_id: it.item_id, ...asked, preview: true }); } catch (e) { toast(errText(e), 'err'); return; }
  const go = await dialog((close) => [h('h3', t('change_stock_unit'), ': ', h('bdi', pv.name)),
    pv.factor === 1 ? h('p.notice.warn', t('convert_rename_warn', { a: pv.old_unit, b: pv.new_unit }))
      : h('p', h('bdi', { dir: 'ltr' }, '1 ' + pv.old_unit + ' = ' + fmtNum(pv.factor) + ' ' + pv.new_unit)),
    h('p', t('convert_balance', { a: fmtNum(pv.balance_before) + ' ' + pv.old_unit, b: fmtNum(pv.balance_after) + ' ' + pv.new_unit })),
    h('p', t('convert_min', { a: fmtNum(pv.min_before) + ' ' + pv.old_unit, b: fmtNum(pv.min_after) + ' ' + pv.new_unit })),
    h('p.muted', t('convert_history', { n: pv.movements, f: pv.factor })),
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn.danger', { type: 'button', onclick: () => close(true) }, t('convert_now')))]);
  if (!go) return;
  try { await call('items.convertUnit', { item_id: it.item_id, ...asked }); toast(t('saved'), 'ok'); refreshSoon(); }
  catch (e) { toast(errText(e), 'err'); }
}

function locations(body, isAdmin) {
  const tb = h('tbody');
  const fill = () => tb.replaceChildren(...[...Data.locations]
    .sort((a, b) => STORES.indexOf(Data.storeOf(a)) - STORES.indexOf(Data.storeOf(b)) || a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((l) => h('tr.click', { onclick: () => edit(l) }, h('td.num', l.location_id), h('td.wrap', h('bdi', l.name)),
      h('td', storePill(Data.storeOf(l))),
      h('td', l.active === false ? h('span.pill.out', t('inactive')) : ''))));
  watch(fill);
  const edit = (l) => dialog((close) => {
    const name = trackFilled(h('input.input#e-lname', { value: l ? l.name : '', disabled: l && !isAdmin }));
    const cat = storeSelect('e-lcat', l ? Data.storeOf(l) : 'DRY', l && !isAdmin);
    const active = h('input#e-lactive', { type: 'checkbox', checked: !l || l.active !== false, disabled: !isAdmin });
    const err = h('p.err-text', '');
    const ok = () => {
      if (!name.value.trim()) return flash(name);
      const pl = { name: name.value, store: cat.value };
      if (l) { pl.location_id = l.location_id; pl.active = active.checked; }
      save('locations.save', pl, close, err);
    };
    return [h('h3', l ? t('edit_location') : t('new_location')), field(t('name'), name), field(t('store'), cat),
      h('label.check', active, ' ', t('active')), l && !isAdmin ? h('small.muted', t('rename_admin_only')) : null,
      h('small.muted', t('location_help')), err,
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
  }).then((r) => { if (r) fill(); });
  body.replaceChildren(h('div.form-actions', Data.can('locations.save') ? h('button.btn', { type: 'button', onclick: () => edit(null) }, '+ ' + t('new_location')) : null),
    h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', 'ID'), h('th', t('name')), h('th', t('store')), h('th', ''))), tb)));
  fill();
}

function storeSelect(id, value, disabled) {
  const s = h('select.input#' + id, { disabled: !!disabled }, STORES.map((x) => h('option', { value: x }, t('store_' + x))));
  s.value = value;
  return s;
}

function units(body, isAdmin) {
  const tb = h('tbody');
  const used = () => { const n = new Map(); Data.items.forEach((i) => { if (i.active === true) n.set(i.unit, (n.get(i.unit) || 0) + 1); }); return n; };
  const fill = () => {
    const n = used();
    tb.replaceChildren(...[...Data.units].sort((a, b) => String(a.unit).localeCompare(String(b.unit))).map((u) => {
      const box = h('input', { type: 'checkbox', checked: u.active !== false, disabled: !isAdmin, 'aria-label': t('active') });
      box.addEventListener('change', async () => {
        box.disabled = true;
        try { await call('units.save', { unit: u.unit, active: box.checked }); toast(t('saved'), 'ok'); refreshSoon(); }
        catch (e) { box.checked = !box.checked; toast(errText(e), 'err'); }
        box.disabled = false;
      });
      return h('tr', h('td.num', u.unit), h('td.num', n.get(u.unit) || ''), h('td', h('label.check', box, ' ', t('active'))));
    }));
  };
  watch(fill);
  const unit = trackFilled(h('input.input#e-newunit', { autocapitalize: 'characters', placeholder: 'TRAY' }));
  const add = async () => {
    if (!unit.value.trim()) return flash(unit);
    try { await call('units.save', { unit: unit.value }); unit.value = ''; toast(t('saved'), 'ok'); refreshSoon(fill); }
    catch (e) { toast(errText(e), 'err'); flash(unit); }
  };
  unit.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  body.replaceChildren(h('small.muted', t(isAdmin ? 'units_help' : 'units_help_add')),
    h('div.search', unit, h('button.btn', { type: 'button', onclick: add }, '+ ' + t('new_unit'))),
    h('div.table-wrap.tall', h('table', h('thead', h('tr', h('th', t('unit')), h('th', t('items_using')), h('th', ''))), tb)));
  fill();
}

function recipes(body) {
  const norm = (s) => String(s || '').trim().toUpperCase();
  const products = () => [...new Map(Data.recipes.map((r) => [norm(r.product), r.product])).values()].sort();
  let lines = [];
  // the final products, picked from a list, narrowed by the department that makes them (a recipe is linked to its product by the name)
  const deptFilter = h('select.input#rc-dept', h('option', { value: '' }, t('all_depts')), Data.producingDepts().map((p) => h('option', { value: p.party_id }, p.name)));
  const hasRecipe = new Set(products().map(norm));
  const productOptions = () => {
    const finals = Data.activeItems().filter((i) => Data.storeOf(i) === 'FINAL' && (!deptFilter.value || String(i.dept || '') === deptFilter.value));
    const opts = finals.map((i) => ({ value: i.name, label: Data.nameOf(i), alt: i.name,
      hint: [(Data.parties.get(String(i.dept || '')) || {}).name, hasRecipe.has(norm(i.name)) ? '✓ ' + t('rc_has') : ''].filter(Boolean).join(' · ') }));
    // a recipe whose product is not a final product (an older one) is still offered, with no department
    if (!deptFilter.value) {
      const known = new Set(Data.activeItems().filter((i) => Data.storeOf(i) === 'FINAL').map((i) => norm(i.name)));
      products().filter((n) => !known.has(norm(n))).forEach((n) => opts.push({ value: n, label: n, hint: '✓ ' + t('rc_has') }));
    }
    return opts.sort((a, b) => a.label.localeCompare(b.label));
  };
  const product = combo({ id: 'rc-product', placeholder: t('product'), options: productOptions, onPick: (v) => load(v) });
  deptFilter.addEventListener('change', () => { product.clear(); load(''); product.input.focus(); });
  // a line names a generic material (a family: the brand is taken when producing) or one item
  const item = combo({ id: 'rc-item', options: () => [...Data.families.values()].filter((f) => f.active === true)
    .sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)))
    .map((f) => ({ value: f.family_id, label: '◆ ' + Data.nameOf(f), alt: f.name, hint: f.unit + ' · ' + t('fam_word') }))
    .concat(Data.activeItems().filter((i) => i.category === 'Food').map((i) => ({ value: i.item_id, label: i.name, hint: i.unit }))) });
  const qty = trackFilled(h('input.input.num#rc-qty', { type: 'number', step: 'any', min: 0 }));
  // a recipe that only prices the product: producing it takes nothing from the stores
  const costOnly = h('input#rc-costonly', { type: 'checkbox' });
  const tb = h('tbody');
  const err = h('p.err-text', '');
  const draw = () => tb.replaceChildren(...(lines.length ? lines.map((l, i) => { const part = Data.recipePart(l.item_id); return h('tr', { class: l.off ? 'rc-off' : '' },
    h('td.wrap', part.family ? h('b', '◆ ', h('bdi', part.name)) : h('bdi', part.name), part.family ? h('small.muted', ' · ' + t('fam_word')) : '', l.off ? h('span.pill.out', ' ' + t('rc_off')) : ''),
    h('td.num', fmtNum(l.qty_per_unit) + ' ' + (part.unit || '')),
    h('td', h('button.link', { type: 'button', onclick: () => { l.off = !l.off; draw(); } }, t(l.off ? 'rc_turn_on' : 'rc_turn_off')), ' ',
      h('button.link', { type: 'button', onclick: () => { lines.splice(i, 1); draw(); } }, t('delete')))); })
    : [h('tr', h('td.empty', { colspan: 3 }, t('no_lines')))]));
  // the chosen product's cost (materials, running costs, full) and its own running costs, under the product
  const costLine = h('div.recipe-cost');
  const showCost = (name) => {
    costLine.replaceChildren();
    const fin = name && Data.activeItems().find((i) => Data.storeOf(i) === 'FINAL' && norm(i.name) === norm(name));
    if (!fin || !Data.recipes.some((r) => norm(r.product) === norm(name)) || !Data.can('recipes.cost')) return;
    call('recipes.cost', { product: fin.name }).then((c) => {
      if (norm(product.value) !== norm(name)) return;
      costLine.replaceChildren(...[
        h('span', h('b', t('recipe_cost')), ' ', c.cost === '' ? h('span.err-text', t('recipe_cost_missing')) : h('b.num', fmtNum(c.cost) + ' QR / ' + fin.unit)),
        c.cost !== '' && (c.overhead_rate || c.overhead_own) ? h('span', ' · ', c.overhead_own ? t('overhead_own_line', { v: fmtNum(c.overhead) }) : t('overhead_line', { p: fmtNum(Math.round(c.overhead_rate * 1000) / 10), v: fmtNum(c.overhead) }),
          ' · ', h('b', t('overhead_total')), ' ', h('b.num', fmtNum(c.total) + ' QR / ' + fin.unit)) : null,
        Data.can('overhead.product') ? h('button.link', { type: 'button', onclick: () => editProductOverhead(fin, c.overhead_own, () => showCost(name)) }, c.overhead_own ? t('overhead_own_edit') : t('overhead_own_new')) : null].filter(Boolean));
    }).catch(() => {});
  };
  function load(name) {
    const mine = name ? Data.recipes.filter((r) => norm(r.product) === norm(name)) : [];
    lines = mine.map((r) => ({ item_id: r.item_id, qty_per_unit: Number(r.qty_per_unit), off: r.off === true }));
    costOnly.checked = mine.some((r) => r.cost_only === true);
    draw();
    showCost(name);
  }
  const add = () => {
    if (!item.value) return flash(item.input);
    if (!(Number(qty.value) > 0)) return flash(qty);
    lines = lines.filter((l) => l.item_id !== item.value).concat([{ item_id: item.value, qty_per_unit: Number(qty.value), off: false }]);
    item.clear(); qty.value = ''; draw(); item.input.focus();
  };
  qty.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  const saveRecipe = async () => {
    if (!product.value) return flash(product.input);
    try {
      await call('recipes.save', { product: product.value.trim(), lines, cost_only: costOnly.checked });
      refreshSoon();
      toast(t('saved'), 'ok');
    } catch (e) { err.textContent = errText(e); }
  };
  // the recipe folds like the boxes above it (open at first)
  body.replaceChildren(Data.can('overhead.save') ? overheadBox(body) : '', familiesBox(body), h('details.fam-box', { open: true }, h('summary', h('b', t('recipe_box'))),
    h('small.muted', t('recipe_help')),
    h('div.form-grid', field(t('made_by_dept'), deptFilter), field(t('product'), product.el, { wide: true }), h('div.field.wide', costLine), field(t('item'), item, { wide: true }), field(t('qty_per_unit'), qty),
      h('div.field.end', h('button.btn', { type: 'button', onclick: add }, t('add_line')))),
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('item')), h('th', t('qty_per_unit')), h('th', ''))), tb)),
    h('label.check', costOnly, ' ', h('b', t('recipe_cost_only'))), h('small.muted', t('recipe_cost_only_help')), err,
    h('div.form-actions', h('button.btn.save-btn', { type: 'button', onclick: saveRecipe }, t('save')),
      Data.can('recipes.import') ? h('button.btn.secondary', { type: 'button', onclick: () => importRecipes(body) }, t('rc_import')) : null)));
  draw();
}

// ---------- running costs of the factory: electricity, salaries… of a period, as a share of the materials produced in it
function overheadBox(body) {
  const box = h('details.fam-box', h('summary', h('b', t('overhead_title')), ' ', h('small.muted', '…')));
  call('overhead.list', {}).then((r) => {
    const ps = r.periods || [];
    const cur = ps[0];
    const pct = (x) => fmtNum(Math.round(x * 1000) / 10) + '%';
    box.replaceChildren(h('summary', h('b', t('overhead_title')), ' ', h('small.muted', cur ? '(' + pct(cur.rate) + ')' : '(' + t('overhead_none') + ')')),
      h('small.muted', t('overhead_help')),
      ps.length ? h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('overhead_period')), h('th', t('overhead_costs')), h('th', t('overhead_material')), h('th', t('overhead_rate')), h('th', ''))),
        h('tbody', ps.map((p, i) => h('tr', { class: i ? 'muted' : '' }, h('td', fmtDate(p.from) + ' – ' + fmtDate(p.to)),
          h('td.wrap', h('b.num', fmtNum(p.total)), h('small.muted', ' ' + p.lines.map((l) => l.label + ' ' + fmtNum(l.amount)).join(' · '))),
          h('td.num', fmtNum(p.material), p.missing ? h('small.err-text', ' ' + t('overhead_missing', { n: p.missing })) : ''),
          h('td.num', h('b', pct(p.rate)), i === 0 ? h('small.muted', ' ' + t('overhead_in_use')) : ''),
          h('td', h('button.link', { type: 'button', onclick: () => editOverhead(p, body) }, t('fam_edit')),
            ' ', h('button.link', { type: 'button', onclick: async () => { if (!confirm(t('overhead_delete_q'))) return;
              try { await call('overhead.delete', { period_id: p.period_id }); toast(t('saved'), 'ok'); recipes(body); } catch (e) { toast(errText(e), 'err'); } } }, t('delete')))))))) : '',
      h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: () => editOverhead(null, body) }, '+ ' + t('overhead_new'))));
    if (!ps.length) box.open = true;
  }).catch(() => box.replaceChildren(h('summary', h('b', t('overhead_title'))), h('small.err-text', t('err.server_error'))));
  return box;
}

// one product's own running costs, estimated by hand for a quantity of it (in place of the factory's rate)
function editProductOverhead(it, own, closeItem) {
  const lines = (own ? own.lines : [{ label: t('overhead_electricity'), amount: '' }, { label: t('overhead_salaries'), amount: '' }]).map((l) => ({ ...l }));
  const qty = trackFilled(h('input.input.num#poh-qty', { type: 'number', min: 0, step: 'any', value: own ? own.qty : '' }));
  const tb = h('tbody');
  const per = h('b.num');
  const err = h('p.err-text', '');
  const total = () => lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const calc = () => { per.textContent = Number(qty.value) > 0 ? fmtNum(Math.round(total() / Number(qty.value) * 100) / 100) + ' QR / ' + it.unit : '—'; };
  const draw = () => {
    tb.replaceChildren(...lines.map((l, i) => h('tr',
      h('td', trackFilled(h('input.input', { value: l.label, oninput: (e) => { l.label = e.target.value; } }))),
      h('td', trackFilled(h('input.input.num', { type: 'number', min: 0, step: 'any', value: l.amount, oninput: (e) => { l.amount = e.target.value; calc(); } }))),
      h('td', h('button.link', { type: 'button', onclick: () => { lines.splice(i, 1); draw(); } }, t('delete'))))));
    calc();
  };
  qty.addEventListener('input', calc);
  draw();
  const send = async (e, clear) => {
    const btn = e.currentTarget; btn.disabled = true; err.textContent = '';
    try {
      await call('overhead.product', { item_id: it.item_id, lines: clear ? [] : lines, qty: clear ? '' : qty.value });
      toast(t('saved'), 'ok'); closeEl(); if (closeItem) closeItem();
    } catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
  };
  let closeEl = () => {};
  return dialog((close) => { closeEl = close; return [h('h3', t('overhead_own_title', { p: Data.nameOf(it) })), h('small.muted', t('overhead_own_help')),
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('overhead_item')), h('th', t('amount_oh')), h('th', ''))), tb)),
    h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: () => { lines.push({ label: '', amount: '' }); draw(); } }, '+ ' + t('overhead_add_line'))),
    h('div.field', h('label', { for: 'poh-qty' }, t('overhead_own_qty', { u: it.unit })), qty),
    h('p', t('overhead_own_per'), ' ', per), err,
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
      own ? h('button.btn.secondary', { type: 'button', onclick: (e) => send(e, true) }, t('overhead_own_clear')) : null,
      h('button.btn', { type: 'button', onclick: (e) => send(e, false) }, t('save')))]; });
}

function editOverhead(p, body) {
  const today = Data.todayIso();
  const from = trackFilled(h('input.input#oh-from', { type: 'date', value: p ? p.from : today.slice(0, 8) + '01' }));
  const to = trackFilled(h('input.input#oh-to', { type: 'date', value: p ? p.to : today }));
  const lines = (p ? p.lines : [{ label: t('overhead_electricity'), amount: '' }, { label: t('overhead_salaries'), amount: '' }]).map((l) => ({ ...l }));
  const tb = h('tbody');
  const sum = h('b.num');
  const err = h('p.err-text', '');
  const total = () => lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const draw = () => {
    tb.replaceChildren(...lines.map((l, i) => {
      const label = trackFilled(h('input.input', { value: l.label, oninput: (e) => { l.label = e.target.value; } }));
      const amount = trackFilled(h('input.input.num', { type: 'number', min: 0, step: 'any', value: l.amount, oninput: (e) => { l.amount = e.target.value; sum.textContent = fmtNum(total()); } }));
      return h('tr', h('td', label), h('td', amount), h('td', h('button.link', { type: 'button', onclick: () => { lines.splice(i, 1); draw(); } }, t('delete'))));
    }));
    sum.textContent = fmtNum(total());
  };
  draw();
  return dialog((close) => [h('h3', p ? t('overhead_edit') : t('overhead_new')), h('small.muted', t('overhead_help')),
    h('div.form-grid', field(t('from'), from), field(t('to'), to)),
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('overhead_item')), h('th', t('amount_oh')), h('th', ''))), tb)),
    h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: () => { lines.push({ label: '', amount: '' }); draw(); } }, '+ ' + t('overhead_add_line')),
      h('span', t('overhead_costs'), ': ', sum)),
    err,
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
      h('button.btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true; err.textContent = '';
        try {
          const r = await call('overhead.save', { period_id: p ? p.period_id : '', from: from.value, to: to.value, lines });
          toast(t('overhead_saved', { p: fmtNum(Math.round(r.rate * 1000) / 10) }), 'ok'); close(true); recipes(body);
        } catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
      } }, t('save')))]);
}

// ---------- generic materials (families): one name for the recipes, the brands linked to it with how much each holds
function familiesBox(body) {
  const fams = [...Data.families.values()].sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)));
  const canEdit = Data.can('families.save');
  const rows = fams.map((f) => {
    const brands = Data.familyBrands(f.family_id);
    return h('tr', { class: f.active === true ? '' : 'muted' }, h('td.wrap', h('b', h('bdi', Data.nameOf(f)))), h('td', f.unit),
      h('td.wrap', brands.length ? brands.map((b) => h('span.fam-brand', h('bdi', b.it.name), h('small', ' · ', h('bdi', { dir: 'ltr' }, fmtNum(b.factor) + ' ' + f.unit)))) : h('small.err-text', t('fam_no_brands'))),
      h('td.num', fmtNum(Math.round(Data.familyQty(f.family_id) * 100) / 100) + ' ' + f.unit),
      h('td', canEdit ? h('button.link', { type: 'button', onclick: () => editFamily(f, body) }, t('fam_edit')) : ''));
  });
  const box = h('details.fam-box', h('summary', h('b', t('fam_title')), ' ', h('small.muted', '(' + fams.length + ')')),
    h('small.muted', t('fam_help')),
    fams.length ? h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('fam_name')), h('th', t('unit')), h('th', t('fam_brands')), h('th', t('available')), h('th', ''))),
      h('tbody', rows))) : '',
    canEdit ? h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: () => editFamily(null, body) }, '+ ' + t('fam_new')),
      Data.can('families.import') ? h('button.btn.secondary', { type: 'button', onclick: () => importFamilies(body) }, t('fam_import')) : null) : '');
  if (!fams.length) box.open = true;
  return box;
}

// the recipes sheet (columns: product, product in Arabic, generic material or item, quantity per unit of the product)
async function importRecipes(body) {
  const file = h('input', { type: 'file', accept: '.xlsx' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    let rows;
    try {
      rows = (await readXlsx(f)).slice(1).filter((r) => String(r[0] || r[1] || '').trim())
        .map((r) => ({ product: r[0], product_ar: r[1], ingredient: r[2], qty: r[3] }));
    } catch (e) { toast(t('fam_import_bad'), 'err'); return; }
    if (!rows.length) { toast(t('fam_import_bad'), 'err'); return; }
    let pv;
    try { pv = await call('recipes.import', { rows }); } catch (e) { toast(errText(e), 'err'); return; }
    const list = (key, l) => (l.length ? h('div', h('b.err-text', t(key, { n: l.length })), h('small.muted', ' ' + l.join(' · '))) : null);
    const go = await dialog((close) => [h('h3', t('rc_import')),
      h('p', t('rc_import_summary', { p: pv.products, l: pv.lines })),
      list('rc_import_no_product', pv.no_product), list('rc_import_no_ingredient', pv.no_ingredient), list('rc_import_no_qty', pv.no_qty),
      h('small.muted', t('rc_import_note')),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        pv.products ? h('button.btn', { type: 'button', onclick: () => close(true) }, t('fam_import_go')) : null)]);
    if (!go) return;
    try { await call('recipes.import', { rows, apply: true }); toast(t('saved'), 'ok'); refreshSoon(() => recipes(body)); }
    catch (e) { toast(errText(e), 'err'); }
  });
  file.click();
}

// the sheet of generic materials (columns: name EN, name AR, recipe unit, item No., brand, its unit, how much it holds, note)
async function importFamilies(body) {
  const file = h('input', { type: 'file', accept: '.xlsx' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    let rows;
    try {
      rows = (await readXlsx(f)).filter((r) => /^I\d+$/i.test(String(r[3] || '').trim()))
        .map((r) => ({ family: r[0], family_ar: r[1], unit: r[2], item_id: String(r[3]).trim(), name: r[4], factor: r[6] }));
    } catch (e) { toast(t('fam_import_bad'), 'err'); return; }
    if (!rows.length) { toast(t('fam_import_bad'), 'err'); return; }
    let pv;
    try { pv = await call('families.import', { rows }); } catch (e) { toast(errText(e), 'err'); return; }
    const go = await dialog((close) => [h('h3', t('fam_import')),
      h('p', t('fam_import_summary', { f: pv.families, n: pv.new_families, i: pv.items, m: pv.no_factor })),
      pv.unknown.length ? h('p.err-text', t('fam_import_unknown', { l: pv.unknown.join(', ') })) : null,
      pv.finals.length ? h('p.err-text', t('fam_import_finals', { l: pv.finals.join(', ') })) : null,
      (pv.mismatch || []).length ? h('p.err-text', t('fam_import_mismatch', { l: pv.mismatch.join(' · ') })) : null,
      h('small.muted', t('fam_import_note')),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: () => close(true) }, t('fam_import_go')))]);
    if (!go) return;
    try { await call('families.import', { rows, apply: true }); toast(t('saved'), 'ok'); refreshSoon(() => recipes(body)); }
    catch (e) { toast(errText(e), 'err'); }
  });
  file.click();
}

function editFamily(f, body) {
  const name = trackFilled(h('input.input#fm-name', { value: f ? f.name : '' }));
  const nameAr = trackFilled(h('input.input#fm-name-ar', { value: f ? f.name_ar || '' : '', dir: 'rtl' }));
  const unit = trackFilled(h('input.input#fm-unit', { value: f ? f.unit : 'KG' }));
  const active = h('input#fm-active', { type: 'checkbox', checked: !f || f.active === true });
  const members = f ? [...Data.items.values()].filter((i) => String(i.family_id || '') === f.family_id).map((i) => ({ item_id: i.item_id, factor: Number(i.family_factor) })) : [];
  const famName = (id) => Data.nameOf(Data.families.get(id) || {});
  const brand = combo({ id: 'fm-brand', options: () => Data.activeItems().filter((i) => Data.storeOf(i) !== 'FINAL' && !members.some((m) => m.item_id === i.item_id))
    .map((i) => ({ value: i.item_id, label: i.name, hint: i.unit + (i.family_id && (!f || i.family_id !== f.family_id) ? ' · ' + famName(i.family_id) : '') })) });
  const factor = trackFilled(h('input.input.num#fm-factor', { type: 'number', step: 'any', min: 0 }));
  const factorLabel = h('label', { for: 'fm-factor' });
  const label = () => { const it = Data.items.get(brand.value); factorLabel.textContent = t('fam_factor', { u: it ? it.unit : '…', f: unit.value || 'KG' }); };
  const tb = h('tbody');
  const err = h('p.err-text', '');
  brand.input.addEventListener('change', label);
  const draw = () => tb.replaceChildren(...(members.length ? members.map((m, i) => { const it = Data.items.get(m.item_id) || { name: m.item_id, unit: '' };
    return h('tr', h('td.wrap', h('bdi', it.name)), h('td.num', '1 ' + it.unit + ' = ' + fmtNum(m.factor) + ' ' + (unit.value || 'KG')),
      h('td', h('button.link', { type: 'button', onclick: () => { members.splice(i, 1); draw(); } }, t('delete')))); })
    : [h('tr', h('td.empty', { colspan: 3 }, t('fam_no_brands')))]));
  unit.addEventListener('input', () => { draw(); label(); });
  const add = () => {
    if (!brand.value) return flash(brand.input);
    if (!(Number(factor.value) > 0)) return flash(factor);
    members.push({ item_id: brand.value, factor: Number(factor.value) });
    brand.clear(); factor.value = ''; draw(); label(); brand.input.focus();
  };
  factor.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  draw(); label();
  return dialog((close) => [h('h3', f ? Data.nameOf(f) : t('fam_new')), h('small.muted', t('fam_help')),
    h('div.form-grid', field(t('fam_name'), name, { wide: true }), field(t('fam_name_ar'), nameAr, { wide: true }), field(t('fam_unit'), unit)),
    h('h4', t('fam_brands')),
    h('div.form-grid', field(t('item'), brand, { wide: true }), h('div.field', factorLabel, factor),
      h('div.field.end', h('button.btn', { type: 'button', onclick: add }, t('add_line')))),
    h('div.table-wrap', h('table', tb)),
    f ? h('label.check', active, ' ', t('fam_active')) : '', err,
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
      h('button.btn', { type: 'button', onclick: async (e) => {
        const btn = e.currentTarget;
        if (!name.value.trim()) return flash(name);
        btn.disabled = true;
        try {
          await call('families.save', { family_id: f ? f.family_id : '', name: name.value, name_ar: nameAr.value, unit: unit.value, active: active.checked, members });
          toast(t('saved'), 'ok'); close(true);
          refreshSoon(() => recipes(body));
        } catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
      } }, t('save')))]);
}

/** Rows of a CSV text (quotes, commas and new lines inside quotes). */
// a CSV saved by Excel on an Arabic Windows is not UTF-8 but Windows-1256: read either
async function fileText(f) {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1256').decode(buf); }
}
function csvRows(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  // Excel's "Unicode text" is separated by tabs
  const first = text.split('\n')[0];
  const sep = first.includes('\t') && !first.includes(',') ? '\t' : ',';
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
