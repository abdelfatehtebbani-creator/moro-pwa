/**
 * Orders.gs – shop orders made in MORO (stage 1 of bringing Masar's order cycle into MORO).
 *
 *   The cashier of a shop (Users.shop) writes the order (draft) and sends it. It is for the next day.
 *   The distribution manager approves the quantities (may change or remove lines) or rejects the order.
 *   On approval each line becomes a ShopOrderLines row, the same lines the shop orders screen already
 *   works with: a final product goes to the department that makes it (Items.dept), other items to the
 *   storekeeper of their store. Each line is handed to distribution (an ISSUE to the shop) or marked
 *   "cannot be supplied" with a reason; the order is ready for distribution when all its lines are done.
 *
 * No prices anywhere in an order. Nothing is deleted: a draft is cancelled, an order is rejected.
 * Order status: draft → sent → approved (→ ready, worked out from its lines) | rejected | cancelled.
 */
var ORDER_STATUSES = ['draft', 'sent', 'approved', 'rejected', 'cancelled'];
// a special order (Orders.kind): the customer's date, time and place, and lines described by the cashier
// (OrderItems.description, with a price and photos) that the production manager sends to a department
var PLACES = ['shop', 'customer'];
var PURCHASE = 'PURCHASE';
var DIFF_DECISIONS = ['returned', 'lost'];

