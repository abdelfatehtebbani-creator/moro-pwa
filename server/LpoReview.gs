/**
 * LpoReview.gs – what a manager needs to decide on the purchase orders waiting for approval, all on one screen:
 * each line's price against the last price paid and the other suppliers, how long the stock lasts before and after,
 * the same item on another order; each supplier's account. Orders with nothing to notice can be approved together.
 * The manager and the writer talk under an order while it waits (LpoNotes): the order stays submitted.
 * A comment of the manager is a question: the order is then back with purchasing, cannot be approved, and is corrected,
 * answered and sent again by its writer (Lpo.save) under the same number. Or the manager lets the rest pass: only the items
 * asked about go back, on an order of their own (split).
 * The manager may also refuse one item of it or change its quantity (amend): the quantity changes on the order at once; a
 * refused item stays marked (it can be taken back) and leaves the order when the rest is approved. LpoNotes keeps the trace.
 * The manager may mark a whole order to be refused, with the reason (refuse). None of these is told to the writer until the
 * manager sends the decision on the orders (approveMany, Lpo.decide); only a question goes to purchasing at once.
 *
 * Limits (Settings, changed in «LPO settings»): a price rise over `price` %, other suppliers' prices of the last `days` days,
 * a stock that lasts over `cover` days.
 */
