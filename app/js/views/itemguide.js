// The item guide (route itemguide): every active item with its picture, its English and its Arabic name and its
// unit, for whoever wants to learn them (many users know the items by their common English name). Read only: no
// price and no quantity. A search finds an item by either name; a filter by store or by department.
import { call } from '../api.js';
import { Data, STORES } from '../data.js';
import { t, getLang } from '../i18n.js';
import { h } from '../ui.js';
import { kv } from '../db.js';

let source = 'all';
let query = '';
const pics = {};

// a department named "Section (عربي) English": both parts
const deptParts = (n) => { const m = /^\s*section\s*\(([^)]+)\)\s*(.+)$/i.exec(String(n || '')); return m ? { ar: m[1].trim(), en: m[2].trim() } : { ar: String(n || ''), en: String(n || '') }; };
const deptName = (n) => deptParts(n)[getLang() === 'ar' ? 'ar' : 'en'];

/** The pictures of the rows that came into view: from the device first, then from the server (60 at a time). */
async function paint(els) {
  const want = [];
  for (const e of els) {
    const id = e.dataset.pic;
    if (pics[id] === undefined) { const got = await kv.get('pic:' + id).catch(() => null); if (got) pics[id] = got; }
    if (pics[id]) e.src = pics[id]; else if (!want.includes(id)) want.push(id);
  }
  for (let i = 0; i < want.length; i += 60) {
    try {
      const got = await call('items.photos', { ids: want.slice(i, i + 60) });
      for (const [id, data] of Object.entries(got || {})) { pics[id] = data; kv.set('pic:' + id, data).catch(() => {}); }
    } catch { return; }
  }
  if (want.length) els.forEach((e) => { if (pics[e.dataset.pic]) e.src = pics[e.dataset.pic]; });
}

export function render(root) {
  const depts = Data.producingDepts();
  const stores = STORES.filter((s) => s !== 'FINAL' && Data.activeItems().some((i) => Data.storeOf(i) === s));
  const search = h('input.input#ig-search', { type: 'search', placeholder: t('ig_search'), value: query, autocomplete: 'off' });
  const pick = h('select.input#ig-source', { 'aria-label': t('ig_source') },
    h('option', { value: 'all' }, t('all')),
    h('optgroup', { label: t('ig_stores') }, stores.map((s) => h('option', { value: 's:' + s }, t('store_' + s)))),
    depts.length ? h('optgroup', { label: t('ig_depts') }, depts.map((d) => h('option', { value: 'd:' + d.party_id }, deptName(d.name)))) : null);
  pick.value = source;
  const count = h('small.muted');
  const list = h('div.ig-list');

  // the pictures are fetched only for the rows on the screen
  const seen = new IntersectionObserver((entries) => {
    const els = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    els.forEach((e) => seen.unobserve(e));
    if (els.length) paint(els);
  }, { rootMargin: '300px' });

  const inSource = (i) => source === 'all' || (source.startsWith('s:') ? Data.storeOf(i) === source.slice(2)
    : Data.storeOf(i) === 'FINAL' && i.dept === source.slice(2));
  const groupOf = (i) => {
    if (Data.storeOf(i) === 'FINAL' && i.dept) { const p = Data.parties.get(i.dept); return { k: '1|' + (p ? p.name : i.dept), label: deptName(p ? p.name : i.dept) }; }
    return { k: '0|' + STORES.indexOf(Data.storeOf(i)), label: t('store_' + Data.storeOf(i)) };
  };

  function draw() {
    const q = query.trim().toLowerCase();
    const items = Data.activeItems().filter(inSource)
      .filter((i) => !q || (String(i.name || '') + ' ' + String(i.name_ar || '') + ' ' + String(i.item_id || '')).toLowerCase().includes(q))
      .map((i) => ({ i, g: groupOf(i) }))
      .sort((a, b) => a.g.k.localeCompare(b.g.k) || String(a.i.name || '').localeCompare(String(b.i.name || '')));
    count.textContent = t('ig_count').replace('{n}', items.length);
    seen.disconnect();
    const rows = [];
    let last = null;
    items.forEach(({ i, g }) => {
      if (g.k !== last) { last = g.k; rows.push(h('div.ig-group', g.label)); }
      const img = i.online_photo ? h('img.ig-pic', { alt: '', 'data-pic': i.online_photo, loading: 'lazy' }) : h('div.ig-pic.ig-nopic', '📦');
      rows.push(h('div.ig-row', img,
        h('div.ig-names', h('bdi.ig-en', { dir: 'ltr' }, i.name || ''), h('bdi.ig-ar', { dir: 'rtl' }, String(i.name_ar || '').trim() || '—')),
        h('small.ig-unit', i.unit || '')));
      if (i.online_photo) seen.observe(img);
    });
    list.replaceChildren(...(rows.length ? rows : [h('p.empty', t('no_rows'))]));
  }

  search.addEventListener('input', () => { query = search.value; draw(); });
  pick.addEventListener('change', () => { source = pick.value; draw(); });
  root.replaceChildren(h('div.card.ig',
    h('p.muted', t('ig_intro')),
    h('div.ig-sticky', h('div.ig-tools', search, pick), count), list));
  // the search and the filter stay at hand when scrolling: just under the top bar
  const bar = document.querySelector('.topbar');
  root.querySelector('.ig-sticky').style.top = (bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0) + 'px';
  draw();
}