var Orders = {
  /** The shop of a cashier (the session's user row); a branch manager: one of their branches, chosen in p.shop. */
  shopOf: function (session, p) {
    var u = Repo.find('Users', 'user_id', session.user_id);
    var own = u ? String(u.shop || '') : '';
    var want = p && p.shop ? String(p.shop) : '';
    if (!own && want && session.role === 'branch_manager' && Branches.of(session).indexOf(want) >= 0) return want;
    return own;
  },

  /** Next day of a date (YYYY-MM-DD): a normal order is delivered the day after it is sent. */
  /** The hour the working day starts (Settings day_start_hour, 0-12; 5 when not set): before it, a time belongs
   *  to the day before (a shift opened at 01:00 is the night of the day before). */
  dayStartHour: function () {
    var v = Settings.get('day_start_hour', '');
    var n = v === '' || v === null || v === undefined ? 5 : Number(v);
    return isNaN(n) ? 5 : Math.max(0, Math.min(12, Math.round(n)));
  },

  /** The working day of a local time (YYYY-MM-DDTHH:mm…): its date, or the day before when it is before the day starts. */
  dayOfTime: function (iso) {
    var d = String(iso || '').slice(0, 10), hr = Number(String(iso || '').slice(11, 13));
    if (!d) return '';
    if (!isNaN(hr) && hr < Orders.dayStartHour()) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); }
    return d;
  },

  /** The cashier's working day: the working day their open shift in the shop began (a shop that closes after
   *  midnight, or opens its shift after midnight, still orders for the next morning), else the working day of now.
   *  A shift left open more than a day is not used. */
  workDay: function (session, shop) {
    var today = Orders.dayOfTime(Util.nowIso());
    var open = Repo.all('Shifts').filter(function (s) { return s.user_id === session.user_id && s.shop_party_id === shop && !s.closed_at; }).pop();
    var d = open ? Orders.dayOfTime(open.opened_at) : '';
    var yesterday = new Date(today + 'T00:00:00Z'); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    return d && (d === today || d === yesterday.toISOString().slice(0, 10)) ? d : today;
  },

  nextDay: function (iso) {
    var d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  },

  /** Lines of an order (OrderItems), and how each stands in the shop order lines once approved. */
  view: function (o) {
    var items = Repo.groupBy('OrderItems', 'order_id')[o.order_id] || [];
    var shop = {};
    (Repo.groupBy('ShopOrderLines', 'order_id')[o.order_id] || []).forEach(function (l) { shop[l.order_item_id] = l; });
    var lines = items.map(function (x) {
      var s = shop[o.order_id + '-' + x.line_no];
      var direct = !!(s && s.direct === true);
      return { line_no: Number(x.line_no), item_id: x.item_id, qty: Number(x.qty), unit: x.unit, approved_qty: x.approved_qty === '' ? '' : Number(x.approved_qty),
        status: s ? s.status : x.status, handed_qty: s ? Util.round((Number(s.handed_qty) || 0) - (Number(s.returned_qty) || 0)) : 0,
        issued_qty: s ? Number(s.handed_qty) || 0 : 0, target_qty: s ? Number(s.qty) : '', reason: s ? s.reason : '',
        received_qty: x.received_qty === '' || x.received_qty === undefined ? '' : Number(x.received_qty), short_reason: x.short_reason || '', short_note: x.short_note || '',
        short_decision: x.short_decision || '', description: x.description || '', price: x.price === '' || x.price === undefined ? '' : Number(x.price),
        dept: x.dept || '', photos: String(x.photos || '').split(' ').filter(String), purchase: x.purchase || '', direct: direct, added_by: x.added_by || '',
        show_unit: x.show_unit || '' };
    });
    var out = {};
    Object.keys(o).forEach(function (k) { out[k] = o[k]; });
    // who wrote the order (the cashier): shown with the shop and the order number
    var by = o.created_by ? Repo.find('Users', 'user_id', o.created_by) : null;
    out.created_by_name = by ? (by.display_name || by.username) : '';
    // the orders merged into this one: their numbers and who sent them stay shown
    // (an order merged into one that was merged in turn: all of them)
    var merged = [], seen = {};
    (function into(no, depth) {
      if (depth > 20) return;
      (Repo.groupBy('Orders', 'reason')[no] || []).forEach(function (m) {
        if (m.status !== 'merged' || seen[m.order_no]) return;
        seen[m.order_no] = true;
        var u = m.created_by ? Repo.find('Users', 'user_id', m.created_by) : null;
        merged.push({ order_no: m.order_no, by: u ? (u.display_name || u.username) : '', sent_at: m.sent_at || '' });
        into(m.order_no, depth + 1);
      });
    })(o.order_no, 0);
    out.merged_from = merged;
    out.lines = lines;
    // approved and every line handed or not available: ready for distribution
    if (o.status === 'approved' && lines.length && lines.every(function (l) { return l.status !== 'open' && l.status !== 'partial'; })) out.status = 'ready';
    return out;
  },

  /**
   * The orders of every shop for one delivery day (p.date, default today), added up item by item:
   * requested, approved, issued by the departments and stores, loaded (net), received at the shops – and per shop.
   * Drafts, cancelled, rejected and merged orders are left out.
   */
  daySum: function (session, p) {
    var date = /^\d{4}-\d{2}-\d{2}$/.test(String((p || {}).date || '')) ? String(p.date) : Util.today();
    var skip = { draft: 1, cancelled: 1, rejected: 1, merged: 1 };
    var rows = {}, orders = 0, shops = {};
    var n = function (v) { return v === '' || v === undefined || v === null ? 0 : Number(v) || 0; };
    Repo.all('Orders').forEach(function (o) {
      if (String(o.delivery_date).slice(0, 10) !== date || skip[o.status]) return;
      var v = Orders.view(o);
      orders++; shops[o.shop_party_id] = true;
      v.lines.forEach(function (l) {
        var key = l.item_id || ('~' + (l.description || '') + '|' + l.unit);
        var r = rows[key] = rows[key] || { item_id: l.item_id, description: l.item_id ? '' : l.description, unit: l.unit,
          qty: 0, approved: 0, issued: 0, loaded: 0, received: 0, shops: {} };
        var s = r.shops[o.shop_party_id] = r.shops[o.shop_party_id] || { shop: o.shop_party_id, orders: [], qty: 0, approved: 0, issued: 0, loaded: 0, received: 0 };
        if (s.orders.indexOf(o.order_no) < 0) s.orders.push(o.order_no);
        var add = { qty: n(l.qty), approved: l.approved_qty === '' ? 0 : n(l.approved_qty), issued: n(l.issued_qty), loaded: n(l.handed_qty), received: n(l.received_qty) };
        Object.keys(add).forEach(function (k) { r[k] = Util.round(r[k] + add[k]); s[k] = Util.round(s[k] + add[k]); });
      });
    });
    return { date: date, orders: orders, shops: Object.keys(shops).length,
      rows: Object.keys(rows).map(function (k) { var r = rows[k]; r.shops = Object.keys(r.shops).map(function (s) { return r.shops[s]; }); return r; }) };
  },

  /** A new order number (inside the lock): the next of the counter, never one an order already has. */
  newId: function () {
    var id;
    do { id = 'O' + Util.pad(Settings.next('seq_order', 0), 5); } while (Repo.find('Orders', 'order_id', id) || Repo.find('Orders', 'order_no', id));
    return id;
  },

  /** Cashier: their shop's orders; distribution (and admin): every shop's. p.status filters. */
  list: function (session, p) {
    p = p || {};
    var all = Perm.has(session, 'orders.approve') || Perm.has(session, 'orders.route');
    var specialOnly = !Perm.has(session, 'orders.approve') && Perm.has(session, 'orders.route');
    var shop = Orders.shopOf(session, p);
    return Repo.all('Orders').filter(function (o) {
      if (specialOnly && o.kind !== 'special') return false;
      // a draft is the shop's (its cashier, assistant or manager review it, change it and send it), never distribution's
      if (o.status === 'draft' && !(shop && o.shop_party_id === shop) && o.created_by !== session.user_id) return false;
      if (!all && (!shop || o.shop_party_id !== shop)) return false;
      return !p.status || o.status === p.status || (p.status === 'ready' && o.status === 'approved');
    }).reverse().map(Orders.view).filter(function (o) { return !p.status || o.status === p.status; }).slice(0, Number(p.limit) || 200);
  },

  /**
   * Cashier: writes a draft or changes it. p: {order_id?, client_id, note, lines: [{item_id, qty}], send}.
   * Every active item may be ordered; availability is only shown to the cashier, it does not stop the order.
   */
  save: function (session, p) {
    var shop = Orders.shopOf(session, p);
    Util.require(shop, 'cashier_no_shop');
    // writing a draft is not sending it: sending needs its own tick (a shop's assistant saves drafts only)
    Util.require(p.send !== true || Perm.has(session, 'orders.send'), 'forbidden');
    var lines = (p.lines || []).filter(function (l) { return Util.num(l.qty) > 0; });
    Util.require(lines.length, 'nothing_to_save');
    var special = p.kind === 'special';
    var sp = {};
    if (special) {
      sp = { customer_name: Util.clean(p.customer_name), customer_phone: Util.clean(p.customer_phone), delivery_date: Util.clean(p.delivery_date),
        delivery_time: Util.clean(p.delivery_time), place: PLACES.indexOf(p.place) >= 0 ? p.place : '', address: Util.clean(p.address) };
      Util.require(sp.customer_name, 'customer_required');
      Util.require(/^\d{4}-\d{2}-\d{2}$/.test(sp.delivery_date) && sp.delivery_date >= Util.today(), 'delivery_date_invalid');
      Util.require(/^\d{2}:\d{2}$/.test(sp.delivery_time), 'delivery_time_required');
      Util.require(sp.place, 'place_required');
      Util.require(sp.place === 'shop' || (sp.address && sp.customer_phone), 'address_required');
    }
    lines.forEach(function (l) {
      if (l.item_id) return;
      Util.require(special, 'item_unknown', '');
      Util.require(Util.clean(l.description), 'description_required');
      var pr = Util.num(l.price);
      Util.require(pr !== null && pr >= 0, 'price_required', Util.clean(l.description));
      Util.require((l.photos || []).length + (l.photo_ids || []).length <= 3, 'photo_invalid');
    });
    return withLock(function () {
      var cur = p.order_id ? Repo.find('Orders', 'order_id', p.order_id) : null;
      if (!cur && p.client_id) cur = Repo.find('Orders', 'client_id', p.client_id);
      if (cur) {
        Util.require(cur.shop_party_id === shop, 'forbidden', 'own_only');
        // a sent order is no longer the cashier's to change
        if (cur.status !== 'draft') return { order: Orders.view(cur), duplicate: true, version: Version.get() };
      }
      // a normal order is for the day after the cashier's shift began (not after the send: a shop may send after midnight)
      var now = Util.nowIso(), today = special ? Util.today() : Orders.workDay(session, shop);
      var id = cur ? cur.order_id : Orders.newId();
      // photos kept from the draft are this order's own; new ones are saved now
      var own = {};
      Repo.all('OrderItems').forEach(function (x) { if (x.order_id === id) String(x.photos || '').split(' ').filter(String).forEach(function (ph) { own[ph] = true; }); });
      var rows = lines.map(function (l, i) {
        if (!l.item_id) {
          var keep = (l.photo_ids || []).filter(function (ph) { return own[ph]; });
          return { order_id: id, line_no: i + 1, item_id: '', qty: Util.round(Util.num(l.qty)), unit: Util.clean(l.unit).toUpperCase() || 'PC', approved_qty: '',
            status: 'open', description: Util.clean(l.description), price: Util.round(Util.num(l.price)), dept: '',
            photos: keep.concat(Photos.add(session, id, l.photos)).join(' ') };
        }
        var item = Repo.find('Items', 'item_id', l.item_id);
        Util.require(item && item.active === true, 'item_unknown', l.item_id);
        return { order_id: id, line_no: i + 1, item_id: item.item_id, qty: Util.round(Util.num(l.qty)), unit: item.unit, approved_qty: '', status: 'open' };
      });
      var send = p.send === true;
      var row = { shop_party_id: shop, status: send ? 'sent' : 'draft', order_date: today, delivery_date: special ? sp.delivery_date : Orders.nextDay(today),
        note: Util.clean(p.note), sent_at: send ? now : '', updated_at: now, kind: special ? 'special' : '',
        customer_name: sp.customer_name || '', customer_phone: sp.customer_phone || '', delivery_time: sp.delivery_time || '', place: sp.place || '', address: sp.address || '' };
      if (cur) {
        Repo.update('Orders', 'order_id', id, row);
        Repo.replaceAll('OrderItems', Repo.all('OrderItems').filter(function (x) { return x.order_id !== id; }).concat(rows));
      } else {
        row.order_id = id; row.order_no = id; row.client_id = Util.clean(p.client_id); row.created_by = session.user_id; row.created_at = now;
        row.decided_by = ''; row.decided_at = ''; row.reason = '';
        Repo.append('Orders', [row]);
        Repo.append('OrderItems', rows);
      }
      Audit.log(session.user_id, send ? 'order_send' : 'order_save', 'Orders', id, null, { lines: rows.length });
      // the lines a branch makes (Salwa) go straight to that branch, in an order of their own
      if (send && !special) Orders.splitBranch(session, id);
      var sentNow = Repo.find('Orders', 'order_id', id);
      if (send && sentNow.status === 'sent') OrderNotify.sent(sentNow, session);
      return { order: Orders.view(Repo.find('Orders', 'order_id', id)), version: Version.bump() };
    });
  },

  /**
   * A sent order (inside the lock): the lines of products made in a branch (a department working in a shop, Salwa)
   * go to that branch in an order of their own (No. S-1045), approved at once – the branch prepares it and sends
   * it with a driver, without distribution. An order made of such lines only is that branch's order itself.
   */
  splitBranch: function (session, id) {
    var o = Repo.find('Orders', 'order_id', id);
    var items = Repo.all('OrderItems').filter(function (x) { return x.order_id === id; });
    var at = {}, places = [];
    items.forEach(function (x) {
      var it = x.item_id ? Repo.find('Items', 'item_id', x.item_id) : null;
      var d = it && it.dept ? Repo.find('Parties', 'party_id', it.dept) : null;
      var s = d && d.at_shop && d.active === true ? String(d.at_shop) : '';
      // the shop where the department works (Salwa) ordering its products: an order like any other, through distribution
      if (s === String(o.shop_party_id)) s = '';
      if (!at[s]) { at[s] = []; if (s) places.push(s); }
      at[s].push(x);
    });
    if (!places.length) return [];
    var made = [], keep = at[''] || [], moved = [], now = Util.nowIso();
    places.forEach(function (s, k) {
      if (!keep.length && k === 0) {
        // nothing of it is made at the factory: the order is the branch's own
        Repo.update('Orders', 'order_id', id, { made_at: s, order_no: 'S-' + String(o.order_no), updated_at: now });
        keep = at[s];
        made.push(id);
        return;
      }
      var cid = Orders.newId();
      var no = 'S' + (made.length && places.length > 1 ? String(k + 1) : '') + '-' + o.order_no;
      Repo.append('Orders', [{ order_id: cid, order_no: no, client_id: '', shop_party_id: o.shop_party_id, status: 'sent', order_date: o.order_date,
        delivery_date: o.delivery_date, note: o.note, created_by: o.created_by, created_at: o.created_at, sent_at: o.sent_at, decided_by: '', decided_at: '',
        reason: '', updated_at: now, kind: '', made_at: s, parent_id: id }]);
      at[s].forEach(function (x, i) { moved.push(Object.assign({}, x, { order_id: cid, line_no: i + 1 })); });
      made.push(cid);
    });
    if (moved.length) {
      var rest = keep.map(function (x, i) { return Object.assign({}, x, { line_no: i + 1 }); });
      Repo.replaceAll('OrderItems', Repo.all('OrderItems').filter(function (x) { return x.order_id !== id; }).concat(rest).concat(moved));
    }
    made.forEach(function (bid) {
      var b = Repo.find('Orders', 'order_id', bid);
      Audit.log(session.user_id, 'order_branch', 'Orders', bid, null, { made_at: b.made_at, from: id });
      Orders.decide(session, b, [], {});
    });
    return made;
  },

  /** Cashier: cancels a draft (a sent order is decided by distribution). */
  cancel: function (session, p) {
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o && o.status === 'draft' && o.shop_party_id === Orders.shopOf(session, p), 'not_found');
      Repo.update('Orders', 'order_id', o.order_id, { status: 'cancelled', updated_at: Util.nowIso() });
      Audit.log(session.user_id, 'order_cancel', 'Orders', o.order_id, null, null);
      return { order_id: o.order_id, version: Version.bump() };
    });
  },

  /**
   * Distribution: approves a sent order, with the quantities to make (p.lines [{line_no, qty}]; 0 = removed;
   * a line not given keeps its quantity). The lines go to the shop order lines (departments and stores).
   */
  approve: function (session, p) {
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o, 'not_found');
      Util.require(o.status === 'sent', 'order_decided', o.status);
      Util.require(o.kind !== 'special', 'special_needs_route');
      var depts = Orders.addBeforeApproval(session, o, p.add);
      Orders.decide(session, o, p.lines, depts);
      // what the stock cannot give is copied to purchasing at once (store items); the storekeeper's lines do not change
      Shortfalls.split(session, o.order_id);
      Shop.autoHand(session, o.order_id);
      return { order: Orders.view(Repo.find('Orders', 'order_id', o.order_id)), version: Version.bump() };
    });
  },

  /**
   * Distribution: two normal orders of one shop for the same day, both sent and not yet approved, become one
   * (one preparation, one trip stop, one invoice). p: {order_id (kept), from_id (merged into it)}.
   * The same item adds up on one line; the other lines follow. The merged order stays, marked "merged".
   */
  merge: function (session, p) {
    return withLock(function () {
      var a = Repo.find('Orders', 'order_id', p.order_id), b = Repo.find('Orders', 'order_id', p.from_id);
      Util.require(a && b && a.order_id !== b.order_id, 'not_found');
      [a, b].forEach(function (o) {
        Util.require(o.status === 'sent', 'order_decided', o.order_no);
        Util.require(o.kind !== 'special' && !o.made_at, 'merge_invalid', o.order_no);
      });
      Util.require(a.shop_party_id === b.shop_party_id && String(a.delivery_date) === String(b.delivery_date), 'merge_invalid');
      var mine = Repo.all('OrderItems').filter(function (x) { return x.order_id === a.order_id; });
      var next = mine.reduce(function (n, x) { return Math.max(n, Number(x.line_no) || 0); }, 0);
      var added = [], summed = 0;
      Repo.all('OrderItems').filter(function (x) { return x.order_id === b.order_id; }).forEach(function (x) {
        var same = x.item_id ? mine.filter(function (y) { return y.item_id === x.item_id && y.unit === x.unit; })[0] : null;
        if (same) {
          same.qty = Util.round(Number(same.qty) + Number(x.qty));
          Repo.updateWhere('OrderItems', function (r) { return r.order_id === a.order_id && Number(r.line_no) === Number(same.line_no); }, { qty: same.qty });
          summed++;
          return;
        }
        var row = Object.assign({}, x, { order_id: a.order_id, line_no: ++next });
        mine.push(row); added.push(row);
      });
      if (added.length) Repo.append('OrderItems', added);
      var now = Util.nowIso();
      var note = [a.note, b.note].map(function (n) { return Util.clean(n); }).filter(String).join(' | ');
      Repo.update('Orders', 'order_id', a.order_id, { note: note, updated_at: now });
      Repo.update('Orders', 'order_id', b.order_id, { status: 'merged', reason: a.order_no, decided_by: session.user_id, decided_at: now, updated_at: now });
      Audit.log(session.user_id, 'order_merge', 'Orders', a.order_id, null, { from: b.order_id, added: added.length, summed: summed });
      return { order: Orders.view(Repo.find('Orders', 'order_id', a.order_id)), version: Version.bump() };
    });
  },

  /**
   * Production manager: a special order is approved by sending each described line to the department
   * that makes it, or to purchasing (bought ready-made). p: {order_id, lines: [{line_no, dept, qty?}]}.
   */
  route: function (session, p) {
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o, 'not_found');
      Util.require(o.kind === 'special', 'not_found');
      Util.require(o.status === 'sent', 'order_decided', o.status);
      var depts = {};
      (p.lines || []).forEach(function (x) { if (x.dept) depts[Number(x.line_no)] = String(x.dept); });
      Repo.all('OrderItems').forEach(function (x) {
        if (x.order_id !== o.order_id || x.item_id) return;
        var d = depts[Number(x.line_no)];
        var party = d && d !== PURCHASE ? Repo.find('Parties', 'party_id', d) : null;
        Util.require(d === PURCHASE || (party && party.active === true && party.kind === 'section'), 'dept_required', x.line_no);
      });
      return Orders.decide(session, o, p.lines, depts);
    });
  },

  /**
   * The unit distribution picked to show a line's quantity in (one of the item's units), or null when none or not
   * one of them. The quantity itself always stays in the base unit.
   */
  showUnit: function (itemId, unit) {
    var u = Util.clean(unit).toUpperCase();
    if (!itemId || !u) return null;
    var item = Repo.find('Items', 'item_id', itemId);
    return item && Packs.factor(item, u) ? u : null;
  },

  /**
   * Distribution adds lines to a sent order before approving it (asked by phone…): an item of MORO, or a product
   * MORO does not know (a description with up to 3 photos, bought by purchasing). Returns the departments of the new described lines.
   * add: [{item_id, qty, unit}] | [{description, qty, unit, photos: [data URL]}]
   */
  addBeforeApproval: function (session, o, add) {
    var depts = {};
    if (!add || !add.length) return depts;
    var items = Repo.all('OrderItems').filter(function (x) { return x.order_id === o.order_id; });
    var next = items.reduce(function (m, x) { return Math.max(m, Number(x.line_no) || 0); }, 0);
    add.forEach(function (a) {
      var q = Util.num(a.qty);
      Util.require(q !== null && q > 0, 'qty_invalid', a.item_id || a.description);
      if (a.item_id) {
        var item = Repo.find('Items', 'item_id', a.item_id);
        Util.require(item && item.active === true, 'item_unknown', a.item_id);
        var same = items.filter(function (x) { return x.item_id === item.item_id; })[0];
        Util.require(!same, 'item_in_order', item.name);
        next++;
        Repo.append('OrderItems', [{ order_id: o.order_id, line_no: next, item_id: item.item_id, qty: Util.round(q), unit: item.unit, approved_qty: '',
          status: '', added_by: session.user_id, show_unit: Orders.showUnit(item.item_id, a.unit) || '' }]);
      } else {
        var d = Util.clean(a.description);
        Util.require(d, 'description_required');
        Util.require((a.photos || []).length <= 3, 'photo_invalid');
        next++;
        Repo.append('OrderItems', [{ order_id: o.order_id, line_no: next, item_id: '', description: d, qty: Util.round(q), unit: Util.clean(a.unit).toUpperCase() || 'PC',
          approved_qty: '', status: '', price: '', added_by: session.user_id, photos: Photos.add(session, o.order_id, a.photos || []).join(' ') }]);
        depts[next] = PURCHASE;
      }
    });
    Audit.log(session.user_id, 'order_add_before_approval', 'Orders', o.order_id, null,
      { add: add.map(function (a) { return { item_id: a.item_id || '', description: a.description || '', qty: a.qty, photos: (a.photos || []).length }; }) });
    return depts;
  },

  /** Approves (inside the lock): the quantities, and for a special line its department. */
  decide: function (session, o, lineList, depts) {
      var want = {}, units = {};
      (lineList || []).forEach(function (x) {
        if (x.qty !== undefined && x.qty !== '') want[Number(x.line_no)] = Util.num(x.qty);
        if (x.unit) units[Number(x.line_no)] = x.unit;
      });
      var items = Repo.all('OrderItems').filter(function (x) { return x.order_id === o.order_id; });
      var now = Util.nowIso(), shopLines = [];
      var deadline = o.kind === 'special' ? String(o.delivery_date || '') + (o.delivery_time ? ' ' + o.delivery_time : '') : '';
      items.forEach(function (x) {
        var q = Number(x.line_no) in want ? want[Number(x.line_no)] : Number(x.qty);
        Util.require(q !== null && q >= 0, 'qty_invalid', x.line_no);
        q = Util.round(q);
        var ch = { approved_qty: q, status: q > 0 ? 'open' : 'removed' };
        if (!x.item_id) ch.dept = depts[Number(x.line_no)] || '';
        var su = Orders.showUnit(x.item_id, units[Number(x.line_no)]);
        if (su) ch.show_unit = su;
        Repo.updateWhere('OrderItems', function (r) { return r.order_id === o.order_id && Number(r.line_no) === Number(x.line_no); }, ch);
        if (q > 0) shopLines.push({ order_item_id: o.order_id + '-' + x.line_no, item_id: x.item_id, qty: q, unit: x.unit,
          description: x.item_id ? '' : x.description, dept: x.item_id ? '' : ch.dept, deadline: deadline });
      });
      Util.require(shopLines.length, 'nothing_to_save');
      Shop.addLines(o, shopLines, now);
      Shop.notifyNew(o, shopLines);
      Repo.update('Orders', 'order_id', o.order_id, { status: 'approved', decided_by: session.user_id, decided_at: now, updated_at: now });
      Audit.log(session.user_id, o.kind === 'special' ? 'order_route' : 'order_approve', 'Orders', o.order_id, null, { lines: shopLines.length, depts: depts });
      OrderNotify.decided(o, true, '', session);
      return { order: Orders.view(Repo.find('Orders', 'order_id', o.order_id)), version: Version.bump() };
  },

  /**
   * Distribution changes an approved order before it is put in a trip: a line's quantity (lower than what
   * was already handed: that goes back with "not sent"; higher after it was handed: the extra is handed by distribution), and items added (a product or a material), each
   * going to its store or department like the other lines. The cashier is told; they confirm at receipt.
   * p: {order_id, lines: [{line_no, qty}], add: [{item_id, qty}], client_id}
   */
  amend: function (session, p) {
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o, 'not_found');
      Util.require(o.status === 'approved' && o.kind !== 'special' && !o.made_at, 'order_decided', o.status);
      var now = Util.nowIso(), touched = {}, added = [], changed = 0, unitOnly = 0;
      var items = Repo.all('OrderItems').filter(function (x) { return x.order_id === o.order_id; });
      var want = {}, units = {};
      (p.lines || []).forEach(function (x) {
        if (x.qty !== undefined && x.qty !== '') want[Number(x.line_no)] = Util.num(x.qty);
        if (x.unit) units[Number(x.line_no)] = x.unit;
      });
      // the unit a line is shown in, changed alone or with its quantity
      items.forEach(function (x) {
        var su = Orders.showUnit(x.item_id, units[Number(x.line_no)]);
        if (!su || su === String(x.show_unit || '')) return;
        Repo.updateWhere('OrderItems', function (r) { return r.order_id === o.order_id && Number(r.line_no) === Number(x.line_no); }, { show_unit: su });
        x.show_unit = su;
        unitOnly++;
      });
      // an added item already in the order is a new quantity for its line
      (p.add || []).forEach(function (a) {
        var q = Util.num(a.qty);
        Util.require(q !== null && q > 0, 'qty_invalid', a.item_id);
        var same = items.filter(function (x) { return x.item_id === a.item_id; })[0];
        if (same) {
          var ssl = Repo.find('ShopOrderLines', 'order_item_id', o.order_id + '-' + same.line_no);
          var base = Number(same.line_no) in want ? want[Number(same.line_no)] : ssl ? Number(ssl.qty) : Number(same.approved_qty === '' ? same.qty : same.approved_qty);
          want[Number(same.line_no)] = Util.round(base + q);
        }
        else added.push({ item_id: String(a.item_id), qty: Util.round(q), unit: a.unit });
      });
      items.forEach(function (x) {
        if (!(Number(x.line_no) in want) || !x.item_id) return;
        var q = want[Number(x.line_no)];
        Util.require(q !== null && q >= 0, 'qty_invalid', x.line_no);
        q = Util.round(q);
        var oid = o.order_id + '-' + x.line_no;
        var sl = Repo.find('ShopOrderLines', 'order_item_id', oid);
        var was = sl ? Number(sl.qty) : Number(x.approved_qty === '' ? x.qty : x.approved_qty);
        if (q === was) return;
        var issued = sl ? Number(sl.handed_qty) || 0 : 0;
        var handed = sl ? Util.round((Number(sl.handed_qty) || 0) - (Number(sl.returned_qty) || 0)) : 0;
        if (q < handed) {
          // a store's item (the final products store too): the extra goes back to it as "not sent";
          // a department's product: lowered, nothing goes back to a stock (the user's decision, 2026-12-03)
          var it = Repo.find('Items', 'item_id', x.item_id);
          var back = Util.round(handed - q);
          if (it && Stores.of(it) === 'FINAL' && it.dept) {
            Repo.update('ShopOrderLines', 'line_id', sl.line_id, { returned_qty: Util.round((Number(sl.returned_qty) || 0) + back), reason: 'خفّضه التوزيع', updated_at: now });
            Audit.log(session.user_id, 'shop_line_lowered', 'ShopOrderLines', sl.line_id, null, { qty: back, order: o.order_id });
          } else {
          var sv = Movements.save(session, { movements: [{ client_id: (p.client_id || o.order_id + '-' + now) + '-' + sl.line_id + '-amend', kind: 'DEPT_RETURN',
            date: Util.today(), party_id: sl.shop_party_id, item_id: sl.item_id, qty: back, unit: sl.unit,
            purpose: 'Not sent: changed by distribution (' + (o.order_no || o.order_id) + ')' }] }, null, '_checked');
          if (!sv.saved[0].duplicate) {
            Repo.update('ShopOrderLines', 'line_id', sl.line_id, { returned_qty: Util.round((Number(sl.returned_qty) || 0) + back),
              reason: 'خفّضه التوزيع', movement_ids: String(sl.movement_ids || '').split(' ').filter(String).concat([sv.saved[0].movement_id]).join(' '), updated_at: now });
            Audit.log(session.user_id, 'shop_line_return', 'ShopOrderLines', sl.line_id, null, { qty: back, reason: 'changed_by_distribution', order: o.order_id });
          }
          }
          sl = Repo.find('ShopOrderLines', 'line_id', sl.line_id);
          handed = Util.round((Number(sl.handed_qty) || 0) - (Number(sl.returned_qty) || 0));
        }
        // raised after the department handed: distribution has the extra in hand, it is counted as handed at once
        // and goes on the driver's invoice; the line does not go back to the department (the user's decision, 2026-12-05).
        // A store's item: the extra is issued from its store; a department's product: no stock is touched (as when lowered)
        if (sl && q > was && issued > 0) {
          var extra = Util.round(q - was), mid = '';
          var rit = Repo.find('Items', 'item_id', x.item_id);
          if (!(rit && Stores.of(rit) === 'FINAL' && rit.dept)) {
            var sv2 = Movements.save(session, { movements: [{ client_id: (p.client_id || o.order_id + '-' + now) + '-' + sl.line_id + '-raise', kind: 'ISSUE',
              date: Util.today(), party_id: sl.shop_party_id, item_id: sl.item_id, qty: extra, unit: sl.unit,
              purpose: 'Shop order ' + (o.order_no || o.order_id) + ': raised by distribution' }] }, null, '_checked');
            if (sv2.saved[0].duplicate) extra = 0; else mid = sv2.saved[0].movement_id;
          }
          if (extra > 0) {
            Repo.update('ShopOrderLines', 'line_id', sl.line_id, { handed_qty: Util.round((Number(sl.handed_qty) || 0) + extra), handed_by: session.user_id, handed_at: now,
              movement_ids: String(sl.movement_ids || '').split(' ').filter(String).concat(mid ? [mid] : []).join(' '), updated_at: now });
            Audit.log(session.user_id, 'shop_line_raised', 'ShopOrderLines', sl.line_id, null, { qty: extra, order: o.order_id });
            sl = Repo.find('ShopOrderLines', 'line_id', sl.line_id);
            handed = Util.round((Number(sl.handed_qty) || 0) - (Number(sl.returned_qty) || 0));
          }
        }
        Repo.updateWhere('OrderItems', function (r) { return r.order_id === o.order_id && Number(r.line_no) === Number(x.line_no); },
          issued > 0 ? { status: q > 0 ? 'open' : 'removed' } : { approved_qty: q, status: q > 0 ? 'open' : 'removed' });
        if (sl) {
          var left = Util.round(q - (Number(sl.handed_qty) || 0) + (Number(sl.returned_qty) || 0));
          var st = left > 0 ? ((Number(sl.handed_qty) || 0) > 0 ? 'partial' : 'open') : (handed > 0 ? 'handed' : 'cancelled');
          Repo.update('ShopOrderLines', 'line_id', sl.line_id, { qty: q, reserved_qty: Math.max(0, Math.min(Number(sl.reserved_qty) || 0, left)), status: st, updated_at: now });
        } else if (q > 0) {
          Shop.addLines(o, [{ order_item_id: oid, item_id: x.item_id, qty: q, unit: x.unit }], now);
        }
        touched[x.item_id] = true; changed++;
      });
      var next = items.reduce(function (m, x) { return Math.max(m, Number(x.line_no) || 0); }, 0);
      var newLines = added.map(function (a) {
        var item = Repo.find('Items', 'item_id', a.item_id);
        Util.require(item && item.active === true, 'item_unknown', a.item_id);
        next++;
        Repo.append('OrderItems', [{ order_id: o.order_id, line_no: next, item_id: item.item_id, qty: a.qty, unit: item.unit, approved_qty: a.qty, status: 'open', added_by: session.user_id,
          show_unit: Orders.showUnit(item.item_id, a.unit) || '' }]);
        touched[item.item_id] = true;
        return { order_item_id: o.order_id + '-' + next, item_id: item.item_id, qty: a.qty, unit: item.unit, description: '', dept: '', deadline: '' };
      });
      Util.require(changed || unitOnly || newLines.length, 'nothing_changed');
      if (newLines.length) { Shop.addLines(o, newLines, now); Shop.notifyNew(o, newLines); }
      Shop.rebalance(Object.keys(touched));
      Repo.update('Orders', 'order_id', o.order_id, { updated_at: now });
      Shop.autoHand(session, o.order_id);
      Audit.log(session.user_id, 'order_amend', 'Orders', o.order_id, null, { changed: changed, added: added });
      if ((changed || newLines.length) && o.created_by && o.created_by !== session.user_id) {
        OrderNotify.send([o.created_by], session, 'orders', ['عُدّلت طلبيتك ' + o.order_no, 'غيّر التوزيع كميات أو أضاف أصنافًا'],
          ['Your order ' + o.order_no + ' was changed', 'Distribution changed quantities or added items']);
      }
      return { order: Orders.view(Repo.find('Orders', 'order_id', o.order_id)), version: Version.bump() };
    });
  },

  /**
   * Distribution accepts what was handed of an order being prepared and closes what is left (given in part,
   * or not given at all): the order goes on to the trips with what was handed. Nothing handed at all: the
   * order is closed as not supplied. p: {order_id, reason}.
   */
  closeShort: function (session, p) {
    var reason = Util.clean(p.reason) || 'Closed by distribution';
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o, 'not_found');
      Util.require(o.status === 'approved', 'order_decided', o.status);
      var now = Util.nowIso(), touched = {}, handed = 0;
      Repo.all('ShopOrderLines').forEach(function (l) {
        if (l.order_id !== o.order_id) return;
        handed += Number(l.handed_qty) || 0;
        if (l.status !== 'open' && l.status !== 'partial') return;
        Repo.update('ShopOrderLines', 'line_id', l.line_id, { status: Number(l.handed_qty) > 0 ? 'handed' : 'unavailable', reserved_qty: 0,
          reason: reason, updated_at: now });
        touched[l.item_id] = true;
      });
      Shop.rebalance(Object.keys(touched));
      var ch = { updated_at: now };
      if (!(handed > 0)) { ch.status = 'cancelled'; ch.reason = reason; }
      Repo.update('Orders', 'order_id', o.order_id, ch);
      Audit.log(session.user_id, 'order_close_short', 'Orders', o.order_id, null, { reason: reason, handed: handed });
      OrderNotify.closed(Repo.find('Orders', 'order_id', o.order_id), reason, session);
      OrderNotify.lines([{ order_id: o.order_id }], session);
      return { order: Orders.view(Repo.find('Orders', 'order_id', o.order_id)), version: Version.bump() };
    });
  },

  /** Distribution: rejects a sent order with a reason (the cashier sees it). */
  /**
   * Distribution accepts the difference of an order received short: for each short line, where the missing
   * quantity went – 'returned' (a loading error, the goods are still here: they come back to the store) or
   * 'lost' (damaged or lost on the way: the shop is not charged, the loss stays with distribution).
   * Then the order can be invoiced. p: {order_id, lines: [{line_no, decision}]}.
   */
  acceptDiff: function (session, p) {
    var o0 = Repo.find('Orders', 'order_id', p.order_id);
    Util.require(o0, 'not_found');
    Util.require(o0.status === 'received' && o0.diff_status === 'pending', 'order_decided', o0.status);
    var want = {};
    (p.lines || []).forEach(function (x) { want[Number(x.line_no)] = x.decision; });
    var short = Orders.view(o0).lines.filter(function (l) { return l.short_reason; });
    short.forEach(function (l) { Util.require(DIFF_DECISIONS.indexOf(want[l.line_no]) >= 0, 'decision_required', l.line_no); });
    // what came back to the store goes to the quarantine first: the production manager decides if it is fit
    var back = short.filter(function (l) { return want[l.line_no] === 'returned'; }).map(function (l) {
      return { order_id: o0.order_id, order_no: o0.order_no, line_no: l.line_no, item_id: l.item_id,
        qty: Util.round(l.handed_qty - Number(l.received_qty)), unit: l.unit, reason: l.short_reason, note: l.short_note };
    }).filter(function (x) { return x.qty > 0 && x.item_id; });
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', o0.order_id);
      if (o.diff_status !== 'pending') return { order: Orders.view(o), duplicate: true, version: Version.get() };
      if (back.length) { Returns.add(session, o.shop_party_id, 'diff', o.order_id + '-diff', back); Returns.notifyNew(o.shop_party_id, back.length, session); }
      short.forEach(function (l) {
        Repo.updateWhere('OrderItems', function (r) { return r.order_id === o.order_id && Number(r.line_no) === l.line_no; }, { short_decision: want[l.line_no] });
      });
      var now = Util.nowIso();
      Repo.update('Orders', 'order_id', o.order_id, { diff_status: 'accepted', diff_by: session.user_id, diff_at: now, updated_at: now });
      Audit.log(session.user_id, 'order_diff_accept', 'Orders', o.order_id, null, { lines: short.map(function (l) { return [l.line_no, want[l.line_no]]; }) });
      OrderNotify.invoiceReady(o, session);
      return { order: Orders.view(Repo.find('Orders', 'order_id', o.order_id)), version: Version.bump() };
    });
  },

  reject: function (session, p) {
    var reason = Util.clean(p.reason);
    Util.require(reason, 'reason_required');
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      Util.require(o, 'not_found');
      Util.require(o.status === 'sent', 'order_decided', o.status);
      Util.require(Perm.has(session, o.kind === 'special' ? 'orders.route' : 'orders.approve') || Perm.has(session, 'orders.approve'), 'forbidden');
      var now = Util.nowIso();
      Repo.update('Orders', 'order_id', o.order_id, { status: 'rejected', reason: reason, decided_by: session.user_id, decided_at: now, updated_at: now });
      Audit.log(session.user_id, 'order_reject', 'Orders', o.order_id, null, { reason: reason });
      OrderNotify.decided(o, false, reason, session);
      return { order_id: o.order_id, version: Version.bump() };
    });
  },

  /**
   * The cashier's shift: the shop they work in now (cashiers move between shops). A shop has one cashier
   * at a time: it is taken until that cashier ends the shift (or the admin clears it in the users screen).
   */
  shift: function (session, p) {
    // a branch manager chooses one of their branches on the screen: never a shift (nor the shop's cash)
    Util.require(session.role !== 'branch_manager', 'forbidden');
    return withLock(function () {
      var shop = String(p.shop || '');
      var party = Repo.find('Parties', 'party_id', shop);
      Util.require(party && party.kind === 'shop' && party.active === true, 'shop_invalid');
      // a shop's assistant moves between shops too: the shop they work in now, beside its cashier (no shift, no cash)
      if (session.role === 'shop_assistant') {
        Repo.update('Users', 'user_id', session.user_id, { shop: shop });
        Audit.log(session.user_id, 'shop_join', 'Users', session.user_id, null, { shop: shop });
        return { shop: shop, version: Version.bump() };
      }
      var taken = Repo.all('Users').filter(function (x) { return x.user_id !== session.user_id && x.active === true && x.role !== 'shop_assistant' && String(x.shop || '') === shop; })[0];
      Util.require(!taken || p.takeover === true, 'shop_taken', taken ? taken.display_name : '');
      var now = Util.nowIso();
      if (taken) {
        // the shift the other cashier left open (signed out without ending it): closed now, its amount not declared –
        // the accountant writes what was received, with the action taken
        var open = Repo.all('Shifts').filter(function (s) { return s.user_id === taken.user_id && s.shop_party_id === shop && !s.closed_at; }).pop();
        if (open) Repo.update('Shifts', 'shift_id', open.shift_id, { closed_at: now, amount: '', note: 'Left open: closed when ' + session.user_id + ' took the shop', closed_by: session.user_id });
        Repo.update('Users', 'user_id', taken.user_id, { shop: '' });
        Audit.log(session.user_id, 'shift_takeover', 'Users', taken.user_id, null, { shop: shop, shift: open ? open.shift_id : '' });
        OrderNotify.send([taken.user_id].concat(Push.usersWith('shifts.receive')), session, 'accounts',
          ['نوبة أُغلقت دون مبلغ', party.name + ': ' + taken.display_name + ' لم يُنهِ نوبته'], ['A shift closed without its amount', party.name + ': ' + taken.display_name + ' did not end the shift']);
        Branches.tell(shop, session, ['نوبة أُغلقت دون مبلغ', party.name + ': ' + taken.display_name + ' لم يُنهِ نوبته'], ['A shift closed without its amount', party.name + ': ' + taken.display_name + ' did not end the shift']);
      }
      Repo.update('Users', 'user_id', session.user_id, { shop: shop });
      // one open shift per cashier: chosen twice (a double press, the shop chosen again) it stays the same shift;
      // one left open in another shop is closed without its amount (the accountant writes what was received)
      var mine = Repo.all('Shifts').filter(function (s) { return s.user_id === session.user_id && !s.closed_at; });
      if (mine.some(function (s) { return s.shop_party_id === shop; })) return { shop: shop, version: Version.bump() };
      mine.forEach(function (s) {
        Repo.update('Shifts', 'shift_id', s.shift_id, { closed_at: now, amount: '', note: 'Left open: closed when the cashier opened a shift in another shop', closed_by: session.user_id });
        Audit.log(session.user_id, 'shift_close_moved', 'Shifts', s.shift_id, null, { shop: s.shop_party_id, to: shop });
        // the accountants and the old shop's managers are told, as when another cashier takes a shop
        var was = Repo.find('Parties', 'party_id', s.shop_party_id);
        var who = (was ? was.name : s.shop_party_id) + ': ' + (session.display_name || session.user_id);
        var ar = ['نوبة أُغلقت دون مبلغ', who + ' فتح نوبة في ' + party.name + ' دون أن يُنهي نوبته هنا'];
        var en = ['A shift closed without its amount', who + ' opened a shift in ' + party.name + ' without ending this one'];
        OrderNotify.send(Push.usersWith('shifts.receive'), session, 'accounts', ar, en);
        Branches.tell(s.shop_party_id, session, ar, en);
      });
      Repo.append('Shifts', [{ shift_id: 'SH' + Util.pad(Settings.next('seq_shift', 0), 5), user_id: session.user_id, shop_party_id: shop,
        opened_at: Util.nowIso(), closed_at: '', amount: '', note: '', closed_by: '', client_id: '' }]);
      Audit.log(session.user_id, 'shift_open', 'Users', session.user_id, null, { shop: shop });
      return { shop: shop, version: Version.bump() };
    });
  },

  /** The last time the working day started (day_start_hour, 05:00 Qatar time when not set): YYYY-MM-DDTHH:00:00. */
  lastDayStart: function () {
    var now = Util.nowIso(), h = Orders.dayStartHour();
    var at = now.slice(0, 10) + 'T' + (h < 10 ? '0' : '') + h + ':00:00';
    if (now < at) { var x = new Date(now.slice(0, 10) + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); at = x.toISOString().slice(0, 10) + at.slice(10); }
    return at;
  },

  /**
   * Every cashier's shift still open when the working day starts (05:00) is closed then, whenever it was opened
   * (the user's decision 2026-12-20): without its amount, the accountant writes what was received. The shop is free
   * again, and the cashier, the accountants and the shop's managers are told. Done once for each day start, by the
   * first request after it.
   */
  autoCloseShifts: function () {
    var at = Orders.lastDayStart();
    if (Settings.get('shift_autoclose_at', '') === at) return;
    withLock(function () {
      if (Settings.get('shift_autoclose_at', '') === at) return;
      var open = Repo.all('Shifts').filter(function (s) { return !s.closed_at && String(s.opened_at || '') < at; });
      open.forEach(function (s) {
        Repo.update('Shifts', 'shift_id', s.shift_id, { closed_at: at, amount: '', note: 'Left open: closed automatically when the working day started', closed_by: '' });
        var u = Repo.find('Users', 'user_id', s.user_id);
        var still = Repo.all('Shifts').some(function (x) { return x.user_id === s.user_id && x.shop_party_id === s.shop_party_id && !x.closed_at; });
        if (u && String(u.shop || '') === String(s.shop_party_id) && !still) Repo.update('Users', 'user_id', s.user_id, { shop: '' });
        Audit.log('system', 'shift_autoclose', 'Shifts', s.shift_id, null, { shop: s.shop_party_id, user: s.user_id, closed_at: at });
        var party = Repo.find('Parties', 'party_id', s.shop_party_id);
        var name = (party ? party.name : s.shop_party_id) + ': ' + (u ? u.display_name : s.user_id);
        var ar = ['نوبة أُغلقت دون مبلغ', name + ' لم يُنهِ نوبته، أُغلقت تلقائيًا عند بداية اليوم'];
        var en = ['A shift closed without its amount', name + ' did not end the shift: closed automatically when the day started'];
        OrderNotify.send([s.user_id].concat(Push.usersWith('shifts.receive')), null, 'accounts', ar, en);
        Branches.tell(s.shop_party_id, null, ar, en);
      });
      Settings.set('shift_autoclose_at', at);
      if (open.length) Version.bump();
    });
  },

  /** The cashier ends the shift with the amount collected in it. p: {amount, note}. */
  shiftEnd: function (session, p) {
    p = p || {};
    // a shop's assistant leaves the shop (no amount: they hold no cash)
    if (session.role === 'shop_assistant') return withLock(function () {
      var me = Repo.find('Users', 'user_id', session.user_id);
      var was = me ? String(me.shop || '') : '';
      if (!was) return { version: Version.get() };
      Repo.update('Users', 'user_id', session.user_id, { shop: '' });
      Audit.log(session.user_id, 'shop_leave', 'Users', session.user_id, { shop: was }, null);
      return { version: Version.bump() };
    });
    var amount = Util.num(p.amount);
    Util.require(amount !== null && amount >= 0, 'shift_amount_required');
    return withLock(function () {
      var u = Repo.find('Users', 'user_id', session.user_id);
      var shop = u ? String(u.shop || '') : '';
      if (!shop) return { version: Version.get() };          // ended already (pressed twice)
      var now = Util.nowIso();
      var open = Repo.all('Shifts').filter(function (s) { return s.user_id === session.user_id && s.shop_party_id === shop && !s.closed_at; }).pop();
      var ch = { closed_at: now, amount: Util.round(amount), note: Util.clean(p.note), closed_by: session.user_id };
      if (open) Repo.update('Shifts', 'shift_id', open.shift_id, ch);
      else Repo.append('Shifts', [Object.assign({ shift_id: 'SH' + Util.pad(Settings.next('seq_shift', 0), 5), user_id: session.user_id,
        shop_party_id: shop, opened_at: '', client_id: '' }, ch)]);       // a shift opened before shifts were recorded
      Repo.update('Users', 'user_id', session.user_id, { shop: '' });
      Audit.log(session.user_id, 'shift_end', 'Users', session.user_id, null, { shop: shop, amount: ch.amount });
      return { version: Version.bump() };
    });
  },

  /** The usual hours of each stage (the admin may change them): past it an order is late, past twice it very late. */
  followHours: function () {
    var dflt = { sent: 2, approved: 12, ready: 4, in_trip: 6, loaded: 6, delivered: 2, received: 24 };
    try { var own = JSON.parse(Settings.get('follow_hours', '') || '{}'); Object.keys(own).forEach(function (k) { if (k in dflt && Number(own[k]) > 0) dflt[k] = Number(own[k]); }); } catch (e) { /* the defaults */ }
    return dflt;
  },

  setFollowHours: function (session, p) {
    var cur = Orders.followHours(), out = {};
    Object.keys(cur).forEach(function (k) { var v = Util.num((p.hours || {})[k]); out[k] = v !== null && v > 0 ? Util.round(v) : cur[k]; });
    return withLock(function () {
      Settings.set('follow_hours', JSON.stringify(out));
      Audit.log(session.user_id, 'follow_hours', 'Settings', 'follow_hours', cur, out);
      return { hours: out, version: Version.bump() };
    });
  },

  /**
   * Every order on its way (sent and not invoiced yet): its stage, since when, and whether it is late.
   * [{order_id, order_no, shop_party_id, kind, stage, since, hours, limit, level: ok|late|very}], the latest first.
   */
  follow: function () {
    var limits = Orders.followHours(), now = new Date().getTime();
    var trips = {};
    Repo.all('Trips').forEach(function (t) { trips[t.trip_id] = t; });
    var lines = Repo.groupBy('ShopOrderLines', 'order_id');
    var out = [];
    Repo.all('Orders').forEach(function (o) {
      if (['draft', 'rejected', 'cancelled', 'invoiced'].indexOf(o.status) >= 0 || !o.sent_at) return;
      var v = Orders.view(o), stage = v.status, since = '';
      if (stage === 'sent') since = o.sent_at;
      else if (stage === 'approved') since = o.decided_at;
      else if (stage === 'ready') since = (lines[o.order_id] || []).map(function (l) { return String(l.handed_at || l.updated_at || ''); }).sort().pop() || o.decided_at;
      else if (stage === 'in_trip') since = (trips[o.trip_id] || {}).created_at || o.updated_at;
      else if (stage === 'loaded') since = o.loaded_at;
      else if (stage === 'delivered') since = o.delivered_at;
      else if (stage === 'received') since = o.received_at;
      if (!since || !(stage in limits)) return;
      var t0 = new Date(String(since).length === 19 ? since + '+03:00' : since).getTime();
      var hours = Math.max(0, Math.round((now - t0) / 36e5 * 10) / 10);
      var limit = limits[stage];
      out.push({ order_id: o.order_id, order_no: o.order_no, shop_party_id: o.shop_party_id, kind: o.kind || '', stage: stage, since: since,
        hours: hours, limit: limit, level: hours > 2 * limit ? 'very' : hours > limit ? 'late' : 'ok', diff_pending: o.diff_status === 'pending', mgr_note: o.mgr_note || '',
        made_at: o.made_at || '',
        // on its way: the trip's driver and vehicle
        driver_id: o.trip_id ? (trips[o.trip_id] || {}).driver_id || '' : '', vehicle: o.trip_id ? (trips[o.trip_id] || {}).vehicle || '' : '' });
    });
    var rank = { very: 0, late: 1, ok: 2 };
    return { hours: limits, orders: out.sort(function (a, b) { return rank[a.level] - rank[b.level] || b.hours - a.hours; }) };
  },

  /** How many orders are late (the number on the follow-up tab and the menu). */
  followLate: function () { return Orders.follow().orders.filter(function (x) { return x.level !== 'ok'; }).length; },

  /** Orders waiting for distribution (the badge): sent, to approve; being prepared with a line short, to decide. */
  /** Special orders waiting for the production manager. */
  pendingSpecial: function () {
    return Repo.all('Orders').filter(function (o) { return o.kind === 'special' && o.status === 'sent'; }).length;
  },

  pending: function () {
    return Repo.all('Orders').filter(function (o) {
      if (o.status === 'sent' && o.kind === 'special') return false;
      if (o.made_at) return false;
      if (o.status === 'sent' || (o.status === 'received' && o.diff_status === 'pending')) return true;
      if (o.status !== 'approved') return false;
      var v = Orders.view(o);
      return v.status === 'approved' && v.lines.some(function (l) { return l.status === 'unavailable' || l.status === 'partial'; });
    }).length;
  }
};
