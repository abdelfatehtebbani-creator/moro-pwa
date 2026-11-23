/**
 * Maint.gs – maintenance: a fault in a shop, a department or a store, reported with a photo and fixed by
 * the maintenance team (one shared account to begin with).
 *
 *   The reporter (cashier, shop or production manager, department head, storekeeper) reports: place, equipment
 *   (the place's list, kept by maintenance), kind of fault, description, photos, "does it stop the work".
 *   Maintenance receives it with its urgency, answers with a fix to try or a visit date, and records the result
 *   (fixed / partly / not fixed: only "fixed" waits for the reporter, who confirms it or says it is still broken).
 *   Money: maintenance asks the accountant for an amount (approved, paid or refused) and records every expense
 *   with its invoice photo – maintenance's own record, reviewed by the accountant. Nothing is deleted.
 *
 *   A place is a party id (a shop or a department, P…) or a store ("ST:DRY").
 */
var MAINT_URGENCY = ['urgent', 'important', 'normal'];
var MAINT_FAULTS = ['كهرباء | Electricity', 'سباكة | Plumbing', 'تبريد وتكييف | Cooling and air conditioning', 'معدات الإنتاج | Production equipment',
                    'نجارة وأبواب | Carpentry and doors', 'أخرى | Other'];

var Maint = {
  faults: function () {
    try { var l = JSON.parse(Settings.get('maint_faults', '') || 'null'); if (l && l.length) return l; } catch (e) { /* the starting list */ }
    return MAINT_FAULTS.slice();
  },

  /** The places a user may report for (maintenance and the admin: all). */
  places: function (session) {
    var all = Perm.has(session, 'maint.manage') || Perm.has(session, 'maint.view');
    var u = Repo.find('Users', 'user_id', session.user_id) || {};
    var mine = {};
    if (u.shop) mine[u.shop] = true;
    Auth.deptsOf(u).forEach(function (d) { mine[d] = true; });
    (session.branches || []).forEach(function (b) { mine[b] = true; });
    var out = Repo.all('Parties').filter(function (p) { return p.active === true && (p.kind === 'shop' || p.kind === 'section') && (all || mine[p.party_id]); })
      .map(function (p) { return { id: p.party_id, name: p.name, kind: p.kind }; });
    // the stores: only for the storekeepers (other users carry every store by default)
    var stores = all ? STORES : (u.role === 'storekeeper' ? Stores.ofUser(u) : []);
    stores.forEach(function (s) { out.push({ id: 'ST:' + s, name: s, kind: 'store' }); });
    return out;
  },
  placeName: function (id) {
    if (String(id).indexOf('ST:') === 0) return String(id);
    var p = Repo.find('Parties', 'party_id', String(id));
    return p ? p.name : String(id);
  },

  view: function (t, names, extra) {
    var o = {};
    Object.keys(t).forEach(function (k) { o[k] = t[k]; });
    o.photos = String(t.photos || '').split(',').filter(String);
    o.stops_work = t.stops_work === true;
    o.place_name = Maint.placeName(t.place);
    var a = t.asset_id ? Repo.find('MaintAssets', 'asset_id', t.asset_id) : null;
    o.asset_name = a ? a.name : (t.asset_text || '');
    if (names) { o.reporter_name = names[t.reporter] || t.reporter; }
    if (extra) {
      o.money = Repo.all('MaintMoney').filter(function (m) { return m.ticket_id === t.ticket_id; }).map(function (m) { var x = {}; Object.keys(m).forEach(function (k) { x[k] = m[k]; }); x.amount = Number(m.amount) || 0; return x; });
      o.expenses = Repo.all('MaintExpenses').filter(function (e) { return e.ticket_id === t.ticket_id; }).map(function (e) {
        return { exp_id: e.exp_id, item: e.item, amount: Number(e.amount) || 0, supplier: e.supplier || '', photos: String(e.photos || '').split(',').filter(String), at: e.created_at, by: names ? names[e.created_by] || e.created_by : e.created_by };
      });
    }
    delete o.client_id;
    return o;
  },

  /** The reporter reports. p: {place, asset_id, asset_text, fault, description, stops_work, photos: [data URL], client_id} */
  create: function (session, p) {
    var place = String(p.place || '');
    Util.require(Maint.places(session).some(function (x) { return x.id === place; }), 'maint_place');
    var desc = Util.clean(p.description).slice(0, 800);
    Util.require(desc, 'maint_description');
    var fault = Util.clean(p.fault);
    Util.require(Maint.faults().indexOf(fault) >= 0, 'maint_fault');
    var asset = Util.clean(p.asset_id);
    if (asset) { var a = Repo.find('MaintAssets', 'asset_id', asset); Util.require(a && a.place === place, 'maint_asset'); }
    return withLock(function () {
      var cid = Util.clean(p.client_id);
      if (cid) { var dup = Repo.find('MaintTickets', 'client_id', cid); if (dup) return { ticket: Maint.view(dup), duplicate: true }; }
      var id = 'MT' + Util.pad(Settings.next('seq_maint', 0), 5);
      var photos = (p.photos || []).slice(0, 2);
      var row = { ticket_id: id, place: place, asset_id: asset, asset_text: asset ? '' : Util.clean(p.asset_text).slice(0, 120), fault: fault, description: desc,
        photos: photos.length ? Photos.add(session, id, photos).join(',') : '', stops_work: p.stops_work === true, status: 'new', urgency: '',
        reply_kind: '', reply_text: '', visit_date: '', result: '', result_note: '', reporter: session.user_id, created_at: Util.nowIso(),
        received_at: '', replied_at: '', done_at: '', confirmed: '', confirmed_at: '', confirm_note: '', closed_at: '', closed_reason: '',
        reopened: 0, updated_at: Util.nowIso(), client_id: cid };
      Repo.append('MaintTickets', [row]);
      Audit.log(session.user_id, 'maint_report', 'MaintTickets', id, null, { place: place, fault: fault });
      var who = (Repo.find('Users', 'user_id', session.user_id) || {}).display_name || '';
      var to = Push.usersWith('maint.manage').filter(function (u) { return u !== session.user_id; });
      var title = (row.stops_work ? '🚨 ' : '🛠 ') + 'بلاغ صيانة: ' + Maint.placeName(place);
      if (to.length) Push.toUsers(to, { ar: { title: title, body: who + ' – ' + desc.slice(0, 80) }, en: { title: (row.stops_work ? '🚨 ' : '🛠 ') + 'Maintenance: ' + Maint.placeName(place), body: who + ' – ' + desc.slice(0, 80) }, page: 'maint', badge: 1 });
      return { ticket: Maint.view(row), version: Version.bump() };
    });
  },

  /** The reporter's own reports; maintenance, the accountant and the admin: all (with money and expenses). */
  list: function (session, p) {
    p = p || {};
    var names = Hr.names();
    var all = Perm.has(session, 'maint.manage') || Perm.has(session, 'maint.view') || Perm.has(session, 'maint.money');
    return Repo.all('MaintTickets').filter(function (t) { return p.mine ? t.reporter === session.user_id : (all || t.reporter === session.user_id); })
      .slice(-500).reverse().map(function (t) { return Maint.view(t, names, true); });
  },

  tell: function (t, ar, en) {
    if (t.reporter) Push.toUsers([t.reporter], { ar: { title: ar, body: t.ticket_id + ' – ' + Maint.placeName(t.place) }, en: { title: en, body: t.ticket_id + ' – ' + Maint.placeName(t.place) }, page: 'maint', badge: 1 });
  },

  /**
   * Maintenance acts on a report. p: {ticket_id, act, …}
   *   receive {urgency} · reply {kind: fix|visit, text, visit_date} · done {result: full|partial|none, note} · close {reason}
   */
  act: function (session, p) {
    return withLock(function () {
      var t = Repo.find('MaintTickets', 'ticket_id', String(p.ticket_id || ''));
      Util.require(t, 'not_found');
      Util.require(['new', 'open'].indexOf(t.status) >= 0, 'maint_state');
      var now = Util.nowIso(), ch = { updated_at: now };
      var act = String(p.act || '');
      if (act === 'receive') {
        Util.require(MAINT_URGENCY.indexOf(p.urgency) >= 0, 'maint_urgency');
        ch.urgency = p.urgency; ch.status = 'open'; if (!t.received_at) ch.received_at = now;
      } else if (act === 'reply') {
        Util.require(t.status === 'open', 'maint_state');
        Util.require(p.kind === 'fix' || p.kind === 'visit', 'maint_state');
        ch.reply_kind = p.kind; ch.reply_text = Util.clean(p.text).slice(0, 500); ch.replied_at = now;
        if (p.kind === 'visit') { Util.require(Util.isDate(p.visit_date || ''), 'date_invalid'); ch.visit_date = p.visit_date; }
        else Util.require(ch.reply_text, 'maint_text');
      } else if (act === 'done') {
        Util.require(t.status === 'open', 'maint_state');
        Util.require(['full', 'partial', 'none'].indexOf(p.result) >= 0, 'maint_result');
        ch.result = p.result; ch.result_note = Util.clean(p.note).slice(0, 500); ch.done_at = now;
        // only a full fix waits for the reporter; partly or not fixed stays open for another visit
        if (p.result === 'full') ch.status = 'done';
        else Util.require(ch.result_note, 'maint_text');
      } else if (act === 'close') {
        ch.closed_reason = Util.clean(p.reason).slice(0, 500);
        Util.require(ch.closed_reason, 'maint_text');
        ch.status = 'closed'; ch.closed_at = now;
      } else throw new AppError('maint_state');
      Repo.update('MaintTickets', 'ticket_id', t.ticket_id, ch);
      Audit.log(session.user_id, 'maint_' + act, 'MaintTickets', t.ticket_id, { status: t.status }, ch);
      var msg = { receive: ['استُلم بلاغك', 'Your report was received'], reply: [p.kind === 'visit' ? 'موعد تدخل الصيانة: ' + p.visit_date : 'الصيانة اقترحت حلًا', p.kind === 'visit' ? 'Maintenance visit: ' + p.visit_date : 'Maintenance suggested a fix'],
        done: [p.result === 'full' ? 'تم الإصلاح: أكّد من فضلك' : 'تدخل الصيانة: لم يكتمل الإصلاح', p.result === 'full' ? 'Fixed: please confirm' : 'Maintenance visit: not fully fixed'],
        close: ['أُغلق بلاغك', 'Your report was closed'] }[act];
      Maint.tell(Repo.find('MaintTickets', 'ticket_id', t.ticket_id), msg[0], msg[1]);
      return { ticket: Maint.view(Repo.find('MaintTickets', 'ticket_id', t.ticket_id), Hr.names(), true), version: Version.bump() };
    });
  },

  /** The reporter: confirms the fix, says it is still broken (open again), or cancels a report not received yet. p: {ticket_id, ok, note, cancel} */
  confirm: function (session, p) {
    return withLock(function () {
      var t = Repo.find('MaintTickets', 'ticket_id', String(p.ticket_id || ''));
      Util.require(t && t.reporter === session.user_id, 'not_found');
      var now = Util.nowIso(), ch = { updated_at: now };
      if (p.cancel === true) { Util.require(t.status === 'new', 'maint_state'); ch.status = 'closed'; ch.closed_at = now; ch.closed_reason = 'cancelled by the reporter'; }
      else {
        Util.require(t.status === 'done', 'maint_state');
        ch.confirm_note = Util.clean(p.note).slice(0, 500); ch.confirmed_at = now;
        if (p.ok === true) { ch.confirmed = 'yes'; ch.status = 'closed'; ch.closed_at = now; }
        else { Util.require(ch.confirm_note, 'maint_text'); ch.confirmed = 'no'; ch.status = 'open'; ch.result = ''; ch.reopened = (Number(t.reopened) || 0) + 1; }
      }
      Repo.update('MaintTickets', 'ticket_id', t.ticket_id, ch);
      Audit.log(session.user_id, 'maint_confirm', 'MaintTickets', t.ticket_id, { status: t.status }, ch);
      if (ch.confirmed === 'no') {
        var to = Push.usersWith('maint.manage');
        if (to.length) Push.toUsers(to, { ar: { title: 'ما زال العطل: ' + t.ticket_id, body: ch.confirm_note }, en: { title: 'Still broken: ' + t.ticket_id, body: ch.confirm_note }, page: 'maint', badge: 1 });
      }
      return { ticket: Maint.view(Repo.find('MaintTickets', 'ticket_id', t.ticket_id), Hr.names(), true), version: Version.bump() };
    });
  },

  /** Maintenance asks the accountant for money for a report. p: {ticket_id, amount, reason} */
  askMoney: function (session, p) {
    var t = Repo.find('MaintTickets', 'ticket_id', String(p.ticket_id || ''));
    Util.require(t, 'not_found');
    var amount = Util.num(p.amount);
    Util.require(amount !== null && amount > 0 && amount <= 1e6, 'amount_invalid');
    var reason = Util.clean(p.reason).slice(0, 300);
    Util.require(reason, 'maint_text');
    return withLock(function () {
      var id = 'MM' + Util.pad(Settings.next('seq_maint_money', 0), 5);
      Repo.append('MaintMoney', [{ req_id: id, ticket_id: t.ticket_id, amount: Util.round(amount), reason: reason, status: 'pending', created_by: session.user_id, created_at: Util.nowIso(),
        decided_by: '', decided_at: '', paid_at: '', note: '' }]);
      Audit.log(session.user_id, 'maint_money_ask', 'MaintMoney', id, null, { ticket: t.ticket_id, amount: amount });
      var to = Push.usersWith('maint.money');
      if (to.length) Push.toUsers(to, { ar: { title: 'طلب مال للصيانة: ' + Util.round(amount) + ' ر.ق', body: reason }, en: { title: 'Maintenance money: QR ' + Util.round(amount), body: reason }, page: 'maint', badge: 1 });
      return { ok: true, version: Version.bump() };
    });
  },

  /** The accountant: approve, refuse (with a note) or mark paid. p: {req_id, act: approve|reject|paid, note} */
  money: function (session, p) {
    return withLock(function () {
      var m = Repo.find('MaintMoney', 'req_id', String(p.req_id || ''));
      Util.require(m, 'not_found');
      var now = Util.nowIso(), ch = {};
      if (p.act === 'approve') { Util.require(m.status === 'pending', 'maint_state'); ch = { status: 'approved', decided_by: session.user_id, decided_at: now }; }
      else if (p.act === 'reject') { Util.require(m.status === 'pending', 'maint_state'); ch = { status: 'rejected', decided_by: session.user_id, decided_at: now, note: Util.clean(p.note).slice(0, 300) }; Util.require(ch.note, 'hr_note_required'); }
      else if (p.act === 'paid') { Util.require(m.status === 'approved' || m.status === 'pending', 'maint_state'); ch = { status: 'paid', paid_at: now, decided_by: m.decided_by || session.user_id, decided_at: m.decided_at || now }; }
      else throw new AppError('maint_state');
      Repo.update('MaintMoney', 'req_id', m.req_id, ch);
      Audit.log(session.user_id, 'maint_money_' + p.act, 'MaintMoney', m.req_id, { status: m.status }, ch);
      var to = Push.usersWith('maint.manage');
      var w = { approve: ['وافق المحاسب على المبلغ', 'The accountant approved the amount'], reject: ['رفض المحاسب المبلغ', 'The accountant refused the amount'], paid: ['صُرف المبلغ', 'The amount was paid'] }[p.act];
      if (to.length) Push.toUsers(to, { ar: { title: w[0] + ' (' + m.amount + ' ر.ق)', body: m.ticket_id }, en: { title: w[1] + ' (QR ' + m.amount + ')', body: m.ticket_id }, page: 'maint' });
      return { ok: true, version: Version.bump() };
    });
  },

  /** Maintenance records an expense with its invoice photo. p: {ticket_id, item, amount, supplier, photo, client_id} */
  expense: function (session, p) {
    var t = Repo.find('MaintTickets', 'ticket_id', String(p.ticket_id || ''));
    Util.require(t, 'not_found');
    var item = Util.clean(p.item).slice(0, 200);
    Util.require(item, 'maint_text');
    var amount = Util.num(p.amount);
    Util.require(amount !== null && amount > 0 && amount <= 1e6, 'amount_invalid');
    return withLock(function () {
      var cid = Util.clean(p.client_id);
      if (cid && Repo.find('MaintExpenses', 'client_id', cid)) return { ok: true, duplicate: true };
      var id = 'ME' + Util.pad(Settings.next('seq_maint_exp', 0), 5);
      var photos = p.photo ? Photos.add(session, id, [p.photo]).join(',') : '';
      Repo.append('MaintExpenses', [{ exp_id: id, ticket_id: t.ticket_id, item: item, amount: Util.round(amount), supplier: Util.clean(p.supplier).slice(0, 120), photos: photos,
        created_by: session.user_id, created_at: Util.nowIso(), client_id: cid }]);
      Audit.log(session.user_id, 'maint_expense', 'MaintExpenses', id, null, { ticket: t.ticket_id, amount: amount });
      return { ok: true, version: Version.bump() };
    });
  },

  /** The equipment of the places (kept by maintenance). */
  assets: function () {
    return Repo.all('MaintAssets').filter(function (a) { return a.active !== false; })
      .map(function (a) { return { asset_id: a.asset_id, place: a.place, place_name: Maint.placeName(a.place), name: a.name }; });
  },
  /** p: {asset_id?, place, name, active} – a new one, renamed, or put aside (not deleted). */
  saveAsset: function (session, p) {
    var name = Util.clean(p.name).slice(0, 120);
    return withLock(function () {
      if (p.asset_id) {
        var a = Repo.find('MaintAssets', 'asset_id', String(p.asset_id));
        Util.require(a, 'not_found');
        var ch = {};
        if (name) ch.name = name;
        if (p.active === false) ch.active = false;
        Repo.update('MaintAssets', 'asset_id', a.asset_id, ch);
        Audit.log(session.user_id, 'maint_asset_save', 'MaintAssets', a.asset_id, { name: a.name }, ch);
        return { ok: true, version: Version.bump() };
      }
      Util.require(name, 'name_required');
      Util.require(String(p.place || '').indexOf('ST:') === 0 ? STORES.indexOf(String(p.place).slice(3)) >= 0 : Repo.find('Parties', 'party_id', String(p.place || '')), 'maint_place');
      var id = 'MA' + Util.pad(Settings.next('seq_maint_asset', 0), 4);
      Repo.append('MaintAssets', [{ asset_id: id, place: String(p.place), name: name, active: true, created_by: session.user_id, created_at: Util.nowIso() }]);
      Audit.log(session.user_id, 'maint_asset_add', 'MaintAssets', id, null, { place: p.place, name: name });
      return { asset_id: id, version: Version.bump() };
    });
  },

  /** Maintenance: the kinds of fault ("Arabic | English", one per line). */
  setFaults: function (session, p) {
    var list = (p.list || []).map(function (x) { return Util.clean(x).split('|').map(function (y) { return Util.clean(y); }).filter(String).slice(0, 2).join(' | ').slice(0, 160); })
      .filter(String).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 40);
    Util.require(list.length, 'pen_categories_empty');
    return withLock(function () {
      Settings.set('maint_faults', JSON.stringify(list));
      Audit.log(session.user_id, 'maint_faults', 'Settings', 'maint_faults', null, list.join(' | '));
      return { list: list, version: Version.bump() };
    });
  },

  /** The menu number: maintenance – new or open reports; the accountant – money to answer; the reporter – fixes to confirm. */
  todo: function (session) {
    var n = 0;
    var tickets = Repo.all('MaintTickets');
    if (Perm.has(session, 'maint.manage')) n += tickets.filter(function (t) { return t.status === 'new'; }).length;
    if (Perm.has(session, 'maint.money')) n += Repo.all('MaintMoney').filter(function (m) { return m.status === 'pending' || m.status === 'approved'; }).length;
    n += tickets.filter(function (t) { return t.reporter === session.user_id && t.status === 'done'; }).length;
    return n;
  },

  /** Schema 76: whoever reports a fault (shops, production, departments, stores) gets the tick; the accountant answers the money. */
  addLeaves: function () {
    var workers = {};
    Repo.all('Workers').forEach(function (w) { if (w.user_id) workers[w.user_id] = true; });
    var roles = { cashier: 1, branch_manager: 1, production: 1, section_head: 1, storekeeper: 1 };
    Repo.setColumn('Users', 'caps', function (u) {
      var own = String(u.caps || '').trim();
      if (!own) return own;
      var caps = Perm.capsOf(u);
      if (roles[u.role] && !workers[u.user_id] && caps.indexOf('maint.report') < 0) caps.push('maint.report');
      if (u.role === 'accountant' && caps.indexOf('maint.money') < 0) caps.push('maint.money');
      if (u.role === 'pdg' && caps.indexOf('maint.view') < 0) caps.push('maint.view');
      return caps.join(',');
    });
  }
};
