/**
 * Shortfalls.gs – what the raw-material stores cannot supply for an approved shop order is given to purchasing to follow
 * until it is bought and brought to the shop, or purchasing says it cannot be found, or that the store receives it today
 * (the user's requests 2026-12-19).
 *
 *   When distribution approves an order, each store line (not a final product, not a special line) that the free stock
 *   cannot cover (Shop.shortage: older orders keep their stock) is copied here with what it lacks. It is a copy: the
 *   storekeeper's lines do not change (they prepare the order as before, with its shortages), and nothing done after
 *   the approval – by distribution or the storekeeper – changes what purchasing was given. Only purchasing closes it.
 *
 *   «Bought and delivered» (whatever quantity – less or more than missing – it closes the item, nothing follows): the purchase comes in from the supplier (a RECEIPT, with its price,
 *   so the item's cost and last price know it) and goes out at once to the shop (an ISSUE), in one save – the stock
 *   is not touched. The goods go as a small order of their own, «P-<order no.>», already at the shop: the cashier
 *   receives it as any delivered order, and distribution invoices it as any order.
 *   «Cannot be found»: closed with a reason; the shop's cashier is told.
 *   «The store receives it today»: closed, nothing else happens (bought into the store as usual; the storekeeper hands it).
 *
 *   Dept requests too (the user's choice 2026-12-20): when the storekeeper issues only part of a line, or refuses it,
 *   and the stock left cannot cover the rest, what it lacks is copied here (once per line; request_id, req_line_no;
 *   no order). «Bought and delivered» then is a RECEIPT and an ISSUE to the dept, with no order; the request itself
 *   does not change. The person who asked is told.
 *
 * Status: open → done (all bought) | failed (cannot be found) | to_store (the store receives it).
 */
