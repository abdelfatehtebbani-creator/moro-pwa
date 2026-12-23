// Users (admin): add users, change name/role, deactivate, reset a PIN, and choose exactly what each
// user may do. A user follows the defaults of their role until the admin ticks a different set.
import { call } from '../api.js';
import { Data, STORES, STORE_OPS } from '../data.js';
import { t, errText } from '../i18n.js';
import { IDLE_HOME_MINUTES } from '../config.js';
import { h, toast, flash, fmtDate, trackFilled, dialog, showable } from '../ui.js';
import { field, storePill } from '../components.js';
import { readXlsx } from '../xlsx-read.js';

const ROLES = ['admin', 'pdg', 'branch_manager', 'food_safety', 'storekeeper', 'purchasing', 'production', 'accountant', 'cashier', 'shop_assistant', 'distribution', 'dist_helper', 'section_head', 'section_assistant', 'driver', 'fleet', 'hr', 'maintenance', 'assistant'];

export async function render(root) {
  const tb = h('tbody', h('tr', h('td.empty', { colspan: 6 }, '…')));
  // by role (with how many of each), and by name
  const roleSel = h('select.input#u-filter-role', h('option', { value: '' }, t('all_roles')));
  const search = trackFilled(h('input.input#u-search', { type: 'search', placeholder: t('user_search_hint') }));
  let all = [];
  // each card of the screen folds (the list open, the settings folded)
  root.replaceChildren(h('details.card.fold-card', { open: true }, h('summary', h('h2', t('users'))),
    h('div.card-head', h('span'), h('button.btn', { type: 'button', onclick: () => edit(null) }, '+ ' + t('new_user'))),
    h('div.search', roleSel, search),
    h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('display_name')), h('th', t('username')), h('th', t('role')),
      h('th', t('permissions')), h('th', t('last_login')), h('th', ''))), tb)),
    h('small.muted', t('roles_help'))), settingsCard());

  // general settings of the app (the admin)
  function settingsCard() {
    const cur = (Data.settings || {}).idle_home_minutes;
    const input = trackFilled(h('input.input.num#set-idle', { type: 'number', min: 0, max: 240, step: 1, inputmode: 'numeric',
      value: cur !== undefined && cur !== '' ? cur : IDLE_HOME_MINUTES }));
    const save = async () => {
      const n = Number(input.value);
      if (input.value === '' || !Number.isInteger(n) || n < 0 || n > 240) { toast(t('err.idle_minutes_invalid'), 'err'); return flash(input); }
      try { await call('settings.idle', { minutes: n }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { toast(errText(e), 'err'); }
    };
    // the period closed for changes: no movement dated on or before it is saved, changed or deleted
    const closed = trackFilled(h('input.input#set-closed', { type: 'date', value: (Data.settings || {}).closed_until || '', max: Data.todayIso() }));
    const saveClosed = async () => {
      const d = closed.value;
      if (!(await confirmClose(d))) return;
      try { await call('settings.close', { date: d }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.card.fold-card', h('summary', h('h2', t('settings_general'))),
      h('details.kiosk-box', h('summary', h('b', t('idle_minutes'))),
        h('div.form-grid', field(t('idle_minutes'), input), h('div.field', h('label', '\u00a0'), h('button.btn', { type: 'button', onclick: save }, t('save')))),
        h('small.muted', t('idle_minutes_help'))),
      Data.can('settings.dayStart') ? dayStartBox() : null,
      Data.can('settings.recipeStock') ? recipeStockBox() : null,
      Data.can('settings.issueDirect') ? issueDirectBox() : null,
      Data.can('settings.hrLive') ? hrLiveBox() : null,
      Data.can('settings.deptHandAuto') ? deptHandBox() : null,
      Data.can('settings.myfilesUrl') ? myFilesBox() : null,
      Data.can('kiosk.off') ? kioskBox() : null,
      Data.can('vehicles.save') ? vehiclesBox() : null,
      Data.can('workers.import') ? workersBox() : null,
      Data.can('sales.setChannels') ? channelsBox() : null,
      Data.can('settings.close') ? h('details.kiosk-box', h('summary', h('b', t('closed_until'))), h('div.form-grid', field(t('closed_until'), closed), h('div.field', h('label', '\u00a0'), h('button.btn', { type: 'button', onclick: saveClosed }, t('save')))),
        h('small.muted', t('closed_until_help'))) : null);
  }

  // the list of workers (name, ID card number, job): each opens their own account from the sign-in screen
  function workersBox() {
    const count = h('small.muted', '…');
    const listBox = h('div.wk-list');
    // every worker of the list: name, card number, chef or helper, account opened or not; corrected or removed here
    const drawWorkers = (list) => {
      const edit = async (w) => {
        const name = h('input.input', { value: w.name });
        const qid = h('input.input', { value: w.qid, dir: 'ltr', inputmode: 'numeric' });
        const job = h('select.input', h('option', { value: 'Chef' }, t('wk_chef')), h('option', { value: 'Helper' }, t('wk_helper')));
        job.value = w.kind === 'chef' ? 'Chef' : 'Helper';
        const ok = await dialog((close) => [h('h3', t('wk_edit')), field(t('wk_name'), name), field(t('wk_qid'), qid), field(t('wk_job'), job),
          w.registered ? h('small.muted', t('wk_edit_note')) : null,
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), h('button.btn', { type: 'button', onclick: () => close(true) }, t('save')))]);
        if (!ok) return;
        try { await call('workers.save', { id: w.id, name: name.value, qid: qid.value, job: job.value }); toast(t('saved'), 'ok'); render(root); } catch (e) { toast(errText(e), 'err'); }
      };
      const del = async (w) => {
        const ok = await dialog((close) => [h('h3', t('wk_del_q', { n: w.name })), w.registered ? h('p.muted', t('wk_del_note')) : null,
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), h('button.btn.danger', { type: 'button', onclick: () => close(true) }, t('wk_delete')))]);
        if (!ok) return;
        try { await call('workers.remove', { id: w.id }); toast(t('saved'), 'ok'); render(root); } catch (e) { toast(errText(e), 'err'); }
      };
      listBox.replaceChildren(...list.length ? [h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('wk_name')), h('th', t('wk_qid')), h('th', t('wk_job')), h('th', t('wk_state')), h('th', ''))),
        h('tbody', list.map((w) => h('tr', h('td', h('bdi', w.name)), h('td', h('span.num', { dir: 'ltr' }, w.qid || '—')),
          h('td', h('span', { class: 'pill ' + (w.kind === 'chef' ? 'st-final' : 'st-dry') }, t(w.kind === 'chef' ? 'wk_chef' : 'wk_helper'))),
          h('td', w.registered ? h('span', '✅ ', h('bdi', { dir: 'ltr' }, w.username)) : h('span.muted', '⏳ ' + t('wk_not_yet'))),
          h('td.wk-acts', h('button.link', { type: 'button', onclick: () => edit(w) }, t('wk_edit_btn')), ' · ', h('button.link.wk-del', { type: 'button', onclick: () => del(w) }, t('wk_delete')))))))),
        list.some((w) => !w.qid) ? h('small.muted', t('wk_no_qid')) : ''] : []);
    };
    call('workers.summary', {}).then((s) => {
      count.textContent = '(' + t('wk_count', { w: s.workers, r: s.registered }) + ')';
      // every worker of the list: a chef or a helper, and whether they opened their account yet
      drawWorkers(s.list || []);
    }).catch(() => { count.textContent = ''; });
    const upload = () => {
      const file = h('input', { type: 'file', accept: '.xlsx' });
      file.addEventListener('change', async () => {
        const f = file.files[0];
        if (!f) return;
        let rows;
        try {
          const all = await readXlsx(f);
          // the titles' row: the first of the first rows naming a name and an ID (a sheet title may come before it)
          const lower = (r) => (r || []).map((x) => String(x || '').toLowerCase().trim());
          let hi = all.slice(0, 6).findIndex((r) => lower(r).some((x) => /name|اسم/.test(x)) && lower(r).some((x) => /qid|id|بطاق|هوي/.test(x)));
          if (hi < 0) hi = 0;
          const head = lower(all[hi]);
          const col = (re, d) => { const i = head.findIndex((x) => re.test(x)); return i >= 0 ? i : d; };
          const cn = col(/name|اسم/, 0), cq = col(/qid|id|بطاق|هوي/, 1);
          const body = all.slice(hi + 1).filter((r) => String((r || [])[cn] || '').trim());
          // the job: the column whose values are chef / helper (even without a title), else the one titled job
          const jobLike = (v) => /chef|cook|helper|assist|شيف|طباخ|مساعد/i.test(String(v || ''));
          const width = Math.max(0, ...body.map((r) => r.length));
          let cj = -1, best = 0;
          for (let i = 0; i < width; i++) { const n = body.filter((r) => jobLike(r[i])).length; if (n > best) { best = n; cj = i; } }
          if (best < body.length / 2) cj = col(/job|position|وظيف|مهن/, 2);
          rows = body.map((r) => ({ name: r[cn], qid: r[cq], job: r[cj] }));
        } catch (e) { toast(t('fam_import_bad'), 'err'); return; }
        let pv;
        try { pv = await call('workers.import', { rows }); } catch (e) { toast(errText(e), 'err'); return; }
        const go = await dialog((close) => [h('h3', t('wk_title')), h('p', t('wk_summary', { w: pv.workers, n: pv.new_workers, c: pv.chefs })),
          pv.bad ? h('p.err-text', t('wk_bad', { n: pv.bad })) : null,
          h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: () => close(true) }, t('fam_import_go')))]);
        if (!go) return;
        try { await call('workers.import', { rows, apply: true }); toast(t('saved'), 'ok'); render(root); } catch (e) { toast(errText(e), 'err'); }
      });
      file.click();
    };
    return h('details.kiosk-box', h('summary', h('b', t('wk_title')), ' ', count), h('small.muted', t('wk_help')),
      h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: upload }, t('fam_import'))), listBox);
  }

  // the company's vehicles: chosen when a trip is prepared (the driver's last one first)
  function vehiclesBox() {
    const tb = h('tbody');
    const plate = trackFilled(h('input.input#v-plate', { dir: 'ltr', placeholder: '931287' }));
    const model = trackFilled(h('input.input#v-model', { dir: 'ltr', placeholder: 'HYUNDAI I-10' }));
    const send = async (p) => { try { await call('vehicles.save', p); toast(t('saved'), 'ok'); await Data.refresh(); draw(); } catch (e) { toast(errText(e), 'err'); } };
    const draw = () => tb.replaceChildren(...Data.vehicles.slice().sort((a, b) => a.plate.localeCompare(b.plate, undefined, { numeric: true })).map((v) => {
      const on = h('input', { type: 'checkbox', checked: v.active === true, onchange: () => send({ plate: v.plate, model: v.model, active: on.checked }) });
      const row = h('tr', { class: v.active === true ? '' : 'muted' });
      // changed in place: plate and model (the trips keep the plate they had)
      const edit = () => {
        const p = trackFilled(h('input.input', { dir: 'ltr', value: v.plate }));
        const m = trackFilled(h('input.input', { dir: 'ltr', value: v.model || '' }));
        row.replaceChildren(h('td', p), h('td', m), h('td', h('button.btn', { type: 'button', onclick: () => { if (!p.value.trim()) return flash(p); send({ old_plate: v.plate, plate: p.value.trim(), model: m.value.trim(), active: v.active === true }); } }, t('save')),
          ' ', h('button.link', { type: 'button', onclick: draw }, t('cancel'))));
        p.focus();
      };
      row.append(h('td.num', h('bdi', v.plate)), h('td', h('bdi', v.model || '')),
        h('td', h('label.check', on, ' ', t('active')), ' ', h('button.link', { type: 'button', onclick: edit }, t('fam_edit'))));
      return row;
    }));
    draw();
    return h('details.kiosk-box', h('summary', h('b', t('vehicles_title')), ' ', h('small.muted', '(' + Data.vehicles.filter((v) => v.active === true).length + ')')),
      h('div.table-wrap', h('table', h('thead', h('tr', h('th', t('vehicle_no')), h('th', t('vehicle_model')), h('th', ''))), tb)),
      h('div.form-grid', field(t('vehicle_no'), plate), field(t('vehicle_model'), model),
        h('div.field.end', h('button.btn', { type: 'button', onclick: () => { if (!plate.value.trim()) return flash(plate); send({ plate: plate.value.trim(), model: model.value.trim(), active: true }); plate.value = ''; model.value = ''; } }, t('add_line')))));
  }

  // the shared device in the factory: departments shown on it, and the cards of its menu (ticked = shown)
  function kioskBox() {
    let off = { depts: [], tiles: [] };
    try { off = Object.assign(off, JSON.parse((Data.settings || {}).kiosk_off || '{}')); } catch (e) { /* none yet */ }
    const depts = Data.producingDepts().map((d) => ({ d, box: h('input', { type: 'checkbox', checked: !(off.depts || []).includes(d.party_id) }) }));
    const tiles = ['production', 'shop', 'request'].map((k) => ({ k, box: h('input', { type: 'checkbox', checked: !(off.tiles || []).includes(k) }) }));
    const save = async () => {
      try {
        await call('kiosk.off', { depts: depts.filter((x) => !x.box.checked).map((x) => x.d.party_id), tiles: tiles.filter((x) => !x.box.checked).map((x) => x.k) });
        toast(t('saved'), 'ok'); Data.refresh().catch(() => {});
      } catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.kiosk-box', h('summary', h('b', t('kiosk_settings'))), h('small.muted', t('kiosk_settings_help')),
      h('b', t('kiosk_depts')), h('div.check-grid', depts.map((x) => h('label.check', x.box, ' ', h('bdi', x.d.name)))),
      h('b', t('kiosk_tiles')), h('div.check-grid', tiles.map((x) => h('label.check', x.box, ' ', t('kiosk_tile_' + x.k)))),
      h('div.form-actions', h('button.btn', { type: 'button', onclick: save }, t('save'))));
  }

  // the address of MyFiles: a button in the menu opens it (the admin and HR)
  function myFilesBox() {
    const url = trackFilled(h('input.input#set-myfiles', { type: 'url', placeholder: 'https://…', value: (Data.settings || {}).myfiles_url || '' }));
    const save = async () => {
      try { await call('settings.myfilesUrl', { url: url.value.trim() }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.kiosk-box', h('summary', h('b', t('myfiles_title'))), h('small.muted', t('myfiles_help')),
      h('div.form-grid', field(t('myfiles_url'), url, { wide: true }), h('div.field', h('label', '\u00a0'), h('button.btn', { type: 'button', onclick: save }, t('save')))));
  }

  // the HR screen: shown to everyone as "being built" until switched on (then requests and penalties are sent)
  // the hour the working day starts: a shift opened (or an order sent) before it belongs to the day before
  function dayStartBox() {
    const cur = (Data.settings || {}).day_start_hour;
    const input = trackFilled(h('input.input.num#set-daystart', { type: 'number', min: 0, max: 12, step: 1, inputmode: 'numeric', value: cur !== undefined && cur !== '' ? cur : 5 }));
    const save = async () => {
      const n = Number(input.value);
      if (input.value === '' || !Number.isInteger(n) || n < 0 || n > 12) { toast(t('err.day_start_invalid'), 'err'); return flash(input); }
      try { await call('settings.dayStart', { hour: n }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.kiosk-box', h('summary', h('b', t('day_start_title'))),
      h('div.form-grid', field(t('day_start_hour'), input), h('div.field', h('label', '\u00a0'), h('button.btn', { type: 'button', onclick: save }, t('save')))),
      h('small.muted', t('day_start_help')));
  }

  // the producing departments' "hand to distribution" switched off: their lines count as handed when approved
  function deptHandBox() {
    const on = h('input#set-dept-hand-auto', { type: 'checkbox', checked: (Data.settings || {}).dept_hand_auto !== '0' });
    on.addEventListener('change', async () => {
      try { await call('settings.deptHandAuto', { auto: on.checked }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { on.checked = !on.checked; toast(errText(e), 'err'); }
    });
    return h('details.kiosk-box', h('summary', h('b', t('dept_hand_auto_title'))), h('label.check', on, ' ', h('b', t('dept_hand_auto_on'))), h('small.muted', t('dept_hand_auto_help')));
  }

  function hrLiveBox() {
    const on = h('input#set-hr-live', { type: 'checkbox', checked: (Data.settings || {}).hr_live === '1' });
    on.addEventListener('change', async () => {
      try { await call('settings.hrLive', { on: on.checked }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { on.checked = !on.checked; toast(errText(e), 'err'); }
    });
    return h('details.kiosk-box', h('summary', h('b', t('hr_live_title'))), h('label.check', on, ' ', h('b', t('hr_live_on'))), h('small.muted', t('hr_live_help')));
  }

  // «Issue goods»: to whom the storekeeper issues directly; the others ask through their requests
  function issueDirectBox() {
    const s = Data.settings || {};
    let mode = s.issue_direct || 'all';
    const chosen = new Set(String(s.issue_direct_list || '').split(',').filter(String));
    const parties = [...Data.parties.values()].filter((p) => (p.kind === 'section' || p.kind === 'shop') && p.active === true)
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'section' ? -1 : 1));
    const boxes = parties.map((p) => { const cb = h('input', { type: 'checkbox', checked: chosen.has(p.party_id) }); cb.addEventListener('change', () => { cb.checked ? chosen.add(p.party_id) : chosen.delete(p.party_id); }); return { p, cb }; });
    const listBox = h('div', { hidden: mode !== 'chosen' },
      h('b', t('idir_sections')), h('div.check-grid', boxes.filter((x) => x.p.kind === 'section').map((x) => h('label.check', x.cb, ' ', h('bdi', x.p.name)))),
      h('b', t('idir_shops')), h('div.check-grid', boxes.filter((x) => x.p.kind === 'shop').map((x) => h('label.check', x.cb, ' ', h('bdi', x.p.name)))));
    const radios = ['none', 'chosen', 'all'].map((m) => {
      const r = h('input', { type: 'radio', name: 'idir', value: m, checked: mode === m });
      r.addEventListener('change', () => { mode = m; listBox.hidden = m !== 'chosen'; });
      return h('label.check', r, ' ', h('b', t('idir_' + m)));
    });
    const save = async () => {
      if (mode === 'chosen' && !chosen.size) { toast(t('err.issue_direct_none_chosen'), 'err'); return; }
      try { await call('settings.issueDirect', { mode, parties: [...chosen] }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.kiosk-box', h('summary', h('b', t('idir_title'))), h('small.muted', t('idir_help')),
      h('div.idir-modes', radios), listBox, h('div.form-actions', h('button.btn', { type: 'button', onclick: save }, t('save'))));
  }

  // producing takes the recipes' ingredients from the stores, or not (off until the recipes are complete)
  function recipeStockBox() {
    const on = h('input#set-recipe-stock', { type: 'checkbox', checked: (Data.settings || {}).recipes_take_stock === '1' });
    on.addEventListener('change', async () => {
      try { await call('settings.recipeStock', { on: on.checked }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); }
      catch (e) { on.checked = !on.checked; toast(errText(e), 'err'); }
    });
    return h('details.kiosk-box', h('summary', h('b', t('recipe_stock_title'))), h('label.check', on, ' ', h('b', t('recipe_stock_on'))), h('small.muted', t('recipe_stock_help')));
  }

  // the sales channels of the daily sales sheet: names, the shops of each (none = all), stopped or not
  function channelsBox() {
    const list = ((Data.boot || {}).sales_channels || []).map((c) => Object.assign({}, c, { shops: [...(c.shops || [])] }));
    const shops = [...Data.parties.values()].filter((p) => p.kind === 'shop' && p.active === true).sort((a, b) => a.name.localeCompare(b.name));
    const box = h('div');
    const draw = () => box.replaceChildren(...list.map((c) => {
      const ar = trackFilled(h('input.input.small', { value: c.name_ar, placeholder: 'عربي' }));
      const en = trackFilled(h('input.input.small', { value: c.name_en, placeholder: 'English' }));
      const on = h('input', { type: 'checkbox', checked: c.active !== false });
      ar.addEventListener('input', () => { c.name_ar = ar.value; }); en.addEventListener('input', () => { c.name_en = en.value; });
      on.addEventListener('change', () => { c.active = on.checked; });
      const sh = h('div.months', shops.map((s) => {
        const cb = h('input', { type: 'checkbox', checked: c.shops.includes(s.party_id) });
        cb.addEventListener('change', () => { c.shops = cb.checked ? c.shops.concat([s.party_id]) : c.shops.filter((x) => x !== s.party_id); });
        return h('label.check', cb, ' ', h('bdi', s.name));
      }));
      return h('div.req-card', h('div.form-grid', ar, en, h('label.check', on, ' ', t('active'))), h('small.muted', t('sl_ch_shops')), sh);
    }));
    draw();
    const add = () => { list.push({ id: 'ch' + Date.now().toString(36).slice(-6), name_ar: '', name_en: '', shops: [], active: true }); draw(); };
    const save = async () => {
      try { await call('sales.setChannels', { channels: list }); toast(t('saved'), 'ok'); Data.refresh().catch(() => {}); } catch (e) { toast(errText(e), 'err'); }
    };
    return h('details.fold.kiosk-box', h('summary', h('b', t('sl_channels')), ' ', h('small.muted', String(list.filter((c) => c.active !== false).length))),
      h('small.muted', t('sl_channels_help')), box,
      h('div.form-actions', h('button.btn.secondary', { type: 'button', onclick: add }, '+ ' + t('sl_ch_add')), h('button.btn', { type: 'button', onclick: save }, t('save'))));
  }

  function confirmClose(d) {
    return dialog((close) => [h('p', d ? t('close_confirm', { d }) : t('open_confirm')),
      h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close(false) }, t('cancel')), h('button.btn', { type: 'button', onclick: () => close(true) }, t('ok')))]);
  }

  async function load() {
    try {
      all = await call('users.list');
      const keep = roleSel.value;
      // the workers' jobs (chef, assistant) are listed like roles
      const keys = ROLES.flatMap((r) => (r === 'section_head' ? [r, 'job:chef'] : [r]));
      roleSel.replaceChildren(h('option', { value: '' }, t('all_roles') + ' (' + all.length + ')'),
        ...keys.filter((r) => all.some((u) => roleKey(u) === r)).map((r) => h('option', { value: r }, roleName(r) + ' (' + all.filter((u) => roleKey(u) === r).length + ')')));
      roleSel.value = keep;
      draw();
    } catch (e) { tb.replaceChildren(h('tr', h('td.empty', { colspan: 6 }, errText(e)))); }
  }
  // a worker's account (made from the workers list) shows their job, not the role it is made with
  const roleKey = (u) => (u.job && u.role === 'section_head' ? 'job:' + u.job : u.role);
  const roleName = (k) => (k === 'job:chef' ? t('wk_chef') : k === 'job:assistant' ? t('wk_helper') : t('role_' + k));
  roleSel.addEventListener('change', () => draw());
  search.addEventListener('input', () => draw());
  function draw() {
    const q = search.value.trim().toLowerCase();
    const users = all.filter((u) => (!roleSel.value || roleKey(u) === roleSel.value) && (!q || (u.display_name + ' ' + u.username).toLowerCase().includes(q)));
    if (!users.length) { tb.replaceChildren(h('tr', h('td.empty', { colspan: 6 }, t('no_rows')))); return; }
    tb.replaceChildren(...users.map((u) => h('tr.click', { onclick: () => edit(u) }, h('td', u.display_name), h('td.num', u.username),
      h('td', roleName(roleKey(u))), h('td', u.custom_caps ? h('span.pill.soon', t('custom_caps', { n: u.caps.length })) : h('span.muted', t('role_defaults')),
        ' ', ...(u.stores || []).map((s) => storePill(s))),
      h('td.num', u.last_login ? fmtDate(u.last_login.slice(0, 10)) : ''), h('td', u.active ? '' : h('span.pill.out', t('inactive'))))));
  }

  async function edit(u) {
    const done = await dialog((close) => {
      const name = trackFilled(h('input.input#u-name', { value: u ? u.display_name : '' }));
      const user = trackFilled(h('input.input#u-user', { value: u ? u.username : '', disabled: !!u, autocapitalize: 'none' }));
      const role = h('select.input#u-role', ROLES.map((r) => h('option', { value: r }, t('role_' + r))));
      role.value = u ? u.role : 'storekeeper';
      const pin = trackFilled(h('input.input.pin#u-pin', { type: 'password', inputmode: 'numeric', maxlength: 8, autocomplete: 'new-password',
        placeholder: u ? t('pin_keep') : '' }));
      const active = h('input#u-active', { type: 'checkbox', checked: !u || u.active });
      const err = h('p.err-text', '');
      // a cashier works for one shop; a department head prepares the shop orders of their departments
      const shops = [...Data.parties.values()].filter((p) => p.kind === 'shop' && p.active === true).sort((a, b) => a.name.localeCompare(b.name));
      // optional: a cashier chooses the shop when opening the shift
      const shopSel = h('select.input#u-shop', h('option', { value: '' }, t('shop_at_shift')), shops.map((p) => h('option', { value: p.party_id }, p.name)));
      shopSel.value = u ? u.shop || '' : '';
      const shopField = field(t('cashier_shop'), shopSel);
      const depts = new Set(u ? u.depts || [] : []);
      const deptBox = h('div.caps', Data.producingDepts().map((p) => {
          const cb = h('input', { type: 'checkbox', checked: depts.has(p.party_id) });
          cb.addEventListener('change', () => {
            cb.checked ? depts.add(p.party_id) : depts.delete(p.party_id);
            // a branch manager who heads a department in their branch: the department head's screens are ticked with it
            if (cb.checked && role.value === 'branch_manager') { ['shop.view', 'shop.hand', 'shop.unavailable', 'production.view', 'production.post'].forEach((c) => chosen.add(c)); drawCaps(); }
          });
          return h('label.check.cap', cb, h('span', h('bdi', p.name)));
        }));
      const deptField = h('div', h('div.card-head', h('b', t('head_of_depts'))), h('small.muted', t('head_of_depts_help')), deptBox);
      const branches = new Set(u ? u.branches || [] : []);
      const branchBox = h('div.caps', [...Data.parties.values()].filter((p) => p.kind === 'shop' && p.active === true).sort((a, b) => a.name.localeCompare(b.name)).map((p) => {
          const cb = h('input', { type: 'checkbox', checked: branches.has(p.party_id) });
          cb.addEventListener('change', () => { cb.checked ? branches.add(p.party_id) : branches.delete(p.party_id); });
          return h('label.check.cap', cb, h('span', h('bdi', p.name)));
        }));
      const branchField = h('div', h('div.card-head', h('b', t('manager_of_branches'))), h('small.muted', t('manager_of_branches_help')), branchBox);
      // a driver's vehicle: offered when they leave on a trip (they can change it there)
      const vehicle = trackFilled(h('input.input#u-vehicle', { type: 'text', maxlength: 30, value: u ? u.vehicle || '' : '' }));
      const vehicleField = field(t('vehicle_no'), vehicle);
      // the user's MyFiles account: MORO opens from MyFiles straight into this account
      const mfMail = trackFilled(h('input.input#u-myfiles', { type: 'email', dir: 'ltr', maxlength: 120, placeholder: 'name@example.com', value: u ? u.myfiles_email || '' : '' }));
      const mfField = h('div', field(t('myfiles_email'), mfMail), h('small.muted', t('myfiles_email_help')));
      const dev = h('input', { type: 'checkbox', checked: !!(u && u.developer) });
      const devField = h('div', h('label.check', dev, ' ', t('developer_account')), h('small.muted', t('developer_help')));
      const showRoleFields = () => { shopField.hidden = !['cashier', 'shop_assistant'].includes(role.value); deptField.hidden = !['section_head', 'section_assistant', 'branch_manager'].includes(role.value); branchField.hidden = role.value !== 'branch_manager'; devField.hidden = role.value !== 'admin'; vehicleField.hidden = role.value !== 'driver'; };
      role.addEventListener('change', showRoleFields);
      showRoleFields();

      // capabilities: ticked = allowed. Changing the role resets the ticks to that role's defaults.
      let chosen = new Set(u ? u.caps : Data.roleCaps[role.value] || []);
      const capBox = h('div.perm-tree');
      const open = new Set();
      const leavesOf = (n) => (n.leaf ? [n.leaf] : n.children.flatMap(leavesOf));
      // a screen's (or tab's) buttons need its "access" leaf: ticking a button ticks access, removing access removes its buttons
      const viewOf = (n) => (n.children || []).map((c) => c.leaf).find((l) => l && /\.view$/.test(l));
      const drawCaps = () => {
        const node = (n, parent, depth) => {
          if (n.leaf) {
            const cb = h('input', { type: 'checkbox', checked: chosen.has(n.leaf) });
            cb.addEventListener('change', () => {
              const view = viewOf(parent);
              if (cb.checked) { chosen.add(n.leaf); if (view) chosen.add(view); }
              else { chosen.delete(n.leaf); if (n.leaf === view) leavesOf(parent).forEach((l) => chosen.delete(l)); }
              drawCaps();
            });
            return h('label.pt-leaf', { style: 'padding-inline-start:' + (depth * 18 + 26) + 'px' }, cb, ' ',
              h('span', { class: /\.view$/.test(n.leaf) ? 'pt-view' : '' }, t('pt_' + n.leaf)));
          }
          const all = leavesOf(n), on = all.filter((l) => chosen.has(l)).length;
          const cb = h('input', { type: 'checkbox', checked: on === all.length && on > 0 });
          cb.indeterminate = on > 0 && on < all.length;
          cb.addEventListener('change', () => { all.forEach((l) => (cb.checked ? chosen.add(l) : chosen.delete(l))); drawCaps(); });
          const isOpen = open.has(n.key);
          const toggle = h('button.pt-toggle', { type: 'button', 'aria-expanded': String(isOpen),
            onclick: () => { isOpen ? open.delete(n.key) : open.add(n.key); drawCaps(); } }, isOpen ? '▾' : (document.dir === 'rtl' ? '◂' : '▸'));
          const head = h('div.pt-head', { style: 'padding-inline-start:' + depth * 18 + 'px' }, toggle,
            h('label.pt-group', cb, ' ', h('b', t('pt_' + n.key)), h('small.muted', ' ', h('bdi', { dir: 'ltr' }, on + ' / ' + all.length))));
          return h('div.pt-node', head, isOpen ? h('div', ...n.children.map((c) => node(c, n, depth + 1))) : null);
        };
        capBox.replaceChildren(...Data.permTree.map((n) => node(n, null, 0)));
      };
      role.addEventListener('change', () => { chosen = new Set(Data.roleCaps[role.value] || []); drawCaps(); });
      drawCaps();
      const reset = h('button.link', { type: 'button', onclick: () => { chosen = new Set(Data.roleCaps[role.value] || []); drawCaps(); } }, t('reset_to_role'));

      // stores: the admin role always has all of them
      const stores = new Set(u ? u.stores || [] : STORES);
      const storeBox = h('div.caps');
      // operations allowed in each of those stores (a store not limited: every operation)
      const given = (u && u.store_ops) || {};
      const ops = new Map(STORES.map((s) => [s, new Set(Array.isArray(given[s]) ? given[s] : STORE_OPS)]));
      const opsBox = h('div.table-wrap');
      const opsHead = h('div', h('div.card-head', h('b', t('store_ops'))), h('small.muted', t('store_ops_help')));
      const drawOps = () => {
        const admin = role.value === 'admin';
        opsHead.hidden = opsBox.hidden = admin;
        const mine = STORES.filter((s) => stores.has(s));
        opsBox.replaceChildren(admin || !mine.length ? '' : h('table.store-ops', h('thead', h('tr', h('th', t('store')),
          ...STORE_OPS.map((o) => h('th', t('op_' + o))))),
          h('tbody', ...mine.map((s) => h('tr', h('td', h('b', t('store_' + s))), ...STORE_OPS.map((o) => {
            const cb = h('input', { type: 'checkbox', checked: ops.get(s).has(o), 'aria-label': t('store_' + s) + ' · ' + t('op_' + o) });
            cb.addEventListener('change', () => { cb.checked ? ops.get(s).add(o) : ops.get(s).delete(o); });
            return h('td.c', cb);
          }))))));
      };
      const drawStores = () => storeBox.replaceChildren(...STORES.map((s) => {
        const cb = h('input', { type: 'checkbox', checked: role.value === 'admin' || stores.has(s), disabled: role.value === 'admin' });
        cb.addEventListener('change', () => { cb.checked ? stores.add(s) : stores.delete(s); drawOps(); });
        return h('label.check.cap', cb, h('span', h('b', t('store_' + s))));
      }));
      role.addEventListener('change', () => { drawStores(); drawOps(); });
      drawStores();
      drawOps();
      // null when every ticked store allows every operation (not limited)
      const storeOps = () => {
        const mine = STORES.filter((s) => stores.has(s));
        if (mine.every((s) => STORE_OPS.every((o) => ops.get(s).has(o)))) return null;
        return Object.fromEntries(mine.map((s) => [s, STORE_OPS.filter((o) => ops.get(s).has(o))]));
      };

      const ok = async () => {
        if (!name.value.trim()) return flash(name);
        if (!u && !user.value.trim()) return flash(user);
        if (!u && !pin.value) return flash(pin);
        const p = { display_name: name.value, role: role.value, caps: [...chosen], stores: STORES.filter((s) => stores.has(s)), store_ops: storeOps(),
          shop: ['cashier', 'shop_assistant'].includes(role.value) ? shopSel.value : '', depts: ['section_head', 'section_assistant', 'branch_manager'].includes(role.value) ? [...depts] : [], branches: role.value === 'branch_manager' ? [...branches] : [], developer: dev.checked, vehicle: role.value === 'driver' ? vehicle.value.trim() : '', myfiles_email: mfMail.value.trim() };
        if (u) { p.user_id = u.user_id; p.active = active.checked; } else p.username = user.value;
        if (pin.value) p.pin = pin.value;
        try {
          const saved = await call('users.save', p);
          // a new user is created with the role defaults: apply a different set right after
          if (!u && saved.user_id) await call('users.save', { user_id: saved.user_id, caps: [...chosen], stores: p.stores, store_ops: p.store_ops, shop: p.shop, depts: p.depts, branches: p.branches, vehicle: p.vehicle });
          close(true);
        } catch (e) { err.textContent = errText(e); }
      };
      return [h('h3', u ? t('edit_user') : t('new_user')), field(t('display_name'), name), field(t('username'), user), field(t('role'), role),
        field(u ? t('reset_pin') : t('pin'), showable(pin)), u ? h('label.check', active, ' ', t('active')) : null, shopField, vehicleField, deptField, branchField, devField, mfField,
        h('div.card-head', h('b', t('permissions')), reset), capBox,
        h('div.card-head', h('b', t('stores'))), h('small.muted', t('stores_help')), storeBox, opsHead, opsBox, err,
        h('div.actions', h('button.btn.secondary', { type: 'button', onclick: () => close() }, t('cancel')), h('button.btn', { type: 'button', onclick: ok }, t('save')))];
    });
    if (done) { toast(t('saved'), 'ok'); load(); }
  }

  load();
}
