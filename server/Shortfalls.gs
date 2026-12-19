/**
 * Shortfalls.gs – what the raw-material stores could not supply for an approved shop order stays with purchasing
 * until it is bought and brought to the shop, or purchasing says it cannot be found (the user's request 2026-12-19).
 *
 *   A store line (not a final product, not a special line) closed short – the storekeeper's «not available», or
 *   distribution closing what is left of an order – leaves its missing quantity here, for purchasing. The order
 *   itself goes on with what was handed (nothing waits for purchasing).
 *
 *   «Bought and delivered» (in part or all of it): the purchase comes in from the supplier (a RECEIPT, with its price,
 *   so the item's cost and last price know it) and goes out at once to the shop (an ISSUE), in one save – the stock
 *   is not touched. The goods go as a small order of their own, «P-<order no.>», already at the shop: the cashier
 *   receives it as any delivered order, and distribution invoices it as any order. What is left stays open.
 *   «Cannot be found»: closed with a reason; the shop's cashier is told.
 *
 * Status: open → done (all bought) | failed (cannot be found; what was bought before stays bought).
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

  /**
   * Moves `missing` of a store line to purchasing: the storekeeper's line keeps the rest (its qty goes down, purchase_qty
   * up), and the line's open shortfall grows (or one is opened). Returns the shortfall row, or null.
   */
  move: function (session, line, missing, reason, quiet) {
    var l = Repo.find('ShopOrderLines', 'line_id', line.line_id) || line;
    var x = Shortfalls.storeLine(l);
    missing = Util.round(Number(missing) || 0);
    if (!x || !(missing > 0)) return null;
    var now = Util.nowIso();
    var qty = Math.max(0, Util.round(Number(l.qty) - missing));
    var handed = Number(l.handed_qty) || 0;
    var ch = { qty: qty, purchase_qty: Util.round((Number(l.purchase_qty) || 0) + missing), reserved_qty: Math.min(Number(l.reserved_qty) || 0, Math.max(0, Util.round(qty - handed))), updated_at: now };
    // nothing left for the storekeeper: the line is closed (what was handed stays handed)
    if (LINE_OPEN.indexOf(l.status) >= 0 && qty - handed <= 1e-9) { ch.status = handed > 0 ? 'handed' : 'unavailable'; ch.reason = 'عند المشتريات'; }
    Repo.update('ShopOrderLines', 'line_id', l.line_id, ch);
    var cur = Repo.all('Shortfalls').filter(function (s) { return s.line_id === l.line_id && s.status === 'open'; })[0];
    var row;
    if (cur) {
      Repo.update('Shortfalls', 'shortfall_id', cur.shortfall_id, { qty: Util.round(Number(cur.qty) + missing) });
      row = Repo.find('Shortfalls', 'shortfall_id', cur.shortfall_id);
    } else {
      row = { shortfall_id: 'SF' + Util.pad(Settings.next('seq_shortfall', 0), 6), order_id: x.order.order_id, order_no: x.order.order_no,
        line_id: l.line_id, shop_party_id: x.order.shop_party_id, item_id: x.item.item_id, unit: x.item.unit, qty: missing, bought_qty: 0,
        status: 'open', reason: Util.clean(reason), created_at: now, created_by: session ? session.user_id : '',
        closed_at: '', closed_by: '', buys: '', note: '' };
      Repo.append('Shortfalls', [row]);
    }
    Audit.log(session ? session.user_id : '', 'shortfall_move', 'Shortfalls', row.shortfall_id, null, { line: l.line_id, qty: missing, reason: reason || '' });
    if (!quiet) Shortfalls.tell(session, x.order, [{ item: x.item, qty: missing }]);
    return row;
  },

  tell: function (session, o, list) {
    if (!list.length) return;
    var shop = OrderNotify.shopName(o);
    OrderNotify.send(Push.usersWith('shortfall.buy'), session, 'shoporders',
      ['نقص للشراء ' + o.order_no, shop + ': ' + list.map(function (x) { return (x.item.name_ar || x.item.name) + ' ' + x.qty + ' ' + x.item.unit; }).join('، ')],
      ['Shortage to buy ' + o.order_no, shop + ': ' + list.map(function (x) { return x.item.name + ' ' + x.qty + ' ' + x.item.unit; }).join(', ')]);
  },

  /**
   * An order just approved (or changed): what its store lines lack beyond the free stock goes to purchasing at once
   * (the user's decision 2026-12-19: purchasing does not wait for the storekeeper). Older orders keep their stock.
   */
  split: function (session, orderId) {
    var o = Repo.find('Orders', 'order_id', orderId);
    if (!o || o.status !== 'approved' || o.made_at) return;
    var told = [];
    Repo.all('ShopOrderLines').filter(function (l) { return l.order_id === orderId && LINE_OPEN.indexOf(l.status) >= 0 && Shop.approved(l); })
      .forEach(function (l) {
        var miss = Shop.shortage(l);
        if (!(miss > 0) || !Shortfalls.storeLine(l)) return;
        if (Shortfalls.move(session, l, miss, 'الرصيد لا يكفي عند الاعتماد', true)) told.push({ item: Repo.find('Items', 'item_id', l.item_id), qty: miss });
      });
    Shortfalls.tell(session, o, told);
  },

  /** A store line closed short later (the storekeeper's «cannot supply», distribution closing the rest): what is missing goes on. */
  fromLine: function (session, line, reason) {
    var l = Repo.find('ShopOrderLines', 'line_id', line.line_id) || line;
    return Shortfalls.move(session, l, Util.round(Number(l.qty) - (Number(l.handed_qty) || 0)), reason || l.reason);
  },

  /**
   * Distribution lowers a line part of which is with purchasing: that part goes down first (what is not bought yet).
   * Returns how much of `cut` it took.
   */
  lower: function (session, line, cut) {
    var s = Repo.all('Shortfalls').filter(function (x) { return x.line_id === line.line_id && x.status === 'open'; })[0];
    if (!s) return 0;
    var take = Math.min(Util.round(cut), Shortfalls.left(s), Number(line.purchase_qty) || 0);
    if (!(take > 0)) return 0;
    var q = Util.round(Number(s.qty) - take), now = Util.nowIso();
    var ch = { qty: q };
    if (q - (Number(s.bought_qty) || 0) <= 1e-9) { ch.status = (Number(s.bought_qty) || 0) > 0 ? 'done' : 'cancelled'; ch.closed_at = now; ch.closed_by = session.user_id; ch.note = 'خفّضه التوزيع'; }
    Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, ch);
    Repo.update('ShopOrderLines', 'line_id', line.line_id, { purchase_qty: Util.round((Number(line.purchase_qty) || 0) - take), updated_at: now });
    Audit.log(session.user_id, 'shortfall_lowered', 'Shortfalls', s.shortfall_id, null, { qty: take });
    return take;
  },

  left: function (s) { return Math.max(0, Util.round(Number(s.qty) - (Number(s.bought_qty) || 0))); },

  view: function (s) {
    var item = Repo.find('Items', 'item_id', s.item_id) || {};
    var out = {};
    Object.keys(s).forEach(function (k) { out[k] = s[k]; });
    out.qty = Number(s.qty) || 0;
    out.bought_qty = Number(s.bought_qty) || 0;
    out.left = Shortfalls.left(s);
    out.store = Stores.of(item);
    out.category = item.category || '';
    out.buys = String(s.buys || '').split(' ').filter(String).map(function (id) {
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
        daily: Util.round(avg), cover: Math.floor(c), orders: Object.keys(orders[id] || {}).length, waiting: waiting[id] || 0,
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
    Util.require(base <= Shortfalls.left(s0) + 1e-6, 'qty_too_much', Shortfalls.left(s0));
    var fromStock = p.source === 'stock';
    var o = Repo.find('Orders', 'order_id', s0.order_id);
    var date = Util.isDate(p.date) ? p.date : Util.today();
    var out = { client_id: cid + '-out', kind: 'ISSUE', date: date, party_id: s0.shop_party_id, item_id: item.item_id, qty: q, unit: unit,
      purpose: 'Shortage of shop order ' + s0.order_no + (fromStock ? ' supplied from stock' : ' bought for the shop') };
    var party = null, price = null, saved;
    if (fromStock) {
      // bought earlier into the store (an LPO, a receipt): handed from the free stock (not what older orders wait for)
      Util.require(base <= Shop.available(item.item_id) + 1e-6, 'stock_short', Math.max(0, Shop.available(item.item_id)));
      saved = [{ movement_id: '' }].concat(Movements.save(session, { movements: [out] }, ['ISSUE'], '_checked').saved);
    } else {
      party = Repo.find('Parties', 'party_id', p.party_id);
      Util.require(party && party.kind === 'supplier', 'party_not_supplier');
      price = Util.num(p.price);
      Util.require(price !== null && price >= 0, 'price_invalid');
      if (item.category === 'Food') Util.require(Util.isDate(p.expiry), 'expiry_required');
      // in from the supplier and out to the shop together: the stock does not change, nothing else can take it
      saved = Movements.save(session, { movements: [
        { client_id: cid + '-in', kind: 'RECEIPT', date: date, party_id: party.party_id, item_id: item.item_id, qty: q, unit: unit,
          price: price, per: unit, amount: Util.round(q * price), doc_no: Util.clean(p.doc_no) || ('SF-' + s0.shortfall_id),
          location: 'Direct to shop', expiry: item.category === 'Food' ? p.expiry : (Util.isDate(p.expiry) ? p.expiry : ''), purpose: out.purpose },
        out
      ] }, ['RECEIPT', 'ISSUE'], '_checked').saved;
    }
    return withLock(function () {
      var s = Repo.find('Shortfalls', 'shortfall_id', s0.shortfall_id);
      var now = Util.nowIso();
      var oid = Orders.newId(), no = Shortfalls.childNo(s.order_no);
      Repo.append('Orders', [{ order_id: oid, order_no: no, client_id: cid, shop_party_id: s.shop_party_id, status: 'delivered', order_date: date,
        delivery_date: date, note: (fromStock ? 'From stock, by purchasing' : 'Bought by purchasing') + ': shortage of order ' + s.order_no, created_by: (o && o.created_by) || session.user_id,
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
      if (bought >= Number(s.qty) - 1e-6) { ch.status = 'done'; ch.closed_at = now; ch.closed_by = session.user_id; }
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, ch);
      Audit.log(session.user_id, 'shortfall_buy', 'Shortfalls', s.shortfall_id, null,
        { qty: base, source: fromStock ? 'stock' : 'bought', supplier: party ? party.party_id : '', price: price, unit: unit, order: oid, movements: [saved[0].movement_id, saved[1].movement_id] });
      var after = Repo.find('Orders', 'order_id', oid);
      OrderNotify.send(OrderNotify.cashiers(after), session, 'orders', ['وصلت طلبيتك ' + no, 'سلّمها م.المشتريات مباشرة (نقص الطلبية ' + s.order_no + ') – استلمها'],
        ['Your order ' + no + ' arrived', 'Brought straight by purchasing (shortage of order ' + s.order_no + ') – receive it']);
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), order: Orders.view(after), version: Version.bump() };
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
      Audit.log(session.user_id, 'shortfall_fail', 'Shortfalls', s.shortfall_id, null, { reason: reason, left: Shortfalls.left(s) });
      var o = Repo.find('Orders', 'order_id', s.order_id);
      var item = Repo.find('Items', 'item_id', s.item_id) || { name: s.item_id };
      if (o) OrderNotify.send(OrderNotify.cashiers(o), session, 'orders',
        ['تعذّر توفير صنف من طلبيتك ' + o.order_no, (item.name_ar || item.name) + ': ' + reason],
        ['An item of your order ' + o.order_no + ' cannot be found', item.name + ': ' + reason]);
      return { shortfall: Shortfalls.view(Repo.find('Shortfalls', 'shortfall_id', s.shortfall_id)), version: Version.bump() };
    });
  }
};