var Shortfalls = {
  /** A store item's line of a MORO order (not a final product, not a special line, not a branch's order): or null. */
  storeLine: function (l) {
    if (!l || l.description || !l.item_id) return null;
    var item = Repo.find('Items', 'item_id', l.item_id);
    if (!item || Stores.of(item) === 'FINAL') return null;
    var o = Repo.find('Orders', 'order_id', l.order_id);
    if (!o || o.made_at) return null;
    return { item: item, order: o };
  },

  /** An order just approved: what its store lines lack beyond the free stock, copied for purchasing (once per line). */
  split: function (session, orderId) {
    var o = Repo.find('Orders', 'order_id', orderId);
    if (!o || o.status !== 'approved' || o.made_at) return;
    var have = {};
    Repo.all('Shortfalls').forEach(function (s) { have[s.line_id] = true; });
    var now = Util.nowIso(), told = [];
    Repo.all('ShopOrderLines').filter(function (l) { return l.order_id === orderId && LINE_OPEN.indexOf(l.status) >= 0 && Shop.approved(l) && !have[l.line_id]; })
      .forEach(function (l) {
        var miss = Shop.shortage(l);
        var x = miss > 0 ? Shortfalls.storeLine(l) : null;
        if (!x) return;
        Repo.append('Shortfalls', [{ shortfall_id: 'SF' + Util.pad(Settings.next('seq_shortfall', 0), 6), order_id: o.order_id, order_no: o.order_no,
          line_id: l.line_id, shop_party_id: o.shop_party_id, item_id: x.item.item_id, unit: x.item.unit, qty: miss, bought_qty: 0,
          status: 'open', reason: 'الرصيد لا يكفي عند الاعتماد', created_at: now, created_by: session ? session.user_id : '',
          closed_at: '', closed_by: '', buys: '', note: '',
          ordered_qty: Number(l.qty) || 0, store_qty: Math.max(0, Util.round((Number(l.qty) || 0) - miss)) }]);
        told.push({ item: x.item, qty: miss });
      });
    if (!told.length) return;
    var shop = OrderNotify.shopName(o);
    OrderNotify.send(Push.usersWith('shortfall.buy'), session, 'shoporders',
      ['نقص للشراء ' + o.order_no, shop + ': ' + told.map(function (x) { return (x.item.name_ar || x.item.name) + ' ' + x.qty + ' ' + x.item.unit; }).join('، ')],
      ['Shortage to buy ' + o.order_no, shop + ': ' + told.map(function (x) { return x.item.name + ' ' + x.qty + ' ' + x.item.unit; }).join(', ')]);
  },

  left: function (s) { return Math.max(0, Util.round(Number(s.qty) - (Number(s.bought_qty) || 0))); },

  /**
   * A dept request line the storekeeper gave in part or refused (Requests.fulfil / reject, inside their lock): what the
   * stock left cannot cover goes to purchasing, once per line. Final products are left out.
   */
  fromRequest: function (session, req, lines) {
    var have = {}, now = Util.nowIso(), told = [];
    Repo.all('Shortfalls').forEach(function (s) { if (s.request_id) have[s.request_id + ':' + s.req_line_no] = true; });
    lines.forEach(function (l) {
      if (have[req.request_id + ':' + l.line_no]) return;
      var item = Repo.find('Items', 'item_id', l.item_id);
      if (!item || Stores.of(item) === 'FINAL') return;
      var left = Util.round(Number(l.qty) - (Number(l.issued_qty) || 0));
      var b = Repo.find('Balances', 'item_id', l.item_id);
      var miss = Util.round(left - Math.max(0, Number(b && b.qty) || 0));
      if (!(miss > 0)) return;
      Repo.append('Shortfalls', [{ shortfall_id: 'SF' + Util.pad(Settings.next('seq_shortfall', 0), 6), order_id: '', order_no: req.request_id,
        line_id: '', shop_party_id: req.party_id, item_id: item.item_id, unit: item.unit, qty: miss, bought_qty: 0,
        status: 'open', reason: l.reason ? 'رفضه أمين المخزن: ' + l.reason : 'صُرف جزء فقط والرصيد لا يكفي الباقي', created_at: now,
        created_by: session ? session.user_id : '', closed_at: '', closed_by: '', buys: '', note: '',
        ordered_qty: Number(l.qty) || 0, store_qty: Math.max(0, Util.round((Number(l.qty) || 0) - miss)),
        request_id: req.request_id, req_line_no: l.line_no }]);
      have[req.request_id + ':' + l.line_no] = true;
      told.push({ item: item, qty: miss });
    });
    if (!told.length) return;
    var dept = (Repo.find('Parties', 'party_id', req.party_id) || {}).name || req.party_id;
    OrderNotify.send(Push.usersWith('shortfall.buy'), session, 'shoporders',
      ['نقص للشراء ' + req.request_id, dept + ': ' + told.map(function (x) { return (x.item.name_ar || x.item.name) + ' ' + x.qty + ' ' + x.item.unit; }).join('، ')],
      ['Shortage to buy ' + req.request_id, dept + ': ' + told.map(function (x) { return x.item.name + ' ' + x.qty + ' ' + x.item.unit; }).join(', ')]);
  },

  /**
   * The same item still open for the same shop or dept from another order (left from a day before and asked again):
   * delivered once, the user's rule 2026-12-26 – whatever closes one closes the others (newest first).
   */
  twins: function (s) {
    return Repo.all('Shortfalls').filter(function (x) {
      return x.shortfall_id !== s.shortfall_id && x.status === 'open' && x.item_id === s.item_id && x.shop_party_id === s.shop_party_id;
    }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
  },
  /** Closes the twins of a shortfall just closed, with the same status (inside the lock). */
  closeTwins: function (session, s, status, now) {
    Shortfalls.twins(s).forEach(function (x) {
      Repo.update('Shortfalls', 'shortfall_id', x.shortfall_id, { status: status, note: 'مع ' + s.order_no + ' (' + s.shortfall_id + ')', closed_at: now, closed_by: session.user_id });
      Audit.log(session.user_id, 'shortfall_twin_closed', 'Shortfalls', x.shortfall_id, null, { with: s.shortfall_id, status: status });
    });
  },

  view: function (s) {
    var item = Repo.find('Items', 'item_id', s.item_id) || {};
    var out = {};
    Object.keys(s).forEach(function (k) { out[k] = s[k]; });
    out.qty = Number(s.qty) || 0;
    out.bought_qty = Number(s.bought_qty) || 0;
    out.left = Shortfalls.left(s);
    out.ordered_qty = s.ordered_qty === '' || s.ordered_qty == null ? null : Number(s.ordered_qty) || 0;
    out.store_qty = s.store_qty === '' || s.store_qty == null ? null : Number(s.store_qty) || 0;
    out.store = Stores.of(item);
    out.twins = s.status === 'open' ? Shortfalls.twins(s).map(function (x) { return { shortfall_id: x.shortfall_id, order_no: x.order_no, qty: Number(x.qty) || 0, created_at: x.created_at }; }) : [];
    out.kind = s.request_id ? 'dept' : 'shop';
    out.category = item.category || '';
    out.buys = String(s.buys || '').split(' ').filter(String).map(function (id) {
      if (s.request_id) {
        var mv = Repo.find('Movements', 'movement_id', id) || {};
        return { order_id: '', order_no: mv.doc_no || id, status: 'delivered', qty: Math.abs(Number(mv.qty) || 0), at: mv.date || '' };
      }
      var b = Repo.find('Orders', 'order_id', id) || {};
      var bi = (Repo.groupBy('OrderItems', 'order_id')[id] || [])[0] || {};
      return { order_id: id, order_no: b.order_no || id, status: b.status || '', qty: Number(bi.qty) || 0, at: b.delivered_at || '' };
    });
    var by = s.closed_by ? Repo.find('Users', 'user_id', s.closed_by) : null;
    out.closed_by_name = by ? (by.display_name || by.username) : '';
    var o = Repo.find('Orders', 'order_id', s.order_id) || {};
    out.delivery_date = o.delivery_date || '';
    return out;
  },

  /** Purchasing: p.status 'open' (default) | 'closed' (the last 300) | 'all'. */
  list: function (session, p) {
    p = p || {};
    var closed = p.status === 'closed';
    var rows = Repo.all('Shortfalls').filter(function (s) { return p.status === 'all' || (closed ? s.status !== 'open' : s.status === 'open'); });
    rows.sort(function (a, b) { return closed ? String(b.closed_at).localeCompare(String(a.closed_at)) : String(a.created_at).localeCompare(String(b.created_at)); });
    return rows.slice(0, closed ? 300 : 1000).map(Shortfalls.view);
  },

  /**
   * Worth buying early (the user's request 2026-12-19): only the store items that move – used (issued or consumed) in the
   * last p.days days (default 30) – whose free stock covers less than p.cover days (default 7) at that pace. Items nobody
   * uses are left out, whatever their balance. Most urgent first. Suggested: enough for p.ahead days (default 14).
   */
  suggest: function (session, p) {
    p = p || {};
    var days = Math.min(365, Math.max(7, Number(p.days) || 30)), cover = Math.max(1, Number(p.cover) || 7), ahead = Math.max(1, Number(p.ahead) || 14);
    var today = Util.today(), d = new Date(today + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - days);
    var from = d.toISOString().slice(0, 10);
    var used = {}, orders = {}, sent = {};
    Repo.all('Movements').forEach(function (m) {
      if ((m.kind !== 'ISSUE' && m.kind !== 'PROD_CONSUME') || m.status === 'deleted' || !(Number(m.qty) < 0)) return;
      var dt = String(m.date).slice(0, 10);
      if (dt <= from || dt > today) return;
      used[m.item_id] = Util.round((used[m.item_id] || 0) - Number(m.qty));
    });
    Repo.all('Orders').forEach(function (o) { if (o.sent_at && String(o.sent_at).slice(0, 10) > from) sent[o.order_id] = true; });
    Repo.all('OrderItems').forEach(function (x) {
      if (!x.item_id || !sent[x.order_id] || x.status === 'removed') return;
      (orders[x.item_id] = orders[x.item_id] || {})[x.order_id] = true;
    });
    // the depts: how many of their requests in the period got the item (something of it was issued to them)
    var depts = {}, reqIn = {};
    Repo.all('Requests').forEach(function (r) { var dt = String(r.date).slice(0, 10); if (dt > from && dt <= today) reqIn[r.request_id] = true; });
    Repo.all('RequestLines').forEach(function (x) {
      if (!x.item_id || !reqIn[x.request_id] || !(Number(x.issued_qty) > 0)) return;
      (depts[x.item_id] = depts[x.item_id] || {})[x.request_id] = true;
    });
    var waiting = {};
    Repo.all('Shortfalls').forEach(function (sf) { if (sf.status === 'open') waiting[sf.item_id] = Util.round((waiting[sf.item_id] || 0) + Shortfalls.left(sf)); });
    var out = [];
    Object.keys(used).forEach(function (id) {
      var it = Repo.find('Items', 'item_id', id);
      if (!it || it.active !== true || Stores.of(it) === 'FINAL') return;
      var avg = used[id] / days;
      if (!(avg > 0)) return;
      var free = Math.max(0, Shop.available(id));
      var c = free / avg;
      if (c >= cover) return;
      out.push({ item_id: id, store: Stores.of(it), unit: it.unit, balance: Util.round(Shop.balance(id)), free: Util.round(free), used: used[id],
        daily: Util.round(avg), cover: Math.floor(c), orders: Object.keys(orders[id] || {}).length, dept_reqs: Object.keys(depts[id] || {}).length, waiting: waiting[id] || 0,
        suggest: Math.max(0, Math.ceil((avg * ahead - free) * 100) / 100) });
    });
    out.sort(function (a, b) { return a.cover - b.cover || b.used - a.used || b.orders - a.orders; });
    return { days: days, cover: cover, ahead: ahead, rows: out.slice(0, Number(p.limit) || 60) };
  },

  openCount: function () { return Repo.all('Shortfalls').filter(function (s) { return s.status === 'open'; }).length; },

  /** The next free number of a purchase brought to the shop: P-<order no.>, P2-<order no.>, … */
  childNo: function (parentNo) {
    var no, k = 1;
    do { no = 'P' + (k > 1 ? String(k) : '') + '-' + parentNo; k++; } while (Repo.find('Orders', 'order_no', no));
    return no;
  },

  /**
   * Purchasing bought (part of) a shortfall and brought it to the shop.
   * p: {shortfall_id, client_id, qty, unit (any unit of the item; default its stock unit), party_id (supplier), price (per that unit),
   *     doc_no (the supplier's invoice, optional), expiry (food), date}
   */
  buy: function (session, p) {
    var cid = Util.clean(p.client_id);
    Util.require(cid, 'client_id_required');
    var s0 = Repo.find('Shortfalls', 'shortfall_id', p.shortfall_id);
    Util.require(s0, 'not_found');
    // the same press arriving twice: what the first one did
    var again = Repo.find('Movements', 'client_id', cid + '-out');
    if (again) return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s0.shortfall_id)), duplicate: true, version: Version.get() };
    Util.require(s0.status === 'open', 'shortfall_closed', s0.status);
    var item = Repo.find('Items', 'item_id', s0.item_id);
    Util.require(item && item.active === true, 'item_inactive', s0.item_id);
    var unit = Util.clean(p.unit).toUpperCase() || String(item.unit).toUpperCase();
    var f = unit === String(item.unit).toUpperCase() ? 1 : Packs.factor(item, unit);
    Util.require(f, 'unit_not_defined', unit);
    var q = Util.num(p.qty);
    Util.require(q !== null && q > 0, 'qty_invalid');
    var base = Util.round(q * f);
    var o = Repo.find('Orders', 'order_id', s0.order_id);
    var date = Util.isDate(p.date) ? p.date : Util.today();
    var party = Repo.find('Parties', 'party_id', p.party_id);
    Util.require(party && party.kind === 'supplier', 'party_not_supplier');
    var price = Util.num(p.price);
    Util.require(price !== null && price >= 0, 'price_invalid');
    if (item.category === 'Food') Util.require(Util.isDate(p.expiry), 'expiry_required');
    var purpose = s0.request_id ? 'Shortage of dept request ' + s0.request_id + ' bought for the dept' : 'Shortage of shop order ' + s0.order_no + ' bought for the shop';
    // in from the supplier and out to the shop together: the stock does not change, nothing else can take it
    var saved = Movements.save(session, { movements: [
      { client_id: cid + '-in', kind: 'RECEIPT', date: date, party_id: party.party_id, item_id: item.item_id, qty: q, unit: unit,
        price: price, per: unit, amount: Util.round(q * price), doc_no: Util.clean(p.doc_no) || ('SF-' + s0.shortfall_id),
        location: 'Direct to shop', expiry: item.category === 'Food' ? p.expiry : (Util.isDate(p.expiry) ? p.expiry : ''), purpose: purpose },
      { client_id: cid + '-out', kind: 'ISSUE', date: date, party_id: s0.shop_party_id, item_id: item.item_id, qty: q, unit: unit, purpose: purpose }
    ] }, ['RECEIPT', 'ISSUE'], '_checked').saved;
    if (s0.request_id) return withLock(function () {
      // a dept's: in from the supplier and out to the dept, nothing else (the request itself does not change)
      var s = Repo.find('Shortfalls', 'shortfall_id', s0.shortfall_id), now = Util.nowIso();
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, { bought_qty: Util.round((Number(s.bought_qty) || 0) + base),
        buys: String(s.buys || '').split(' ').filter(String).concat([saved[1].movement_id]).join(' '), status: 'done', closed_at: now, closed_by: session.user_id });
      Shortfalls.closeTwins(session, s, 'done', now);
      Audit.log(session.user_id, 'shortfall_buy', 'Shortfalls', s.shortfall_id, null,
        { qty: base, supplier: party.party_id, price: price, unit: unit, request: s.request_id, movements: [saved[0].movement_id, saved[1].movement_id] });
      var req = Repo.find('Requests', 'request_id', s.request_id) || {};
      OrderNotify.send([req.requested_by], session, 'requests', ['وصلك ' + (item.name_ar || item.name), 'اشتراه م.المشتريات لطلبك ' + s.request_id],
        ['You got ' + item.name, 'Bought by purchasing for your request ' + s.request_id]);
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), version: Version.bump() };
    });
    return withLock(function () {
      var s = Repo.find('Shortfalls', 'shortfall_id', s0.shortfall_id);
      var now = Util.nowIso();
      var oid = Orders.newId(), no = Shortfalls.childNo(s.order_no);
      Repo.append('Orders', [{ order_id: oid, order_no: no, client_id: cid, shop_party_id: s.shop_party_id, status: 'delivered', order_date: date,
        delivery_date: date, note: 'Bought by purchasing: shortage of order ' + s.order_no, created_by: (o && o.created_by) || session.user_id,
        created_at: now, sent_at: now, decided_by: session.user_id, decided_at: now, reason: '', updated_at: now, kind: '', parent_id: s.order_id,
        delivered_at: now }]);
      Repo.append('OrderItems', [{ order_id: oid, line_no: 1, item_id: item.item_id, qty: base, unit: item.unit, approved_qty: base, status: '',
        received_qty: '', price: '', purchase: 'shortage', added_by: session.user_id }]);
      Repo.append('ShopOrderLines', [{ line_id: 'SL' + Util.pad(Settings.next('seq_shopline', 0), 6), order_id: oid, order_no: no,
        order_item_id: oid + '-1', shop_party_id: s.shop_party_id, item_id: item.item_id, qty: base, unit: item.unit, reserved_qty: 0,
        handed_qty: base, status: 'handed', reason: '', note: 'Shortage of order ' + s.order_no, created_at: now, updated_at: now,
        handed_by: session.user_id, handed_at: now, movement_ids: saved[1].movement_id, approved: true, direct: true }]);
      var bought = Util.round((Number(s.bought_qty) || 0) + base);
      var ch = { bought_qty: bought, buys: String(s.buys || '').split(' ').filter(String).concat([oid]).join(' ') };
      // the user (2026-12-19): the shop receives what was bought, less or more than it lacked; nothing follows from it
      ch.status = 'done'; ch.closed_at = now; ch.closed_by = session.user_id;
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, ch);
      Shortfalls.closeTwins(session, s, 'done', now);
      Audit.log(session.user_id, 'shortfall_buy', 'Shortfalls', s.shortfall_id, null,
        { qty: base, supplier: party.party_id, price: price, unit: unit, order: oid, movements: [saved[0].movement_id, saved[1].movement_id] });
      var after = Repo.find('Orders', 'order_id', oid);
      OrderNotify.send(OrderNotify.cashiers(after), session, 'orders', ['وصلت طلبيتك ' + no, 'سلّمها م.المشتريات مباشرة (نقص الطلبية ' + s.order_no + ') – استلمها'],
        ['Your order ' + no + ' arrived', 'Brought straight by purchasing (shortage of order ' + s.order_no + ') – receive it']);
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), order: Orders.view(after), version: Version.bump() };
    });
  },

  /** Purchasing: the store receives what is left today (bought into the store as usual). Closed, nothing else. p: {shortfall_id} */
  toStore: function (session, p) {
    return withLock(function () {
      var s = Repo.find('Shortfalls', 'shortfall_id', p.shortfall_id);
      Util.require(s, 'not_found');
      Util.require(s.status === 'open', 'shortfall_closed', s.status);
      var now = Util.nowIso();
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, { status: 'to_store', note: Util.clean(p.note), closed_at: now, closed_by: session.user_id });
      Shortfalls.closeTwins(session, s, 'to_store', now);
      Audit.log(session.user_id, 'shortfall_to_store', 'Shortfalls', s.shortfall_id, null, { left: Shortfalls.left(s) });
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), version: Version.bump() };
    });
  },

  /** Purchasing cannot find what is left of a shortfall. p: {shortfall_id, reason} */
  fail: function (session, p) {
    var reason = Util.clean(p.reason);
    Util.require(reason, 'reason_required');
    return withLock(function () {
      var s = Repo.find('Shortfalls', 'shortfall_id', p.shortfall_id);
      Util.require(s, 'not_found');
      Util.require(s.status === 'open', 'shortfall_closed', s.status);
      var now = Util.nowIso();
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, { status: 'failed', note: reason, closed_at: now, closed_by: session.user_id });
      Shortfalls.closeTwins(session, s, 'failed', now);
      Audit.log(session.user_id, 'shortfall_fail', 'Shortfalls', s.shortfall_id, null, { reason: reason, left: Shortfalls.left(s) });
      var o = Repo.find('Orders', 'order_id', s.order_id);
      var item = Repo.find('Items', 'item_id', s.item_id) || { name: s.item_id };
      if (s.request_id) { var rq = Repo.find('Requests', 'request_id', s.request_id) || {}; OrderNotify.send([rq.requested_by], session, 'requests',
        ['تعذّر توفير صنف من طلبك ' + s.request_id, (item.name_ar || item.name) + ': ' + reason], ['An item of your request ' + s.request_id + ' cannot be found', item.name + ': ' + reason]); }
      if (o) OrderNotify.send(OrderNotify.cashiers(o), session, 'orders',
        ['تعذّر توفير صنف من طلبيتك ' + o.order_no, (item.name_ar || item.name) + ': ' + reason],
        ['An item of your order ' + o.order_no + ' cannot be found', item.name + ': ' + reason]);
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), version: Version.bump() };
    });
  }
};
