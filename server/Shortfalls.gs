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
  /** The missing part of a store line that was just closed short. Nothing when it is not a store item or nothing is missing. */
  fromLine: function (session, line, reason) {
    var l = Repo.find('ShopOrderLines', 'line_id', line.line_id) || line;
    if (l.description || !l.item_id) return null;
    var item = Repo.find('Items', 'item_id', l.item_id);
    if (!item || Stores.of(item) === 'FINAL') return null;
    var o = Repo.find('Orders', 'order_id', l.order_id);
    if (!o || o.made_at) return null;
    var missing = Util.round(Number(l.qty) - (Number(l.handed_qty) || 0));
    if (!(missing > 0)) return null;
    if (Repo.find('Shortfalls', 'line_id', l.line_id)) return null;
    var now = Util.nowIso();
    var row = { shortfall_id: 'SF' + Util.pad(Settings.next('seq_shortfall', 0), 6), order_id: o.order_id, order_no: o.order_no,
      line_id: l.line_id, shop_party_id: o.shop_party_id, item_id: item.item_id, unit: item.unit, qty: missing, bought_qty: 0,
      status: 'open', reason: Util.clean(reason || l.reason), created_at: now, created_by: session ? session.user_id : '',
      closed_at: '', closed_by: '', buys: '', note: '' };
    Repo.append('Shortfalls', [row]);
    var shop = OrderNotify.shopName(o);
    OrderNotify.send(Push.usersWith('shortfall.buy'), session, 'shoporders',
      ['نقص للشراء ' + o.order_no, (item.name_ar || item.name) + ' ' + missing + ' ' + item.unit + ' – ' + shop],
      ['Shortage to buy ' + o.order_no, item.name + ' ' + missing + ' ' + item.unit + ' – ' + shop]);
    return row;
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

  /** Purchasing: p.status 'open' (default) | 'closed' (the last 300). */
  list: function (session, p) {
    p = p || {};
    var closed = p.status === 'closed';
    var rows = Repo.all('Shortfalls').filter(function (s) { return closed ? s.status !== 'open' : s.status === 'open'; });
    rows.sort(function (a, b) { return closed ? String(b.closed_at).localeCompare(String(a.closed_at)) : String(a.created_at).localeCompare(String(b.created_at)); });
    return rows.slice(0, closed ? 300 : 1000).map(Shortfalls.view);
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
    var party = Repo.find('Parties', 'party_id', p.party_id);
    Util.require(party && party.kind === 'supplier', 'party_not_supplier');
    var price = Util.num(p.price);
    Util.require(price !== null && price >= 0, 'price_invalid');
    if (item.category === 'Food') Util.require(Util.isDate(p.expiry), 'expiry_required');
    var o = Repo.find('Orders', 'order_id', s0.order_id);
    var date = Util.isDate(p.date) ? p.date : Util.today();
    var purpose = 'Shortage of shop order ' + s0.order_no + ' bought for the shop';
    // in from the supplier and out to the shop together: the stock does not change, nothing else can take it
    var saved = Movements.save(session, { movements: [
      { client_id: cid + '-in', kind: 'RECEIPT', date: date, party_id: party.party_id, item_id: item.item_id, qty: q, unit: unit,
        price: price, per: unit, amount: Util.round(q * price), doc_no: Util.clean(p.doc_no) || ('SF-' + s0.shortfall_id),
        location: 'Direct to shop', expiry: item.category === 'Food' ? p.expiry : (Util.isDate(p.expiry) ? p.expiry : ''), purpose: purpose },
      { client_id: cid + '-out', kind: 'ISSUE', date: date, party_id: s0.shop_party_id, item_id: item.item_id, qty: q, unit: unit, purpose: purpose }
    ] }, ['RECEIPT', 'ISSUE'], '_checked').saved;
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
      if (bought >= Number(s.qty) - 1e-6) { ch.status = 'done'; ch.closed_at = now; ch.closed_by = session.user_id; }
      Repo.update('Shortfalls', 'shortfall_id', s.shortfall_id, ch);
      Audit.log(session.user_id, 'shortfall_buy', 'Shortfalls', s.shortfall_id, null,
        { qty: base, supplier: party.party_id, price: price, unit: unit, order: oid, movements: [saved[0].movement_id, saved[1].movement_id] });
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
