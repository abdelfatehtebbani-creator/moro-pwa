// Reports and sending: report cards in three groups, the options each report needs, a preview table,
// then PDF (formal print layout), Excel (formatted .xlsx) or WhatsApp. The preview clears after
// sending/saving and when switching report (as in MORO v8).
import { call } from '../api.js';
import { Data, STORES } from '../data.js';
import { MovStore } from '../movstore.js';
import { t, errText } from '../i18n.js';
import { h, toast, flash, fmtNum, fmtDate, trackFilled, dialog } from '../ui.js';
import { REPORTS, reportText } from '../reports.js';
import { combo } from '../components.js';
import { localize } from '../reports-ar.js';
import { reportToXlsx, recordCount } from '../xlsx.js';
import * as analysis from './analysis.js';

let selected = 'fast';
const state = {};        // options per report, kept while the app is open


function multiSelect(id, options, chosen, hint = 'lookup_hint') {
  const search = trackFilled(h('input.input#' + id + '-q', { type: 'search', placeholder: t(hint) }));
  const box = h('div.ms-list');
  const count = h('small.muted', '');
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const opts = options().filter((o) => !q || o.label.toLowerCase().includes(q));
    box.replaceChildren(...opts.slice(0, 500).map((o) => {
      const cb = h('input', { type: 'checkbox', checked: chosen.has(o.value) });
      cb.addEventListener('change', () => { cb.checked ? chosen.add(o.value) : chosen.delete(o.value); count.textContent = t('selected_n', { n: chosen.size }); });
      return h('label.ms-row', cb, h('bdi', o.label));
    }));
    count.textContent = t('selected_n', { n: chosen.size });
  };
  search.addEventListener('input', draw);
  const all = h('button.link', { type: 'button', onclick: () => { options().filter((o) => !search.value || o.label.toLowerCase().includes(search.value.toLowerCase())).forEach((o) => chosen.add(o.value)); draw(); } }, t('select_all'));
  const none = h('button.link', { type: 'button', onclick: () => { chosen.clear(); draw(); } }, t('select_none'));
  draw();
  return h('div.ms', search, box, h('div.ms-foot', count, all, none));
}

// two tabs: the reports (tables) and the charts, each shown to whoever may open it
let section = '';
export function render(root) {
  const tables = REPORTS.some((r) => Data.can('report.' + r.id));
  const parts = [tables ? 'tables' : null, Data.can('charts.view') ? 'charts' : null].filter(Boolean);
  if (!parts.includes(section)) section = parts[0] || 'tables';
  const box = h('div');
  const bar = h('div.tabs.lpo-sections');
  const draw = () => {
    bar.replaceChildren(...parts.map((p) => h('button', { type: 'button', class: section === p ? 'on' : '', onclick: () => { section = p; draw(); } },
      t(p === 'tables' ? 'rep_tab_tables' : 'rep_tab_charts'))));
    (section === 'charts' ? analysis.render : renderTables)(box);
  };
  root.replaceChildren(parts.length > 1 ? bar : '', box);
  draw();
}

