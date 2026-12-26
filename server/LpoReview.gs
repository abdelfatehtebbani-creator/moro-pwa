/**
 * LpoReview.gs – what a manager needs to decide on the purchase orders waiting for approval, all on one screen:
 * each line's price against the last price paid and the other suppliers, how long the stock lasts before and after,
 * the same item on another order; each supplier's account. Orders with nothing to notice can be approved together.
 * The manager and the writer talk under an order while it waits (LpoNotes): the order stays submitted.
 *
 * Limits (Settings, changed in «LPO settings»): a price rise over `price` %, other suppliers' prices of the last `days` days,
 * a stock that lasts over `cover` days.
 */
var LPO_LIMITS = { price: [5, 0, 1000], days: [90, 1, 730], cover: [30, 1, 730] };   // [default, least, most]
var LPO_USE_DAYS = 30;      // the consumption is the average of these days
var LPO_URGENT_DAYS = 3;    // a stock that ends within these days is urgent

var LpoReview = {
  limits: function () {
    var out = {};
    Object.keys(LPO_LIMITS).forEach(function (k) {
      var v = Settings.get('lpo_rv_' + k, '');
      out[k] = v === '' || v === null || v === undefined || isNaN(Number(v)) ? LPO_LIMITS[k][0] : Number(v);
    });
    return out;
  },

  /** p: {price, days, cover} (those given). Called inside the lock of Lpo.settings. */
  saveLimits: function (p) {
    Object.keys(LPO_LIMITS).forEach(function (k) {
      if (p[k] === undefined) return;
      var v = Util.num(p[k]);
      Util.require(v !== null && v >= LPO_LIMITS[k][1] && v <= LPO_LIMITS[k][2], 'lpo_limit_invalid', LPO_LIMITS[k][1] + ' - ' + LPO_LIMITS[k][2]);
      Settings.set('lpo_rv_' + k, v);
    });
  },

  back: function (days) {
    var d = new Date(Util.today() + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - days);
    return d.toISOString().slice(0, 10);
  },

  /** Every submitted order with its lines compared, its flags and its notes; the orders needing attention first, oldest first. */
  review: function (session) {
    var lim = LpoReview.limits(), today = Util.today();
    var since = LpoReview.back(lim.days), useFrom = LpoReview.back(LPO_USE_DAYS), month = today.slice(0, 7);
    var before = new Date(month + '-01T00:00:00Z');
    before.setUTCDate(0);
    var lastMonth = before.toISOString().slice(0, 7), months = {};
    var linesOf = Repo.groupBy('LPOLines', 'lpo_id');
    var all = Repo.all('LPOs');
    var waiting = all.filter(function (l) { return l.status === 'submitted'; });
    var out = { limits: lim, use_days: LPO_USE_DAYS, urgent_days: LPO_URGENT_DAYS, accounts_start: Accounts.start(), orders: [], suppliers: {}, items: [], normal: 0, month: 0, last_month: 0 };
    if (!waiting.length) return out;

    var wanted = {}, sup = {};
    waiting.forEach(function (l) {
      sup[l.party_id] = { month: 0, open: 0, owed: 0 };
      (linesOf[l.lpo_id] || []).forEach(function (x) { if (x.item_id) wanted[x.item_id] = true; });
    });

    // one pass over the movements: the last price paid to each supplier per item (per stock unit, net of discounts),
    // what was used, what came in against each approved order, and each supplier's purchases of the month
    var paid = {}, used = {}, named = {}, loose = {};
    var pass = function (m) {
      if (m.status === 'deleted' || m.status === 'cancelled') return;
      var dt = String(m.date).slice(0, 10), q = Number(m.qty) || 0;
      if (m.kind === 'RECEIPT') {
        var money = Accounts.money(m);
        months[dt.slice(0, 7)] = (months[dt.slice(0, 7)] || 0) + money;
        if (sup[m.party_id] && dt.slice(0, 7) === month) sup[m.party_id].month += money;
        if (q <= 0) return;
        if (m.lpo_no) { var k = String(m.lpo_no) + '|' + m.item_id; named[k] = (named[k] || 0) + q; }
        else { var k2 = m.party_id + '|' + m.item_id; (loose[k2] = loose[k2] || []).push([dt, q]); }
        if (!wanted[m.item_id] || !(money > 0)) return;
        var by = paid[m.item_id] = paid[m.item_id] || {}, key = dt + '|' + String(m.movement_id);
        if (!by[m.party_id] || key > by[m.party_id].key) by[m.party_id] = { key: key, date: dt, price: money / q };
      } else if (m.kind === 'SUPPLIER_RETURN') {
        months[dt.slice(0, 7)] = (months[dt.slice(0, 7)] || 0) - Accounts.money(m);
        if (sup[m.party_id] && dt.slice(0, 7) === month) sup[m.party_id].month -= Accounts.money(m);
      } else if ((m.kind === 'ISSUE' || m.kind === 'PROD_CONSUME') && q < 0 && wanted[m.item_id] && dt > useFrom && dt <= today) {
        used[m.item_id] = (used[m.item_id] || 0) - q;
      }
    };
    Repo.all('Movements').forEach(pass);
    Repo.all('Archive').forEach(pass);

    // the approved orders of the period not received in full: {item_id: [[lpo_no, still to come (stock units)]]}
    var coming = {};
    all.forEach(function (l) {
      if (l.status !== 'approved' || l.closed_at || String(l.date) < since) return;
      var open = false;
      (linesOf[l.lpo_id] || []).forEach(function (x) {
        if (!x.item_id) return;
        var f = Packs.factor(Repo.find('Items', 'item_id', x.item_id), x.unit);
        if (!f) return;
        // a receipt that names no order counts too when it is the same supplier and item, from the order's date
        var got = named[String(l.lpo_no) + '|' + x.item_id] || 0;
        (loose[l.party_id + '|' + x.item_id] || []).forEach(function (r) { if (r[0] >= String(l.date)) got += r[1]; });
        var left = Util.round((Number(x.qty) || 0) * f - got);
        if (left <= 0) return;
        open = true;
        (coming[x.item_id] = coming[x.item_id] || []).push([String(l.lpo_no), left]);
      });
      if (open && sup[l.party_id]) sup[l.party_id].open++;
    });
    var asked = {};     // the items on the waiting orders themselves
    waiting.forEach(function (l) {
      (linesOf[l.lpo_id] || []).forEach(function (x) { if (x.item_id) (asked[x.item_id] = asked[x.item_id] || {})[String(l.lpo_no)] = true; });
    });

    Object.keys(sup).forEach(function (id) {
      var p = Repo.find('Parties', 'party_id', id), b = 0;
      if (p) Accounts.entries(p).forEach(function (e) { b += e.credit - e.debit; });
      out.suppliers[id] = { owed: Util.round(b), month: Util.round(sup[id].month), open: sup[id].open };
    });

    var reserved = Shop.reservedMap(), expired = Batches.expired(), notes = LpoReview.notesBy();
    out.orders = waiting.map(function (l) {
      var flags = {};
      var lines = (linesOf[l.lpo_id] || []).slice().sort(function (a, b) { return Number(a.line) - Number(b.line); }).map(function (x) {
        var r = LpoReview.line(l, x, { lim: lim, since: since, paid: paid, used: used, coming: coming, asked: asked, reserved: reserved, expired: expired });
        r.flags.forEach(function (k) { flags[k] = true; });
        return r;
      });
      var talk = notes[l.lpo_id] || [];
      var last = talk.length ? talk[talk.length - 1] : null;
      return { lpo: l, lines: lines, flags: Object.keys(flags), notes: talk,
        // a question not answered yet by the writer, or an answer to read
        talk: !last ? '' : last.user_id === l.created_by ? 'answered' : 'asked' };
    });
    // all the orders together: what came in from every supplier this month and the one before, the items, and what is normal
    out.month = Util.round(months[month] || 0);
    out.last_month = Util.round(months[lastMonth] || 0);
    out.items = LpoReview.items(out.orders);
    out.orders.forEach(function (o) {
      o.lines.forEach(function (x) { if (!x.flags.some(function (k) { return k !== 'urgent'; })) out.normal = Util.round(out.normal + x.total); });
    });
    var warn = function (o) { return o.talk || o.flags.some(function (k) { return k !== 'urgent'; }) ? 0 : 1; };
    out.orders.forEach(function (o) { o.attention = warn(o) === 0; });
    out.orders.sort(function (a, b) {
      return warn(a) - warn(b) || String(a.lpo.submitted_at).localeCompare(String(b.lpo.submitted_at)) || Number(a.lpo.lpo_no) - Number(b.lpo.lpo_no);
    });
    return out;
  },

  /**
   * The same item of several orders as one: [{item_id, description, qty, unit, total, cover, after, lpos}], the dearest first.
   * Asked in different units, the quantity is given in the stock unit; unknown ('') when a unit cannot be converted.
   */
  items: function (orders) {
    var by = {}, keys = [];
    orders.forEach(function (o) {
      o.lines.forEach(function (x) {
        var k = x.item_id || '=' + Util.key(x.description), g = by[k];
        if (!g) { g = by[k] = { item_id: x.item_id, description: x.description, total: 0, lines: [], lpos: [] }; keys.push(k); }
        g.total = Util.round(g.total + x.total);
        g.lines.push(x);
        if (g.lpos.indexOf(String(o.lpo.lpo_no)) < 0) g.lpos.push(String(o.lpo.lpo_no));
      });
    });
    var sum = function (ls, k) { return Util.round(ls.reduce(function (s, x) { return s + x[k]; }, 0)); };
    return keys.map(function (k) {
      var g = by[k], x = g.lines[0];
      var same = g.lines.every(function (y) { return y.unit === x.unit; }), known = g.lines.every(function (y) { return y.base !== undefined; });
      var r = { item_id: g.item_id, description: g.description, total: g.total, lpos: g.lpos,
        qty: same ? sum(g.lines, 'qty') : known ? sum(g.lines, 'base') : '', unit: same ? x.unit : known ? x.stock_unit : '' };
      if (x.cover !== undefined) {
        r.cover = x.cover;
        if (known) r.after = Math.floor((x.free + sum(g.lines, 'base')) / x.daily);
      }
      return r;
    }).sort(function (a, b) { return b.total - a.total; });
  },

  /**
   * One line compared; prices are given per the line's own unit. flags: price (dearer than the last), cheaper (another supplier),
   * stock (lasts long already), idle (in stock and not used), twice (on another order), unlinked / first / unit (nothing to
   * compare with), urgent (nearly finished).
   */
  line: function (l, x, d) {
    var r = { item_id: x.item_id || '', description: x.description, qty: Number(x.qty), unit: x.unit, price: Number(x.price), total: Number(x.total), flags: [] };
    var it = x.item_id ? Repo.find('Items', 'item_id', x.item_id) : null;
    if (!it) { r.flags.push('unlinked'); return r; }
    var others = (d.coming[it.item_id] || []).map(function (c) { return { lpo_no: c[0], approved: true }; })
      .concat(Object.keys(d.asked[it.item_id] || {}).filter(function (n) { return n !== String(l.lpo_no); }).map(function (n) { return { lpo_no: n, approved: false }; }));
    if (others.length) { r.others = others; r.flags.push('twice'); }

    var free = Math.max(0, Shop.available(it.item_id, d.reserved) - (d.expired[it.item_id] ? Number(d.expired[it.item_id].qty) || 0 : 0));
    var daily = (d.used[it.item_id] || 0) / LPO_USE_DAYS, f = Packs.factor(it, x.unit);
    r.free = Util.round(free); r.stock_unit = it.unit;
    r.daily = daily;
    if (f) r.base = Util.round(r.qty * f);
    if (daily > 0) {
      r.cover = Math.floor(free / daily);
      if (f) r.after = Math.floor((free + r.qty * f) / daily);
      if (free / daily > d.lim.cover) r.flags.push('stock');
      if (free / daily <= LPO_URGENT_DAYS) r.flags.push('urgent');
    } else if (free > 0) r.flags.push('idle');

    var by = d.paid[it.item_id];
    if (!by) { r.flags.push('first'); return r; }
    if (!f) { r.flags.push('unit'); return r; }
    var last = null, best = null;
    Object.keys(by).forEach(function (id) {
      var p = by[id];
      if (!last || p.key > last.key) last = { key: p.key, date: p.date, price: p.price, party_id: id };
      if (id !== l.party_id && p.date >= d.since && (!best || p.price < best.price)) best = { date: p.date, price: p.price, party_id: id };
    });
    var per = function (p) { return { party_id: p.party_id, date: p.date, price: Math.round(p.price * f * 100) / 100 }; };
    r.last = per(last);
    var was = last.price * f;
    r.pct = Math.round((r.price / was - 1) * 1000) / 10;
    r.extra = Math.round((r.price - was) * r.qty * 100) / 100;
    if ((r.price / was - 1) * 100 > d.lim.price + 1e-9) r.flags.push('price');
    if (best) {
      r.best = per(best);
      // a difference under half a percent is rounding, not a better price
      if (best.price * f < r.price * 0.995) r.flags.push('cheaper');
    }
    return r;
  },

  // ---------- the notes under an order
  /** {lpo_id: [notes, oldest first]} */
  notesBy: function () {
    var by = Repo.groupBy('LpoNotes', 'lpo_id'), out = {};
    Object.keys(by).forEach(function (id) {
      out[id] = by[id].slice().sort(function (a, b) { return String(a.note_id).localeCompare(String(b.note_id)); })
        .map(function (n) { return { note_id: n.note_id, user_id: n.user_id, note: n.note, created_at: n.created_at }; });
    });
    return out;
  },

  /** For the list: {lpo_id: [how many notes, who wrote the last]} of the orders given. */
  talkOf: function (lpos) {
    var notes = LpoReview.notesBy(), out = {};
    lpos.forEach(function (l) { var n = notes[l.lpo_id]; if (n) out[l.lpo_id] = [n.length, n[n.length - 1].user_id]; });
    return out;
  },

  /** The writer's own waiting orders with a question to answer. */
  askedOf: function (userId) {
    var mine = Repo.all('LPOs').filter(function (l) { return l.created_by === userId && l.status === 'submitted'; });
    if (!mine.length) return 0;
    var talk = LpoReview.talkOf(mine);
    return Object.keys(talk).filter(function (id) { return talk[id][1] !== userId; }).length;
  },

  /** A note on a waiting order, by whoever approves or its writer; the other side is told. p: {lpo_id, note, client_id} */
  comment: function (session, p) {
    var text = Util.clean(p.note).slice(0, 500), cid = Util.clean(p.client_id);
    Util.require(text, 'lpo_note_empty');
    Util.require(cid, 'client_id_required');
    var res = withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      Util.require(Perm.has(session, 'lpo.decide') || l.created_by === session.user_id, 'forbidden');
      var again = Repo.find('LpoNotes', 'client_id', cid);
      if (!again) {
        Util.require(l.status === 'submitted', 'lpo_not_submitted');
        var n = 0;
        Repo.column('LpoNotes', 'note_id').forEach(function (v) { n = Math.max(n, Number(String(v).slice(2)) || 0); });
        var row = { note_id: 'LN' + Util.pad(n + 1, 6), lpo_id: l.lpo_id, user_id: session.user_id, note: text, created_at: Util.nowIso(), client_id: cid };
        Repo.append('LpoNotes', [row]);
        Audit.log(session.user_id, 'lpo_note', 'LPOs', l.lpo_id, null, { lpo_no: l.lpo_no, note: text });
      }
      return { lpo: l, fresh: !again, version: again ? Version.get() : Version.bump() };
    });
    var notes = LpoReview.notesBy()[p.lpo_id] || [];
    if (res.fresh) LpoReview.tell(res.lpo, text, notes, session);
    return { notes: notes, version: res.version };
  },

  tell: function (l, text, notes, session) {
    var party = (Repo.find('Parties', 'party_id', l.party_id) || {}).name || '';
    var mine = l.created_by === session.user_id, to = [l.created_by];
    if (mine) {
      // the writer answers: those who asked, still allowed to approve (nobody asked: whoever approves)
      var can = Push.usersWith('lpo.decide');
      var who = can.filter(function (u) { return notes.some(function (n) { return n.user_id === u; }); });
      to = who.length && who.some(function (u) { return u !== session.user_id; }) ? who : can;
    }
    Push.toUsers(to.filter(function (u, i, a) { return u !== session.user_id && a.indexOf(u) === i; }), {
      ar: { title: (mine ? 'رد على LPO ' : 'تعليق على LPO ') + l.lpo_no, body: party + ' · ' + session.display_name + ': ' + text },
      en: { title: (mine ? 'Answer on LPO ' : 'Comment on LPO ') + l.lpo_no, body: party + ' · ' + session.display_name + ': ' + text },
      page: 'lpo', badge: 1 });
  },

  // ---------- several approved at once
  /**
   * p: {orders: [{lpo_id, submitted_at}], sign}. An order decided meanwhile, or sent again with changes since the screen
   * was read (another submitted_at), is left alone and named in `skipped`.
   */
  approveMany: function (session, p) {
    var asked = p.orders || [];
    Util.require(asked.length > 0 && asked.length <= 200, 'nothing_to_save');
    var res = withLock(function () {
      var done = [], skipped = [], seen = {}, now = Util.nowIso();
      asked.forEach(function (o) {
        if (seen[o.lpo_id]) return;
        seen[o.lpo_id] = true;
        var l = Repo.find('LPOs', 'lpo_id', o.lpo_id);
        if (!l || l.status !== 'submitted' || String(l.submitted_at) !== String(o.submitted_at)) { skipped.push(l ? l.lpo_no : o.lpo_id); return; }
        var r = Repo.update('LPOs', 'lpo_id', l.lpo_id, { status: 'approved', decided_by: session.user_id, decided_at: now, decision_note: '',
          signed: p.sign === true, updated_at: now });
        Audit.log(session.user_id, 'lpo_approve', 'LPOs', l.lpo_id, r.before, r.after);
        done.push({ lpo_id: l.lpo_id, lpo_no: l.lpo_no, created_by: l.created_by, party_id: l.party_id });
      });
      return { done: done, skipped: skipped, version: done.length ? Version.bump() : Version.get() };
    });
    // each writer is told once
    var by = {};
    res.done.forEach(function (l) { (by[l.created_by] = by[l.created_by] || []).push(l); });
    Object.keys(by).forEach(function (u) {
      if (by[u].length === 1) { Notify.lpoDecided(by[u][0], true, '', session); return; }
      if (u === session.user_id) return;
      var nos = by[u].map(function (l) { return l.lpo_no; }).join(', ');
      Push.toUsers([u], { ar: { title: 'اعتُمدت أوامر شراء: ' + by[u].length, body: 'LPO ' + nos + ' · يمكنك طباعتها الآن' },
        en: { title: by[u].length + ' LPOs approved', body: 'LPO ' + nos + ' · you can print them now' }, page: 'lpo', badge: by[u].length });
    });
    return { done: res.done.map(function (l) { return l.lpo_no; }), skipped: res.skipped, version: res.version };
  }
};
