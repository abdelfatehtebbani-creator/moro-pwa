// A line of a purchase order that names no item of MORO («صنف جديد»): whoever receives the goods says which item it is,
// or adds it to the list. Nothing is saved here: the answer goes with the receipt (server: Lpo.receive).
import { Data } from './data.js';
import { t } from './i18n.js';
import { h, flash, fmtNum, trackFilled, dialog } from './ui.js';
import { combo, field, storePill } from './components.js';
import { similarItems } from './similar.js';

const key = (s) => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
const RAW = ['DRY', 'CHILLED'];

/** The stores a new item may be added to by this user: theirs, without the final products (made by a department, priced by the admin). */
export const newItemStores = () => Data.myStores('receive').filter((s) => s !== 'FINAL');

/** The LPO's unit is not one of the item's: how many stock units it holds. Resolves the number, or undefined. */
function askFactor(it, unit) {
  const n = trackFilled(h('input.input.num#ni-link-factor', { type: 'number', min: 0, step: 'any' }));
  return dialog((close) => [h('h3', h('bdi', Data.nameOf(it))), h('p', t('ni_link_unit', { u: unit })),
    h('div.buy-line', { dir: 'ltr' }, h('span.nowrap', '1 ' + unit + ' ='), n, h('span', it.unit)),
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')),
      h('button.btn', { type: 'button', onclick: () => (Number(n.value) > 0 ? close(Number(n.value)) : flash(n)) }, t('ni_confirm')))]);
}

/**
 * line: {name, description, unit, qty}; def: what was said before (to change it).
 * Resolves {item_id, pack_factor} (an item of the list), {name, name_ar, store, unit, pack_factor, family_id | new_family, family_factor}
 * (a new one), or undefined.
 */