function renderTables(root) {
  const reports = REPORTS.filter((r) => Data.can('report.' + r.id) && (!r.prices || Data.can('see_prices')));
  const cards = h('div.rep-cards');
  // the list of reports folded: its title shows the one chosen; opened to choose another
  const typeName = h('span.rep-type-name');
  const typeBox = h('details.card.rep-type', h('summary', h('h2', t('report_type')), typeName), cards);
  const opts = h('div.rep-opts');
  const preview = h('div.rep-preview');
  const status = h('p.form-status', '');
  let current = null;            // last built report

  const itemOpts = (store) => () => Data.activeItems().filter((i) => !store || Data.storeOf(i) === store).sort((a, b) => a.name.localeCompare(b.name))
    .map((i) => ({ value: i.item_id, label: i.name }));
  const sectionOpts = () => [...Data.parties.values()].filter((p) => ['section', 'shop', 'affiliate'].includes(p.kind)).sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: p.party_id, label: p.name }));

  function drawCards() {
    const groups = { stock: t('rep_group_stock'), move: t('rep_group_move'), orders: t('rep_group_orders'), other: t('rep_group_other') };
    cards.replaceChildren(...Object.keys(groups).map((g) => h('div.rep-group', h('div.rep-group-title', groups[g]),
      reports.filter((r) => r.group === g).map((r) => h('button.rep-card', { type: 'button', class: r.id === selected ? 'on' : '',
        onclick: () => { selected = r.id; clearPreview(); drawCards(); drawOpts(); typeBox.open = false; } }, t('rep_' + r.id))))));
    typeName.textContent = selected ? t('rep_' + selected) : '';
    if (!selected) typeBox.open = true;
  }

  function opt(id) {
    if (!state[id]) {
      const today = Data.todayIso();
      state[id] = { from: today.slice(0, 8) + '01', to: today, mode: 'all', detail: 'summary', days: 90, zero: false, foodOnly: false,
        packOnly: false, items: new Set(), sections: new Set(), zone: 'DRY', stores: new Set(STORES), year: Number(today.slice(0, 4)),
        months: new Set([Number(today.slice(5, 7))]), period: 'monthly' };
    }
    return state[id];
  }

  // the options of a report, as low as they can be: small fields side by side on one line, the long lists
  // (stores, departments, items, months) folded to one line saying what is chosen, opened to change
  function drawOpts() {
    const rep = reports.find((r) => r.id === selected);
    const p = opt(selected);
    const o = rep.opts;
    const line = [];            // small controls side by side
    const folds = [];           // the folded lists
    const fold = (label, summaryText, body) => {
      const sum = h('span.rep-fold-val', summaryText());
      const d = h('details.rep-fold', h('summary', h('b', label + ': '), sum), h('div.rep-fold-in', body));
      d.addEventListener('change', () => { sum.textContent = summaryText(); });
      d.addEventListener('click', () => setTimeout(() => { sum.textContent = summaryText(); }, 0));
      return d;
    };
    const seg = (keys, cur, set, label) => h('div.tabs.rep-seg', keys.map((m) => h('button', { type: 'button', class: cur === m ? 'on' : '', onclick: () => { set(m); drawOpts(); } }, t(label + m))));
    const toggle = (checked, text, on) => { const cb = h('input', { type: 'checkbox', checked }); cb.addEventListener('change', () => on(cb.checked, cb)); return h('label.rep-tog', cb, text); };
    if (o.includes('item1')) {
      // one item, typed or picked
      const one = combo({ id: 'rp-item1', options: itemOpts(), placeholder: t('lookup_hint'), onPick: (v) => { p.item = v; } });
      if (p.item) one.set(p.item);
      line.push(h('label.rep-inl.rep-item1', t('item'), one.el));
    }
    if (o.includes('since')) {
      // from: empty = since the item's first entry
      const from = trackFilled(h('input.input.rep-date#rp-lfrom', { type: 'date', value: p.lfrom || '' }));
      const to = trackFilled(h('input.input.rep-date#rp-lto', { type: 'date', value: p.to }));
      from.addEventListener('change', () => { p.lfrom = from.value; });
      to.addEventListener('change', () => { p.to = to.value; });
      line.push(h('label.rep-inl', t('from'), from), h('button.link', { type: 'button', onclick: () => { from.value = p.lfrom = ''; } }, t('rep_since_first')),
        h('label.rep-inl', t('to'), to));
    }
    if (o.includes('dates')) {
      const from = trackFilled(h('input.input.rep-date#rp-from', { type: 'date', value: p.from }));
      const to = trackFilled(h('input.input.rep-date#rp-to', { type: 'date', value: p.to }));
      from.addEventListener('change', () => { p.from = from.value; });
      to.addEventListener('change', () => { p.to = to.value; });
      const quick = h('select.input.rep-quick', h('option', { value: '' }, t('rep_quick')), [[0, 'today'], [6, 'last_7'], [29, 'last_30'], [364, 'last_year']].map(([d, k]) => h('option', { value: d }, t(k))));
      quick.addEventListener('change', () => {
        if (quick.value === '') return;
        const d = new Date(Data.todayIso() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - Number(quick.value));
        from.value = p.from = d.toISOString().slice(0, 10); to.value = p.to = Data.todayIso(); quick.value = '';
      });
      line.push(h('label.rep-inl', t('from'), from), h('label.rep-inl', t('to'), to), quick);
    }
    if (o.includes('asof')) {
      const at = trackFilled(h('input.input.rep-date#rp-asof', { type: 'date', value: p.asof || Data.todayIso(), max: Data.todayIso() }));
      at.addEventListener('change', () => { p.asof = at.value; });
      const monthEnd = () => { const d = new Date(Data.todayIso().slice(0, 8) + '01T00:00:00Z'); d.setUTCDate(0); at.value = p.asof = d.toISOString().slice(0, 10); };
      line.push(h('label.rep-inl', t('as_of'), at), h('button.link', { type: 'button', onclick: () => { at.value = p.asof = Data.todayIso(); } }, t('today')),
        h('button.link', { type: 'button', onclick: monthEnd }, t('last_month_end')));
    }
    if (o.includes('days')) {
      const d = trackFilled(h('input.input.num.rep-num#rp-days', { type: 'number', min: 1, value: p.days }));
      d.addEventListener('input', () => { p.days = Number(d.value) || 90; });
      line.push(h('label.rep-inl', t('days_period'), d));
    }
    if (o.includes('mode')) line.push(seg(['all', 'in', 'out'], p.mode, (m) => { p.mode = m; }, 'mode_'));
    if (o.includes('detail')) line.push(seg(['summary', 'detailed'], p.detail, (m) => { p.detail = m; }, 'detail_'));
    if (o.includes('period')) line.push(seg(['weekly', 'monthly', 'yearly'], p.period, (m) => { p.period = m; }, 'period_'));
    if (o.includes('foodPack')) {
      let fl, pl;
      fl = toggle(p.foodOnly, t('food_only'), (v) => { p.foodOnly = v; if (v) { p.packOnly = false; pl.querySelector('input').checked = false; } });
      pl = toggle(p.packOnly, t('pack_only'), (v) => { p.packOnly = v; if (v) { p.foodOnly = false; fl.querySelector('input').checked = false; } });
      line.push(fl, pl);
    }
    if (o.includes('zero')) line.push(toggle(p.zero, t('show_zero'), (v) => { p.zero = v; }));
    if (o.includes('year')) {
      const y = h('select.input.rep-num#rp-year');
      const now = Number(Data.todayIso().slice(0, 4));
      for (let v = now - 3; v <= now + 1; v++) y.append(h('option', { value: v, selected: v === p.year }, v));
      y.addEventListener('change', () => { p.year = Number(y.value); });
      line.push(h('label.rep-inl', t('year'), y));
      const months = h('div.months', Array.from({ length: 12 }, (_, i) => {
        const cb = h('input', { type: 'checkbox', checked: p.months.has(i + 1) });
        cb.addEventListener('change', () => { cb.checked ? p.months.add(i + 1) : p.months.delete(i + 1); });
        return h('label.check', cb, ' ', t('month_' + (i + 1)));
      }));
      folds.push(fold(t('rep_months'), () => (p.months.size === 12 || !p.months.size ? t('rep_all') : String(p.months.size)), months));
    }
    if (o.includes('list')) {
      const list = selected === 'fast' ? 'FAST' : 'SENSITIVE';
      line.push(h('span.muted', t('list_count', { n: Data.list(list).size })));
      if (Data.can('lists.save')) line.push(h('button.link', { type: 'button', onclick: () => editList(list) }, t('edit_list')));
    }
    if (o.includes('stores')) {
      const boxes = h('div.months', STORES.map((st) => {
        const cb = h('input', { type: 'checkbox', checked: p.stores.has(st) });
        cb.addEventListener('change', () => { cb.checked ? p.stores.add(st) : p.stores.delete(st); });
        return h('label.check', cb, ' ', t('store_' + st));
      }));
      folds.push(fold(t('stores'), () => (p.stores.size === STORES.length ? t('rep_all') : p.stores.size ? [...p.stores].map((x) => t('store_' + x)).join('، ') : t('rep_none')), boxes));
    }
    if (o.includes('sections')) folds.push(fold(t('departments'), () => (p.sections.size ? t('rep_n_chosen', { n: p.sections.size }) : o.includes('items?') && p.items.size ? t('rep_all') : t('rep_none')), multiSelect('rp-sec', sectionOpts, p.sections, 'dept_hint')));
    if (o.includes('zoneItems')) {
      line.push(seg(STORES, p.zone, (z) => { p.zone = z; p.items.clear(); }, 'store_'));
      folds.push(fold(t('items'), () => (p.items.size ? t('rep_n_chosen', { n: p.items.size }) : t('rep_none')), multiSelect('rp-items', itemOpts(p.zone), p.items)));
    }
    if (o.includes('items') || o.includes('items?')) {
      const optional = o.includes('items?');
      folds.push(fold(t('items'), () => (p.items.size ? t('rep_n_chosen', { n: p.items.size }) : optional ? t('rep_all') : t('rep_none')), multiSelect('rp-items', itemOpts(), p.items)));
    }
    const run1 = h('button.btn.save-btn.rep-run#rp-run', { type: 'button', onclick: run }, t('create_report'));
    // the button ends the last line (no line of its own)
    if (folds.length) folds.push(run1); else line.push(run1);
    opts.replaceChildren(h('h2', t('rep_' + selected)), line.length ? h('div.rep-line', line) : '', folds.length ? h('div.rep-folds', folds) : '', status);
  }

  async function editList(list) {
    const chosen = new Set(Data.list(list));
    const ok = await dialog((close) => [h('h3', t('edit_list')), multiSelect('dl', itemOpts(), chosen),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
        h('button.btn', { type: 'button', onclick: async () => {
          try { await call('lists.save', { list, item_ids: [...chosen] }); await Data.refresh(); close(true); } catch (e) { toast(errText(e), 'err'); }
        } }, t('save')))]);
    if (ok) { toast(t('saved'), 'ok'); drawOpts(); }
  }

  async function run() {
    const rep = reports.find((r) => r.id === selected);
    const p = opt(selected);
    if ((rep.opts.includes('items') || rep.opts.includes('zoneItems')) && !p.items.size) { status.textContent = t('choose_items'); status.className = 'form-status warn'; return; }
    if (rep.opts.includes('item1') && !p.item) { status.textContent = t('choose_item_one'); status.className = 'form-status warn'; return; }
    if (rep.opts.includes('since') && (!p.to || (p.lfrom && p.lfrom > p.to))) { status.textContent = t('dates_invalid'); status.className = 'form-status err'; return; }
    if (rep.opts.includes('stores') && !p.stores.size) { status.textContent = t('choose_stores'); status.className = 'form-status warn'; return; }
    if (rep.opts.includes('sections') && !p.sections.size && !(rep.opts.includes('items?') && p.items.size)) { status.textContent = t('choose_departments'); status.className = 'form-status warn'; return; }
    if (rep.opts.includes('dates') && (!p.from || !p.to || p.from > p.to)) { status.textContent = t('dates_invalid'); status.className = 'form-status err'; return; }
    status.textContent = t('loading'); status.className = 'form-status';
    let movs = [];
    let extra = null;
    let note = '';
    try {
      if (rep.needs === 'orders') extra = await call('orders.report', { from: p.from, to: p.to });
      else if (rep.needs) extra = await call('report.' + rep.needs, { from: p.from, to: p.to, asof: p.asof });
      // the orders reports read the server's data only; the others also read the movements
      if (rep.needs !== 'orders' && !['fast', 'sensitive', 'min', 'expiry', 'near'].includes(selected)) {
        const res = await MovStore.all();
        movs = res.list;
        if (res.stale) note = '  ·  ' + t('offline_data', { at: new Date(res.at).toLocaleString('en-GB') });
        if (res.list.some((m) => m.pending)) note += '  ·  ' + t('includes_pending');
      }
    } catch (e) { status.textContent = errText(e); status.className = 'form-status err'; return; }
    current = rep.build(p, movs.filter((m) => m.status !== 'deleted'), extra);
    // on an Arabic screen the report is in Arabic: preview, print, Excel and WhatsApp
    if (document.documentElement.lang === 'ar') current = localize(current);
    // the dispatching record: the quality officer's review of each day, under the table
    if (current.review) current.foot = reviewFoot(current.review);
    status.textContent = t('report_rows', { n: recordCount(current.rows) }) + note; status.className = 'form-status ' + (note ? 'warn' : 'ok');
    drawPreview();
  }

  function reviewFoot(rv) {
    return rv.days.map((d) => {
      const v = rv.reviews.find((x) => x.date === d);
      // short parts, each kept whole (a date or a Latin name inside Arabic text otherwise jumps around)
      const iso = (x) => '⁨' + x + '⁩';
      const day = (s) => '⁦' + String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) + '⁩';
      const parts = [t('dr_title'), t('dr_day', { d: day(d) })];
      if (!v) parts.push(t('dr_not_yet'));
      else {
        parts.push(t('dr_ok', { v: v.ok ? t('yes') : t('no') }));
        if (v.note) parts.push(t('dr_note', { n: iso(v.note) }));
        parts.push(t('dr_who', { u: iso(v.by) }), t('dr_when', { d: day(String(v.at).slice(0, 10)) }));
      }
      return parts.map(iso).join('  |  ');
    });
  }

  // the quality officer reviews each day of the record: complete and matching, yes or no, and a note
  function reviewBox(c) {
    if (!c.review || !c.review.days.length || !Data.can('dispatch.review')) return null;
    return h('div.form-card.dr-review', h('div', h('b', t('dr_title'))), h('small.muted', t('dr_help')), ...c.review.days.map((d) => {
      const v = c.review.reviews.find((x) => x.date === d) || {};
      const ok = h('select.input', h('option', { value: '' }, '—'), h('option', { value: 'yes' }, t('yes')), h('option', { value: 'no' }, t('no')));
      ok.value = v.date ? (v.ok ? 'yes' : 'no') : '';
      const note = h('input.input', { type: 'text', maxlength: 500, value: v.note || '', placeholder: t('note') });
      return h('div.dr-day', h('b.num', fmtDate(d)), ok, note, h('button.btn.secondary.small', { type: 'button', onclick: async (e) => {
        if (!ok.value) { flash(ok); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try { await call('dispatch.review', { date: d, ok: ok.value === 'yes', note: note.value.trim() }); toast(t('saved'), 'ok'); run(); }
        catch (ex) { toast(errText(ex), 'err'); btn.disabled = false; }
      } }, t('save')));
    }));
  }

  function cellText(v, type) {
    if (v === '' || v === null || v === undefined) return '';
    if (type === 'd') return fmtDate(v);
    if (type === 'p') return (Number(v) * 100).toFixed(1) + '%';
    if (type === 'm') return Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (type === 'n') return fmtNum(v);
    return String(v);
  }

  // a phone: a wide report reads as one card per row (the first column as its title, the others as label and value),
  // so nothing needs a sideways move
  function rowCards(c) {
    const kind = (i) => (['n', 'm', 'p'].includes(c.columns[i].type) ? 'num' : '');
    // the card's title: the item (or name, shop) column when there is one, else the first
    let ti = c.columns.findIndex((col) => /^(item|material|name|product|shop|المادة|الصنف|الاسم|المنتج|المحل)/i.test(String(col.label).trim()));
    if (ti < 0) ti = 0;
    return h('div.rep-cards-m', { dir: c.rtl ? 'rtl' : 'ltr' }, ...(c.rows.length ? c.rows.slice(0, 500).map((r) => h('div.rep-row',
      h('div.rep-row-title', cellText(r[ti], c.columns[ti].type) || '—'),
      h('dl.rep-row-kv', ...r.flatMap((v, j) => {
        const s = j === ti ? '' : cellText(v, c.columns[j].type);
        return s === '' ? [] : [h('dt', c.columns[j].label), h('dd', { class: kind(j) }, s)];
      })))) : [h('p.empty', (c.labels || {}).none || 'No data')]),
      c.rows.length > 500 ? h('p.muted', t('rep_more_rows', { n: c.rows.length - 500 })) : '');
  }

  function drawPreview() {
    if (!current) { preview.replaceChildren(h('p.empty', t('preview_empty'))); return; }
    const c = current;
    const phone = window.matchMedia('(max-width: 640px)').matches && c.columns.length > 3;
    preview.replaceChildren(
      h('div.rep-head', h('b', c.title), h('span.muted', c.subtitle)),
      phone ? rowCards(c) : h('div.table-wrap.tall', h('table.rep-table', { dir: c.rtl ? 'rtl' : 'ltr' }, h('thead', h('tr', c.columns.map((col) => h('th', col.label)))),
        h('tbody', c.rows.length ? c.rows.map((r) => h('tr', r.map((v, i) => h('td', { class: ['n', 'm', 'p'].includes(c.columns[i].type) ? 'num' : '' }, cellText(v, c.columns[i].type))))) :
          h('tr', h('td.empty', { colspan: c.columns.length }, (c.labels || {}).none || 'No data'))))),
      (c.foot || []).length ? h('div.rep-foot', c.foot.map((x) => h('p', x))) : '',
      reviewBox(c) || '',
      h('div.form-actions',
        h('button.btn', { type: 'button', onclick: pdf }, t('save_pdf')),
        h('button.btn', { type: 'button', onclick: excel }, t('save_excel')),
        h('button.btn.wa', { type: 'button', onclick: whatsapp }, t('send_whatsapp'))));
  }

  function clearPreview() { current = null; drawPreview(); status.textContent = ''; }

  const fileName = (ext) => current.title.replace(/[\\/:*?"<>|]/g, '-') + '_' + Data.todayIso() + '.' + ext;

  function excel() {
    // Excel: the right-to-left sheet orders the parts itself; the direction marks are left out
    const blob = reportToXlsx({ ...current, company: 'ALAKER SWEETS', foot: (current.foot || []).map((x) => x.replace(/[⁦-⁩]/g, '')) });
    const a = h('a', { href: URL.createObjectURL(blob), download: fileName('xlsx') });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(t('excel_saved'), 'ok');
    clearPreview();
  }

  function pdf() {
    const c = current;
    const L = c.labels || {};
    const area = h('div#print-area', { dir: c.rtl ? 'rtl' : 'ltr', class: c.wide ? 'pr-wide' : '' },
      h('div.pr-company', 'ALAKER SWEETS'), h('div.pr-sub', L.system || 'Inventory Management System'),
      h('div.pr-title', c.title),
      h('div.pr-meta', h('b', c.subtitle), h('span', (L.printed || 'Printed: ') + new Date().toLocaleString('en-GB'))),
      h('table.pr-table', h('thead', h('tr', c.columns.map((col) => h('th', col.label)))),
        h('tbody', c.rows.map((r) => h('tr', r.map((v, i) => h('td', { class: ['n', 'm', 'p'].includes(c.columns[i].type) ? 'num' : c.columns[i].type === 'd' ? 'ctr' : '' }, cellText(v, c.columns[i].type))))))),
      h('div.pr-count', (L.records || 'Number of records: ') + recordCount(c.rows)),
      (c.foot || []).length ? h('div.pr-foot', c.foot.map((x) => h('p', x))) : null,
      h('div.pr-note', L.note || 'This report was generated by MORO. To keep it as a file choose "Save as PDF" in the print window.'));
    document.body.append(area);
    document.title = fileName('pdf').replace(/\.pdf$/, '');
    const done = () => { area.remove(); document.title = 'MORO – Management of Operations, Resources & Orders'; window.removeEventListener('afterprint', done); clearPreview(); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  async function whatsapp() {
    const text = reportText(current, fmtNum, fmtDate);
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch { /* not allowed */ }
    if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      try { await navigator.share({ text }); clearPreview(); return; } catch { /* cancelled */ }
    }
    // long reports do not fit in a link: the text is in the clipboard, WhatsApp opens to paste it
    const url = text.length <= 1800 ? 'https://wa.me/?text=' + encodeURIComponent(text) : 'https://web.whatsapp.com/';
    window.open(url, '_blank', 'noopener');
    toast(copied ? t('wa_copied') : t('wa_opened'), 'ok');
    clearPreview();
  }

  root.replaceChildren(h('div.rep-layout', typeBox, h('div.card', opts), h('div.card.rep-out', h('h2', t('preview')), preview)));
  drawCards();
  drawOpts();
  drawPreview();
}