var LPO_LIMITS = { price: [5, 0, 1000], days: [90, 1, 730], cover: [30, 1, 730] };   // [default, least, most]
var LPO_ALL_REFUSED = 'رُفضت كل أصنافه – all its items were refused';
var LPO_USE_DAYS = 30;      // the consumption is the average of these days
var LPO_URGENT_DAYS = 2;    // a stock that lasts less than these days is urgent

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
    var out = { limits: lim, use_days: LPO_USE_DAYS, urgent_days: LPO_URGENT_DAYS, accounts_start: Accounts.start(), orders: [], suppliers: {}, items: [], user_names: {}, party_names: {}, normal: 0, month: 0, last_month: 0 };
    if (!waiting.length) return out;

    var wanted = {}, sup = {};
    waiting.forEach(function (l) {
      sup[l.party_id] = { month: 0, open: 0, owed: 0 };
      (linesOf[l.lpo_id] || []).forEach(function (x) { if (x.item_id) wanted[x.item_id] = true; });
    });

    // one pass over the movements: the last price paid to each supplier per item (per stock unit, net of discounts),
    // what was used, what came in against each approved order, and each supplier's purchases of the month
    var paid = {}, bought = {}, used = {}, named = {}, loose = {};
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
        if (!wanted[m.item_id]) return;
        bought[m.item_id] = true;
        if (!(money > 0)) return;      // received without a price: never compared with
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
      if (l.status !== 'approved' || l.closed_at || LpoTrack.ended(l) || String(l.date) < since) return;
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
      (linesOf[l.lpo_id] || []).forEach(function (x) { if (x.item_id && x.rejected !== true) (asked[x.item_id] = asked[x.item_id] || {})[String(l.lpo_no)] = true; });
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
        var r = LpoReview.line(l, x, { lim: lim, since: since, paid: paid, bought: bought, used: used, coming: coming, asked: asked, reserved: reserved, expired: expired });
        r.line = Number(x.line);
        r.rejected = x.rejected === true;
        // the quantity purchasing asked for, when the manager changed it since the order was sent
        var first = (notes[l.lpo_id] || []).filter(function (n) { return n.kind === 'qty' && Number(n.line) === r.line && String(n.created_at) >= String(l.submitted_at); })[0];
        if (first && Number(first.qty_was) !== r.qty) r.asked_qty = Number(first.qty_was);
        if (!r.rejected) r.flags.forEach(function (k) { flags[k] = true; });
        return r;
      });
      var talk = notes[l.lpo_id] || [], said = talk.filter(function (n) { return !n.kind; });
      var last = said.length ? said[said.length - 1] : null, open = LpoReview.questions(l, talk);
      return { lpo: l, lines: lines, flags: Object.keys(flags), notes: talk, questions: open, refusal: LpoReview.refusal(l, talk),
        // with purchasing until the question is answered, or back from it: what was asked, answered and changed the last time
        talk: open.length ? 'asked' : last && (last.user_id === l.created_by || LpoReview.lastRound(l, talk).length) ? 'answered' : '',
        round: open.length ? [] : LpoReview.lastRound(l, talk) };
    });
    // the names of who wrote the orders and the notes (for MyFiles, which has no list of MORO's users)
    var wrote = {};
    out.orders.forEach(function (o) { wrote[o.lpo.created_by] = true; o.notes.forEach(function (n) { wrote[n.user_id] = true; }); });
    Repo.all('Users').forEach(function (u) { if (wrote[u.user_id]) out.user_names[u.user_id] = u.display_name || u.username; });
    // the names of the suppliers on these orders, compared prices included (whoever approves may have no right to the accounts)
    var shown = {};
    out.orders.forEach(function (o) {
      shown[o.lpo.party_id] = true;
      o.lines.forEach(function (x) { [x.last, x.best].forEach(function (p) { if (p) shown[p.party_id] = true; }); });
    });
    out.party_names = LpoReview.partyNames(shown);
    // all the orders together: what came in from every supplier this month and the one before, the items, and what is normal
    out.month = Util.round(months[month] || 0);
    out.last_month = Util.round(months[lastMonth] || 0);
    out.items = LpoReview.items(out.orders.filter(function (o) { return !o.refusal; }));
    out.orders.forEach(function (o) {
      o.lines.forEach(function (x) { if (!x.rejected && !x.flags.some(LpoReview.worth)) out.normal = Util.round(out.normal + x.total); });
    });
    var warn = function (o) { return o.talk || o.lines.every(function (x) { return x.rejected; }) || o.flags.some(LpoReview.worth) ? 0 : 1; };
    out.orders.forEach(function (o) { o.attention = warn(o) === 0; });
    out.orders.sort(function (a, b) {
      return warn(a) - warn(b) || String(a.lpo.submitted_at).localeCompare(String(b.lpo.submitted_at)) || Number(a.lpo.lpo_no) - Number(b.lpo.lpo_no);
    });
    return out;
  },

  /** {party_id: name} of these parties only (ids: an object with their ids as keys). */
  partyNames: function (ids) {
    var out = {};
    Repo.all('Parties').forEach(function (p) { if (ids[p.party_id] === true) out[p.party_id] = p.name; });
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
        if (x.rejected) return;
        var k = x.item_id || '=' + Util.key(LpoReview.nameOf(x)), g = by[k];
        if (!g) { g = by[k] = { item_id: x.item_id, item_text: x.item_text, description: x.description, total: 0, lines: [], lpos: [] }; keys.push(k); }
        g.total = Util.round(g.total + x.total);
        g.lines.push(x);
        if (g.lpos.indexOf(String(o.lpo.lpo_no)) < 0) g.lpos.push(String(o.lpo.lpo_no));
      });
    });
    var sum = function (ls, k) { return Util.round(ls.reduce(function (s, x) { return s + x[k]; }, 0)); };
    return keys.map(function (k) {
      var g = by[k], x = g.lines[0];
      var same = g.lines.every(function (y) { return y.unit === x.unit; }), known = g.lines.every(function (y) { return y.base !== undefined; });
      var r = { item_id: g.item_id, item_text: g.item_text, description: g.description, total: g.total, lpos: g.lpos,
        qty: same ? sum(g.lines, 'qty') : known ? sum(g.lines, 'base') : '', unit: same ? x.unit : known ? x.stock_unit : '' };
      if (x.cover !== undefined) {
        r.cover = x.cover;
        if (known) r.after = Math.floor((x.free + sum(g.lines, 'base')) / x.daily);
      }
      return r;
    }).sort(function (a, b) { return b.total - a.total; });
  },

  /** Is a flag worth a stop? That there is no earlier price is only told on the line. */
  worth: function (flag) { return flag !== 'noprice'; },

  /** An item as written on the order; one MORO does not have: what was typed in the item box and the description. */
  nameOf: function (x) {
    var a = x.item_id ? '' : String(x.item_text || ''), b = String(x.description || '');
    return a && Util.key(a) !== Util.key(b) ? a + ' · ' + b : b;
  },

  /**
   * One line compared; prices are given per the line's own unit. flags: price (dearer than the last), cheaper (another supplier),
   * stock (lasts long already), idle (in stock and not used), twice (on another order), unlinked / first / unit (nothing to
   * compare with), noprice (bought before, never with a price), urgent (nearly finished).
   */
  line: function (l, x, d) {
    var r = { item_id: x.item_id || '', item_text: x.item_text || '', description: x.description, qty: Number(x.qty), unit: x.unit, price: Number(x.price), total: Number(x.total), flags: [] };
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
      if (free / daily < LPO_URGENT_DAYS) r.flags.push('urgent');
    } else if (free > 0) r.flags.push('idle');

    var by = d.paid[it.item_id];
    if (!by) { r.flags.push(d.bought[it.item_id] ? 'noprice' : 'first'); return r; }
    if (!f) { r.flags.push('unit'); return r; }
    var last = null, best = null;
    Object.keys(by).forEach(function (id) {
      var p = by[id];
      if (!last || p.key > last.key) last = { key: p.key, date: p.date, price: p.price, party_id: id };
      if (id !== l.party_id && p.date >= d.since && (!best || p.price < best.price)) best = { date: p.date, price: p.price, party_id: id };
    });
    var per = function (p) { return { party_id: p.party_id, date: p.date, price: Math.round(p.price * f * 100) / 100 }; };
    r.last = per(last);
    if (!(r.price > 0)) return r;      // the order's own line has no price: nothing to compare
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
      // ('edit-': written by 0.9.463 when a writer changed a waiting order; not shown any more)
      out[id] = by[id].filter(function (n) { return String(n.client_id).indexOf('edit-') !== 0; }).sort(function (a, b) { return String(a.note_id).localeCompare(String(b.note_id)); })
        .map(function (n) { 
          var r = { note_id: n.note_id, user_id: n.user_id, note: n.note, created_at: n.created_at };
          if (n.kind) r.kind = n.kind;
          if (n.item) { r.kind = n.kind || ''; r.line = n.line; r.item = n.item; r.qty_was = n.qty_was; r.qty_now = n.qty_now; r.unit = n.unit; }
          return r;
        });
    });
    return out;
  },

  /**
   * The questions not answered yet on an order (its notes given, oldest first): the comments of anyone but its writer since the
   * writer last wrote or sent it again, or since they were taken back.
   */
  questions: function (l, notes) {
    var open = [];
    (notes || []).forEach(function (n) {
      if (n.user_id === l.created_by || n.kind === 'withdraw' || n.kind === 'resent') open = [];
      else if (!n.kind) open.push(n);
    });
    return open;
  },

  /** The order is marked to be refused, and that is not sent yet: {note, user_id}; else null. A new sending of the order ends the mark. */
  refusal: function (l, notes) {
    var on = null;
    if (l.status !== 'submitted') return on;
    (notes || []).forEach(function (n) {
      if (String(n.created_at) < String(l.submitted_at)) return;
      if (n.kind === 'refuse') on = { note: n.note, user_id: n.user_id }; else if (n.kind === 'unrefuse' || n.kind === 'resent') on = null;
    });
    return on;
  },

  /** p: {lpo_id, submitted_at, updated_at, note} marks the whole order to be refused; undo: true takes the mark away. Nobody is told yet. */
  refuse: function (session, p) {
    return withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id), note = Util.clean(p.note).slice(0, 500), undo = p.undo === true;
      Util.require(l, 'not_found');
      Util.require(l.status === 'submitted', 'lpo_not_submitted');
      var on = LpoReview.refusal(l, LpoReview.notesBy()[l.lpo_id]);
      if (undo ? !on : on && on.note === note) return { version: Version.get() };       // the same press twice
      Util.require(LpoReview.same(l, p), 'lpo_changed');
      Util.require(undo || note, 'reason_required');
      LpoReview.write(l.lpo_id, session.user_id, Util.nowIso(), 'refuse-' + l.lpo_id, [{ kind: undo ? 'unrefuse' : 'refuse', note: undo ? '' : note }]);
      Repo.update('LPOs', 'lpo_id', l.lpo_id, { updated_at: LpoReview.stamp(l) });
      Audit.log(session.user_id, undo ? 'lpo_unrefuse' : 'lpo_refuse', 'LPOs', l.lpo_id, null, { lpo_no: l.lpo_no, note: note });
      return { version: Version.bump() };
    });
  },

  /** What the manager decided on the items of an order since it was sent: [{off, item, was, now, unit, note}]. Read before the refused lines leave. */
  decidedOn: function (l) {
    var notes = LpoReview.notesBy()[l.lpo_id] || [];
    return LpoReview.lockedLines(l).map(function (x) {
      var off = x.rejected === true, mine = notes.filter(function (n) {
        return Number(n.line) === Number(x.line) && String(n.created_at) >= String(l.submitted_at) && n.kind === (off ? 'reject' : 'qty');
      });
      return { off: off, item: LpoReview.nameOf(x), was: mine.length ? mine[0].qty_was : '', now: Number(x.qty), unit: x.unit, note: mine.length ? mine[mine.length - 1].note : '' };
    });
  },
  /** The same in words, for the writer's phone. */
  decidedWords: function (list, ar) {
    return list.map(function (d) {
      return (d.off ? (ar ? 'حُذف ' : 'taken off: ') + d.item : d.item + (ar ? ': الكمية ' + d.now + ' بدل ' + d.was : ': ' + d.now + ' instead of ' + d.was) + ' ' + d.unit) + (d.note ? ' (' + d.note + ')' : '');
    }).join(' · ');
  },
  /** Why an order whose items were all refused is rejected: with the reasons given for the items. */
  allRefusedNote: function (list) {
    var why = list.map(function (d) { return d.note; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
    return (LPO_ALL_REFUSED + (why.length ? ' · ' + why.join(' · ') : '')).slice(0, 500);
  },

  /** The questions last asked and what the writer answered and changed: the end of the notes, when the writer wrote after a question. */
  lastRound: function (l, notes) {
    var mine = function (n) { return n.user_id === l.created_by; }, end = -1;
    notes.forEach(function (n, i) { if (mine(n)) end = i; });
    var i = end;
    while (i >= 0 && mine(notes[i])) i--;
    var answers = notes.slice(i + 1, end + 1), asked = [];
    for (; i >= 0 && !mine(notes[i]) && notes[i].kind !== 'withdraw' && notes[i].kind !== 'resent'; i--) if (!notes[i].kind) asked.unshift(notes[i]);
    return asked.length ? asked.concat(answers) : [];
  },

  /** How many orders wait for the decision (not those back with purchasing). */
  pending: function () {
    var notes = LpoReview.notesBy();
    return Repo.all('LPOs').filter(function (l) { return l.status === 'submitted' && !LpoReview.questions(l, notes[l.lpo_id]).length; }).length;
  },

  /** For the list: {lpo_id: [how many notes, who wrote the last comment ('' when the manager only changed items), a question open?]} of the orders given. */
  talkOf: function (lpos) {
    var notes = LpoReview.notesBy(), out = {};
    lpos.forEach(function (l) { var n = notes[l.lpo_id]; 
      if (!n) return;
      var said = n.filter(function (x) { return !x.kind; });
      out[l.lpo_id] = [n.length, said.length ? said[said.length - 1].user_id : '', LpoReview.questions(l, n).length > 0];
    });
    return out;
  },

  /** The writer's own waiting orders with a question to answer. */
  askedOf: function (userId) {
    var mine = Repo.all('LPOs').filter(function (l) { return l.created_by === userId && l.status === 'submitted'; });
    if (!mine.length) return 0;
    var talk = LpoReview.talkOf(mine);
    return Object.keys(talk).filter(function (id) { return talk[id][2]; }).length;
  },

  /** A note on a waiting order, by whoever approves or its writer; the other side is told. p: {lpo_id, note, client_id}; withdraw: the manager takes the open questions back. */
  comment: function (session, p) {
    var text = Util.clean(p.note).slice(0, 500), cid = Util.clean(p.client_id);
    var off = p.withdraw === true;
    if (off) text = '';
    Util.require(text || off, 'lpo_note_empty');
    Util.require(cid, 'client_id_required');
    var res = withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      Util.require(Perm.has(session, 'lpo.decide') || l.created_by === session.user_id, 'forbidden');
      var again = Repo.find('LpoNotes', 'client_id', cid);
      if (!again) {
        Util.require(l.status === 'submitted', 'lpo_not_submitted');
        if (off) {
          Util.require(Perm.has(session, 'lpo.decide'), 'forbidden');
          Util.require(LpoReview.questions(l, LpoReview.notesBy()[l.lpo_id]).length, 'lpo_changed');
        }
        var row = { note_id: 'LN' + Util.pad(LpoReview.lastNote() + 1, 6), lpo_id: l.lpo_id, user_id: session.user_id, note: text, created_at: Util.nowIso(), client_id: cid, kind: off ? 'withdraw' : '' };
        Repo.append('LpoNotes', [row]);
        Audit.log(session.user_id, 'lpo_note', 'LPOs', l.lpo_id, null, { lpo_no: l.lpo_no, note: off ? '(withdrawn)' : text });
      }
      return { lpo: l, fresh: !again, version: again ? Version.get() : Version.bump() };
    });
    var notes = LpoReview.notesBy()[p.lpo_id] || [];
    if (res.fresh) LpoReview.tell(res.lpo, off ? 'سُحب السؤال / question taken back' : text, notes, session);
    return { notes: notes, version: res.version };
  },

  /** Adds notes to an order. rows: [{kind, line?, item?, qty_was?, qty_now?, unit?, note?}]; cid makes them unique. */
  write: function (lpoId, userId, now, cid, rows) {
    var n = LpoReview.lastNote();
    var out = rows.map(function (r) {
      n++;
      return Object.assign({ note_id: 'LN' + Util.pad(n, 6), lpo_id: lpoId, user_id: userId, note: '', created_at: now, client_id: cid + '/' + n }, r);
    });
    Repo.append('LpoNotes', out);
    return out;
  },

  /**
   * An order comes back from purchasing: writes what changed on it and the answer. The answer is needed, unless every question
   * was about an item now removed. lines: the new ones, p.lines[i].from the number each had. Called inside the lock of Lpo.save.
   */
  sentBack: function (session, cur, asked, lines, p, party, now) {
    var from = (p.lines || []).map(function (x) { return Number(x.from) || 0; }), rows = [], answer = Util.clean(p.answer).slice(0, 500);
    var left = asked.some(function (q) { return !q.item || from.indexOf(Number(q.line)) >= 0; });
    Util.require(answer || !left, 'lpo_answer_required');
    rows = LpoReview.changes(cur, lines, from, party);
    if (answer) rows.push({ kind: '', note: answer });
    LpoReview.write(cur.lpo_id, session.user_id, now, 'back-' + cur.lpo_id, rows);
    return { l: cur, party: party.name, answer: answer, changes: rows.filter(function (r) { return r.kind; }).length, asked: asked.map(function (q) { return q.user_id; }) };
  },

  /** What differs between the order as saved and its new lines (from: the number each had): notes to write. */
  changes: function (cur, lines, from, party) {
    var rows = [];
    if (cur.party_id !== party.party_id) rows.push({ kind: 'supplier', item: party.name, note: (Repo.find('Parties', 'party_id', cur.party_id) || {}).name || '' });
    (Repo.groupBy('LPOLines', 'lpo_id')[cur.lpo_id] || []).slice().sort(function (a, b) { return Number(a.line) - Number(b.line); }).forEach(function (x) {
      if (x.rejected === true) return;       // refused by the manager: it leaves with this sending, and that is written already
      var y = lines[from.indexOf(Number(x.line))], was = LpoReview.nameOf(x);
      if (!y) { rows.push({ kind: 'removed', item: was, qty_was: Number(x.qty), unit: x.unit }); return; }
      var add = function (kind, over) { rows.push(Object.assign({ kind: kind, line: y.line, item: LpoReview.nameOf(y), unit: y.unit }, over)); };
      if (was !== LpoReview.nameOf(y) || String(x.unit) !== String(y.unit)) add('edited', { note: was + ' (' + x.unit + ')' });
      if (Number(x.qty) !== y.qty) add('qty', { qty_was: Number(x.qty), qty_now: y.qty });
      if (Number(x.price) !== y.price) add('price', { qty_was: Number(x.price), qty_now: y.price });
    });
    lines.forEach(function (y, i) { if (!from[i]) rows.push({ kind: 'added', line: y.line, item: LpoReview.nameOf(y), qty_now: y.qty, unit: y.unit }); });
    return rows;
  },

  /**
   * The lines of a waiting order the manager decided on since it was sent: refused, or given another quantity. Its writer
   * cannot change them (nobody would tell the manager).
   */
  lockedLines: function (l) {
    if (l.status !== 'submitted') return [];
    var was = {};
    (LpoReview.notesBy()[l.lpo_id] || []).forEach(function (n) {
      if (n.kind === 'qty' && n.user_id !== l.created_by && String(n.created_at) >= String(l.submitted_at) && was[n.line] === undefined) was[n.line] = Number(n.qty_was);
    });
    return (Repo.groupBy('LPOLines', 'lpo_id')[l.lpo_id] || []).filter(function (x) {
      return x.rejected === true || (was[x.line] !== undefined && was[x.line] !== Number(x.qty));
    });
  },

  /**
   * The writer changes an order that waits for the decision. A line keeps its number, so that what the manager wrote about it
   * stays with it; a new one takes a number never used on the order. The lines the manager decided on stay as they are, and
   * their items cannot be added again beside them. Returns the changes, for the audit log (none: nothing differs, nothing is
   * saved); the manager is not told. row: the order's new head. Called inside the lock of Lpo.save.
   */
  lateEdit: function (cur, row, lines, p, party) {
    var id = cur.lpo_id, old = Repo.groupBy('LPOLines', 'lpo_id')[id] || [], locked = LpoReview.lockedLines(cur);
    var fixed = locked.map(function (x) { return Number(x.line); }), free = old.filter(function (x) { return fixed.indexOf(Number(x.line)) < 0; });
    var same = function (x) { return x.item_id ? String(x.item_id) : '=' + Util.key(LpoReview.nameOf(x)); };
    var last = LpoReview.lastLine(id), used = {};
    var from = (p.lines || []).map(function (x, i) {
      var n = Number(x.from) || 0, was = used[n] ? null : free.filter(function (y) { return Number(y.line) === n; })[0];
      if (!was || same(was) !== same(lines[i])) {
        Util.require(!locked.some(function (y) { return same(y) === same(lines[i]); }), 'lpo_item_decided', LpoReview.nameOf(lines[i]));
      }
      if (!was) return 0;
      used[n] = true;
      return n;
    });
    lines.forEach(function (x, i) { x.line = from[i] || ++last; x.lpo_id = id; });
    var rows = LpoReview.changes(cur, lines.concat(locked.map(function (x) { return Object.assign({}, x, { qty: Number(x.qty), price: Number(x.price) }); })), from.concat(fixed), party);
    ['date', 'delivery_date', 'requisitioner', 'tender', 'non_tender_reason', 'pr_no', 'note'].forEach(function (k) {
      var a = String(cur[k] === undefined ? '' : cur[k]);
      if (a !== String(row[k])) rows.push({ kind: k, from: a, to: row[k] });
    });
    if (!rows.length) return rows;
    var set = { party_id: row.party_id, total: row.total, updated_at: LpoReview.stamp(cur) };
    ['date', 'delivery_date', 'requisitioner', 'tender', 'non_tender_reason', 'pr_no', 'note'].forEach(function (k) { set[k] = row[k]; });
    Repo.update('LPOs', 'lpo_id', id, set);
    Repo.replaceAll('LPOLines', Repo.all('LPOLines').filter(function (x) { return x.lpo_id !== id; }).concat(locked, lines));
    return rows;
  },

  /** The highest line number ever used on an order (its notes name lines that may be gone). */
  lastLine: function (id) {
    var n = 0;
    ['LPOLines', 'LpoNotes'].forEach(function (s) { (Repo.groupBy(s, 'lpo_id')[id] || []).forEach(function (x) { n = Math.max(n, Number(x.line) || 0); }); });
    return n;
  },

  /** The time of a change to an order, always later than its last one: two changes in one second are still told apart. */
  stamp: function (l) {
    var now = Util.nowIso(), was = String(l.updated_at || '');
    return now > was ? now : new Date(Date.parse(was + 'Z') + 1000).toISOString().slice(0, 19);
  },

  /** Those who asked (still allowed to approve; else whoever approves) are told that the order is back. */
  tellBack: function (b, session) {
    var can = Push.usersWith('lpo.decide'), who = can.filter(function (u) { return b.asked.indexOf(u) >= 0; });
    Push.toUsers((who.length ? who : can).filter(function (u) { return u !== session.user_id; }), {
      ar: { title: 'عاد LPO ' + b.l.lpo_no + ' للاعتماد', body: b.party + (b.changes ? ' · التعديلات: ' + b.changes : '') + (b.answer ? ' · ' + b.answer : '') },
      en: { title: 'LPO ' + b.l.lpo_no + ' is back for approval', body: b.party + (b.changes ? ' · changes: ' + b.changes : '') + (b.answer ? ' · ' + b.answer : '') },
      page: 'lpo', badge: LpoReview.pending() });
  },

  lastNote: function () {
    var n = 0;
    Repo.column('LpoNotes', 'note_id').forEach(function (v) { n = Math.max(n, Number(String(v).slice(2)) || 0); });
    return n;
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

  // ---------- one item of a waiting order: refused, its quantity changed, or a word about it
  /** Is the order still as the screen read it? p: {submitted_at, updated_at (optional)} */
  same: function (l, p) {
    return String(l.submitted_at) === String(p.submitted_at) && (p.updated_at === undefined || String(l.updated_at) === String(p.updated_at));
  },

  allRejected: function (id) {
    var lines = Repo.groupBy('LPOLines', 'lpo_id')[id] || [];
    return lines.length > 0 && lines.every(function (x) { return x.rejected === true; });
  },

  /** The refused items leave the orders just approved. Returns {lpo_id: how many}. */
  dropRejected: function (ids) {
    var gone = {};
    var keep = Repo.all('LPOLines').filter(function (x) {
      if (x.rejected !== true || ids.indexOf(x.lpo_id) < 0) return true;
      gone[x.lpo_id] = (gone[x.lpo_id] || 0) + 1;
      return false;
    });
    if (Object.keys(gone).length) Repo.replaceAll('LPOLines', keep);
    return gone;
  },

  /**
   * p: {changes: [{lpo_id, submitted_at, updated_at, line, qty?, rejected?, note?, ask?, pass?}], client_id}. All are saved together or none.
   * ask: the note is a question, though the item is also changed (a refusal taken back); otherwise it is the reason of the change.
   * pass: the item asked about goes back to purchasing alone, on a new order; the rest of its order can be approved.
   * The order's total follows at once (without the refused items). The writer is told of the questions now, of the rest with the decision.
   */
  amend: function (session, p) {
    var asked = p.changes || [], cid = Util.clean(p.client_id);
    Util.require(cid, 'client_id_required');
    Util.require(asked.length > 0 && asked.length <= 200, 'nothing_to_save');
    var res = withLock(function () {
      if (Repo.column('LpoNotes', 'client_id').some(function (v) { return String(v).indexOf(cid + '/') === 0; })) return { said: {}, version: Version.get() };
      var todo = asked.map(function (c) {
        var l = Repo.find('LPOs', 'lpo_id', c.lpo_id);
        Util.require(l, 'not_found');
        Util.require(l.status === 'submitted', 'lpo_not_submitted');
        Util.require(LpoReview.same(l, c), 'lpo_changed');
        var x = (Repo.groupBy('LPOLines', 'lpo_id')[l.lpo_id] || []).filter(function (y) { return Number(y.line) === Number(c.line); })[0];
        Util.require(x, 'not_found');
        var qty = c.qty === undefined ? Number(x.qty) : Util.num(c.qty);
        Util.require(qty !== null && qty > 0, 'qty_invalid', x.description);
        return { l: l, x: x, qty: Util.round(qty), rejected: c.rejected === undefined ? x.rejected === true : c.rejected === true, note: Util.clean(c.note).slice(0, 500), ask: c.ask === true, pass: c.pass === true };
      });
      var n = LpoReview.lastNote(), now = Util.nowIso(), rows = [], said = {}, touched = {}, alone = {};
      todo.forEach(function (c) {
        var x = c.x, id = c.l.lpo_id, was = x.rejected === true, mine = [];
        var add = function (kind, over) {
          n++;
          mine.push(Object.assign({ note_id: 'LN' + Util.pad(n, 6), lpo_id: id, user_id: session.user_id, note: '', created_at: now, client_id: cid + '/' + n,
            kind: kind, line: x.line, item: LpoReview.nameOf(x), unit: x.unit }, over));
        };
        if (was && !c.rejected) add('restore');
        if (c.qty !== Number(x.qty)) add('qty', { qty_was: Number(x.qty), qty_now: c.qty });
        if (!was && c.rejected) add('reject');
        // the words go with what was done; alone they are a comment to answer
        if (c.note) { if (c.ask || !mine.length) { add(''); if (c.pass) (alone[id] = alone[id] || []).push(Number(x.line)); } mine[mine.length - 1].note = c.note; }
        if (!mine.length) return;
        if (mine.some(function (m) { return m.kind; })) {
          touched[id] = c.l;
          Repo.updateWhere('LPOLines', function (y) { return y.lpo_id === id && Number(y.line) === Number(x.line); },
            { qty: c.qty, total: Util.round(c.qty * Number(x.price)), rejected: c.rejected });
        }
        rows = rows.concat(mine);
        (said[id] = said[id] || { l: c.l, notes: [] }).notes = said[id].notes.concat(mine);
      });
      Util.require(rows.length > 0, 'nothing_to_save');
      Repo.append('LpoNotes', rows);
      Object.keys(touched).forEach(function (id) {
        var total = (Repo.groupBy('LPOLines', 'lpo_id')[id] || []).reduce(function (s, y) { return y.rejected === true ? s : s + Number(y.total || 0); }, 0);
        var r = Repo.update('LPOs', 'lpo_id', id, { total: Util.round(total), updated_at: LpoReview.stamp(touched[id]) });
        Audit.log(session.user_id, 'lpo_amend', 'LPOs', id, { total: r.before.total }, { lpo_no: r.after.lpo_no, total: r.after.total,
          changes: said[id].notes.map(function (m) { return { line: m.line, item: m.item, kind: m.kind || 'note', from: m.qty_was, to: m.qty_now, note: m.note }; }) });
      });
      Object.keys(alone).forEach(function (id) {
        var to = LpoReview.split(session, id, alone[id], now);
        if (!to) return;
        // the writer is told about the question under its new number
        said[to.lpo_id] = { l: to, notes: said[id].notes.filter(function (m) { return !m.kind && alone[id].indexOf(Number(m.line)) >= 0; }) };
        said[id].notes = said[id].notes.filter(function (m) { return m.kind || alone[id].indexOf(Number(m.line)) < 0; });
        if (!said[id].notes.length) delete said[id];
      });
      return { said: said, version: Version.bump() };
    });
    Object.keys(res.said).forEach(function (id) {
      var asks = res.said[id].notes.filter(function (m) { return !m.kind; });
      if (asks.length) LpoReview.tellAsked(res.said[id].l, asks, session);
    });
    return { version: res.version };
  },

  /** An order held by questions on its items: the rest passes, those items go back alone. p: {lpo_id, submitted_at} */
  pass: function (session, p) {
    return withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      Util.require(l.status === 'submitted', 'lpo_not_submitted');
      var open = LpoReview.questions(l, LpoReview.notesBy()[l.lpo_id]);
      Util.require(LpoReview.same(l, { submitted_at: p.submitted_at }) && open.length > 0, 'lpo_changed');
      var to = open.every(function (q) { return q.item; }) ? LpoReview.split(session, l.lpo_id, open.map(function (q) { return Number(q.line); }), Util.nowIso()) : null;
      Util.require(to, 'lpo_no_rest');
      return { lpo_no: to.lpo_no, version: Version.bump() };
    });
  },

  /**
   * Moves lines of a waiting order, with their notes, to an order of their own with the next number: the one already made from
   * this order when it is still with purchasing. Returns that order, or null when nothing would be left to approve.
   * Called inside a lock.
   */
  split: function (session, id, nos, now) {
    var l = Repo.find('LPOs', 'lpo_id', id), moves = function (x) { return x.lpo_id === id && nos.indexOf(Number(x.line)) >= 0; };
    var rest = (Repo.groupBy('LPOLines', 'lpo_id')[id] || []).filter(function (x) { return !moves(x) && x.rejected !== true; });
    if (!rest.length) return null;
    var notes = LpoReview.notesBy();
    var to = Repo.all('LPOs').filter(function (o) {
      return o.status === 'submitted' && o.party_id === l.party_id && o.created_by === l.created_by && LpoReview.questions(o, notes[o.lpo_id]).length > 0
        && notes[o.lpo_id].some(function (n) { return n.kind === 'split' && String(n.note) === String(l.lpo_no); });
    })[0];
    if (!to) {
      to = Object.assign({}, l, { lpo_id: Lpo.nextId(), lpo_no: Lpo.nextNo(), total: 0, updated_at: now });
      Repo.append('LPOs', [to]);
      LpoReview.write(to.lpo_id, session.user_id, now, 'split-' + to.lpo_id, [{ kind: 'split', note: String(l.lpo_no) }]);
    }
    var at = {}, last = LpoReview.lastLine(to.lpo_id), moved = [];
    Repo.replaceAll('LPOLines', Repo.all('LPOLines').map(function (x) {
      if (!moves(x)) return x;
      at[x.line] = ++last;
      moved.push({ kind: 'moved', item: LpoReview.nameOf(x), qty_was: Number(x.qty), unit: x.unit, note: String(to.lpo_no) });
      return Object.assign({}, x, { lpo_id: to.lpo_id, line: last });
    }));
    Repo.all('LpoNotes').forEach(function (n) {
      if (n.lpo_id !== id || !at[n.line] || String(n.created_at) < String(l.submitted_at)) return;
      Repo.update('LpoNotes', 'note_id', n.note_id, { lpo_id: to.lpo_id, line: at[n.line] });
    });
    LpoReview.write(id, session.user_id, now, 'moved-' + id, moved);
    [id, to.lpo_id].forEach(function (k) {
      var sum = (Repo.groupBy('LPOLines', 'lpo_id')[k] || []).reduce(function (s, y) { return y.rejected === true ? s : s + Number(y.total || 0); }, 0);
      Repo.update('LPOs', 'lpo_id', k, { total: Util.round(sum), updated_at: LpoReview.stamp(Repo.find('LPOs', 'lpo_id', k)) });
    });
    Audit.log(session.user_id, 'lpo_split', 'LPOs', id, null, { lpo_no: l.lpo_no, to: to.lpo_no, items: moved.map(function (m) { return m.item; }) });
    return Repo.find('LPOs', 'lpo_id', to.lpo_id);
  },

  tellAsked: function (l, notes, session) {
    if (l.created_by === session.user_id) return;
    var words = notes.map(function (n) { return n.item + ': ' + n.note; }).join(' · ');
    Push.toUsers([l.created_by], {
      ar: { title: 'سؤال من المدير على LPO ' + l.lpo_no, body: words }, en: { title: 'The manager asks about LPO ' + l.lpo_no, body: words }, page: 'lpo', badge: 1 });
  },

  // ---------- several approved at once
  /**
   * p: {orders: [{lpo_id, submitted_at, updated_at}], sign}. An order decided or changed since the screen was read is left
   * alone and named in `skipped`. Refused items leave their order; one marked to be refused, or with every item refused, is rejected (`refused`);
   * one with a question not answered stays with purchasing (`asked`).
   * From Head Office each order has its record's number, sign_ref (Sign.gs). results: each order by its id, {lpo_id, result, sign_ref?, digest?}.
   */
  approveMany: function (session, p) {
    var asked = p.orders || [];
    Util.require(asked.length > 0 && asked.length <= 200, 'nothing_to_save');
    var res = withLock(function () {
      var refs = asked.some(function (o) { return o.sign_ref; }) ? asked.map(function (o) { return Sign.ref(session, o); }) : null;
      Util.require(!refs || refs.every(function (r, i) { return refs.indexOf(r) === i; }), 'sign_proof');
      var signed = refs ? false : Sign.own(session, p.sign), results = [];
      var tell = function (o, result, ref) { var r = { lpo_id: o.lpo_id, result: result }; if (ref) r.sign_ref = ref; results.push(r); };
      var done = [], skipped = [], refused = [], waiting = [], notes = LpoReview.notesBy(), seen = {}, now = Util.nowIso();
      asked.forEach(function (o, i) {
        var ref = refs ? refs[i] : '';
        if (seen[o.lpo_id]) return;
        seen[o.lpo_id] = true;
        var l = Repo.find('LPOs', 'lpo_id', o.lpo_id);
        if (ref && l && l.status === 'approved' && l.sign_ref === ref) { tell(o, 'approved', ref); return; }       // the same request again
        if (!l || l.status !== 'submitted' || !LpoReview.same(l, o)) { skipped.push(l ? l.lpo_no : o.lpo_id); tell(o, 'skipped'); return; }
        var no = LpoReview.refusal(l, notes[l.lpo_id]);
        if (!no && LpoReview.questions(l, notes[l.lpo_id]).length) { waiting.push(l.lpo_no); tell(o, 'asked'); return; }
        var on = LpoReview.decidedOn(l), none = !no && LpoReview.allRejected(l.lpo_id), out = !!no || none, why = no ? no.note : none ? LpoReview.allRefusedNote(on) : '';
        var r = Repo.update('LPOs', 'lpo_id', l.lpo_id, { status: out ? 'rejected' : 'approved', decided_by: session.user_id, decided_at: now,
          decision_note: why, signed: !out && signed, sign_ref: out ? '' : ref, updated_at: now });
        Audit.log(session.user_id, out ? 'lpo_reject' : 'lpo_approve', 'LPOs', l.lpo_id, r.before, r.after);
        (out ? refused : done).push({ lpo_id: l.lpo_id, lpo_no: l.lpo_no, created_by: l.created_by, party_id: l.party_id, why: why, on: on });
        tell(o, out ? 'refused' : 'approved', out ? '' : ref);
      });
      LpoReview.dropRejected(done.map(function (l) { return l.lpo_id; }));
      // what was approved, once the refused items are off
      results.forEach(function (r) { if (r.sign_ref) r.digest = Sign.digest(Repo.find('LPOs', 'lpo_id', r.lpo_id)); });
      return { done: done, skipped: skipped, asked: waiting, refused: refused, results: results, version: done.length || refused.length ? Version.bump() : Version.get() };
    });
    res.refused.forEach(function (l) { Notify.lpoDecided(l, false, l.why, session); });
    // each writer is told once
    var by = {};
    res.done.forEach(function (l) { (by[l.created_by] = by[l.created_by] || []).push(l); });
    Object.keys(by).forEach(function (u) {
      if (by[u].length === 1) { Notify.lpoDecided(by[u][0], true, '', session, by[u][0].on); return; }
      if (u === session.user_id) return;
      var nos = by[u].map(function (l) { return l.lpo_no; }).join(', ');
      var ch = by[u].filter(function (l) { return l.on.length; }).map(function (l) { return l.lpo_no; }).join(', ');
      Push.toUsers([u], { ar: { title: 'اعتُمدت أوامر شراء: ' + by[u].length, body: 'LPO ' + nos + (ch ? ' · غيّر المدير أصنافًا في ' + ch : '') + ' · يمكنك طباعتها الآن' },
        en: { title: by[u].length + ' LPOs approved', body: 'LPO ' + nos + (ch ? ' · the manager changed items on ' + ch : '') + ' · you can print them now' }, page: 'lpo', badge: by[u].length });
    });
    return { done: res.done.map(function (l) { return l.lpo_no; }), skipped: res.skipped, asked: res.asked,
      refused: res.refused.map(function (l) { return l.lpo_no; }), results: res.results, version: res.version };
  }
};