export async function defineItem(line, def) {
  const bought = key(line.unit), typed = line.name || line.description, was = def && !def.item_id ? def : null;
  const picked = await dialog((close) => {
    // ---------- one of the list
    const mine = Data.activeItems().filter((i) => Data.canStore(Data.storeOf(i), 'receive'));
    const choice = (it) => {
      const known = !bought || Data.factorOf(it, bought), ok = known || Data.can('packaging'), my = Data.canStore(Data.storeOf(it), 'receive');
      return h('button.ni-same', { type: 'button', disabled: !ok || !my, onclick: () => close({ item: it, ask: !known }) },
        h('span', h('bdi', it.name), it.name_ar ? h('small.muted', ' ', h('bdi', it.name_ar)) : ''),
        h('span', storePill(Data.storeOf(it)), ' ', h('small.muted', h('bdi', fmtNum(Data.qty(it.item_id)) + ' ' + it.unit))),
        !my ? h('small.err-text', t('store_not_yours')) : !ok ? h('small.err-text', t('ni_unit_unknown', { u: bought })) : null);
    };
    const same = similarItems([line.name, line.description], Data.activeItems());
    const other = combo({ id: 'ni-other', placeholder: t('lookup_hint'),
      options: () => mine.slice().sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.item_id, label: Data.nameOf(i), alt: i.name, hint: i.unit })),
      onPick: (v) => { const it = v && Data.items.get(v); otherBox.replaceChildren(...(it ? [choice(it)] : [])); } });
    const otherBox = h('div.ni-list');
    const sameBox = h('section.ni-part', h('h4', t(same.length ? 'ni_same' : 'ni_none')), h('div.ni-list', same.map(choice)),
      h('details', h('summary', t('ni_other')), field(t('item'), other), otherBox));

    // ---------- a new one
    const stores = newItemStores();
    if (!stores.length) {
      return [h('h3', t('ni_title')), h('p', h('b', h('bdi', typed))), sameBox, h('p.muted', t('ni_no_store')),
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')))];
    }
    const arabic = /[\u0621-\u064a]/.test(typed);
    const name = trackFilled(h('input.input#ni-name', { value: was ? was.name : typed, dir: 'auto' }));
    const nameAr = trackFilled(h('input.input#ni-name-ar', { value: was ? was.name_ar : arabic ? typed : '', dir: 'rtl' }));
    const store = h('select.input#ni-store', stores.length > 1 ? h('option', { value: '' }, '—') : null, stores.map((s) => h('option', { value: s }, t('store_' + s))));
    store.value = was ? was.store : stores.length > 1 ? '' : stores[0];
    const unit = combo({ id: 'ni-unit', options: () => Data.unitOptions(bought) });
    unit.set(was ? was.unit : bought);
    const holds = trackFilled(h('input.input.num#ni-holds', { type: 'number', min: 1, step: 'any', value: was && was.pack_factor ? was.pack_factor : '' }));
    const holdsUnit = h('span');
    const holdsBox = h('div.field', h('label', { for: 'ni-holds' }, t('ni_holds', { u: bought })), h('div.buy-line', { dir: 'ltr' }, h('span.nowrap', '1 ' + bought + ' ='), holds, holdsUnit));
    // a raw material is classed in a generic material with what its base unit holds (as when it is added in the items screen)
    const fams = [...Data.families.values()].filter((f) => f.active === true).sort((a, b) => Data.nameOf(a).localeCompare(Data.nameOf(b)));
    const fam = h('select.input#ni-fam', h('option', { value: '' }, '—'), fams.map((f) => h('option', { value: f.family_id }, Data.nameOf(f) + ' (' + f.unit + ')')),
      h('option', { value: 'new' }, '+ ' + t('fam_new')));
    fam.value = was ? (was.new_family ? 'new' : was.family_id || '') : '';
    const nf = (was && was.new_family) || {};
    const nfName = trackFilled(h('input.input#ni-nf', { dir: 'ltr', placeholder: 'Vegetable ghee', value: nf.name || '' }));
    const nfAr = trackFilled(h('input.input#ni-nf-ar', { dir: 'rtl', placeholder: 'سمنة نباتية', value: nf.name_ar || '' }));
    const nfUnit = trackFilled(h('input.input#ni-nf-unit', { dir: 'ltr', value: nf.unit || 'KG' }));
    const newFam = h('div', field(t('fam_name'), nfName), field(t('fam_name_ar'), nfAr), field(t('fam_unit'), nfUnit));
    const factor = trackFilled(h('input.input.num#ni-factor', { type: 'number', min: 0, step: 'any', value: was && was.family_factor ? was.family_factor : '' }));
    const factorLbl = h('label', { for: 'ni-factor' });
    const famBox = h('div', field(t('fam_word_title'), fam), newFam, h('div.field', factorLbl, factor));
    const base = () => key(unit.input.value);
    let auto = false;
    const draw = () => {
      holdsBox.hidden = !bought || !base() || base() === bought;
      holdsUnit.textContent = base();
      famBox.hidden = !RAW.includes(store.value);
      newFam.hidden = fam.value !== 'new';
      const fu = fam.value === 'new' ? key(nfUnit.value) || 'KG' : (Data.families.get(fam.value) || {}).unit || '…';
      factorLbl.textContent = t('fam_factor', { f: fu, u: base() || '…' });
      // the same unit on both sides: 1
      if (key(fu) === base() && !factor.value) { factor.value = '1'; auto = true; } else if (auto && key(fu) !== base()) { factor.value = ''; auto = false; }
    };
    factor.addEventListener('input', () => { auto = false; });
    [store, fam].forEach((x) => x.addEventListener('change', draw));
    nfUnit.addEventListener('input', draw);
    ['input', 'change'].forEach((e) => unit.input.addEventListener(e, draw));
    draw();
    const err = h('p.err-text', '');
    const ok = () => {
      err.textContent = '';
      const n = name.value.replace(/\s+/g, ' ').trim();
      if (!n) return flash(name);
      if ([...Data.items.values()].some((i) => key(i.name) === key(n))) { err.textContent = t('ni_exists'); return flash(name); }
      if (!store.value) return flash(store);
      if (!base()) return flash(unit.input);
      const d = { name: n, name_ar: nameAr.value.trim(), store: store.value, unit: base() };
      if (!holdsBox.hidden) { if (!(Number(holds.value) >= 1)) return flash(holds); d.pack_factor = Number(holds.value); }
      if (!famBox.hidden) {
        if (!fam.value) return flash(fam);
        if (fam.value === 'new' && !nfName.value.trim()) return flash(nfName);
        if (!(Number(factor.value) > 0)) return flash(factor);
        if (fam.value === 'new') d.new_family = { name: nfName.value.trim(), name_ar: nfAr.value.trim(), unit: key(nfUnit.value) || 'KG' };
        else d.family_id = fam.value;
        d.family_factor = Number(factor.value);
      }
      return close({ def: d });
    };
    return [h('h3', t('ni_title')), h('p', h('b', h('bdi', typed)), line.name && line.description && key(line.name) !== key(line.description) ? h('small.muted', ' ', h('bdi', line.description)) : '',
      ' · ', h('bdi', fmtNum(line.qty) + ' ' + bought)), sameBox,
    h('section.ni-part', h('h4', t(same.length ? 'ni_add' : 'ni_add_new')), field(t('name'), name), field(t('name_ar'), nameAr),
      stores.length > 1 ? field(t('store'), store) : h('div.field', h('label', t('store')), h('div', storePill(stores[0]))),
      field(t('base_unit'), unit), h('small.muted', t('ni_unit_help')), holdsBox, famBox), err,
    h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn#ni-ok', { type: 'button', onclick: ok }, t('ni_confirm_new')))];
  });
  if (!picked) return undefined;
  if (picked.def) return picked.def;
  if (!picked.ask) return { item_id: picked.item.item_id };
  const f = await askFactor(picked.item, bought);
  return f ? { item_id: picked.item.item_id, pack_factor: f } : undefined;
}
