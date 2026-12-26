/**
 * Trips.gs – shop orders stage 2: from "ready for distribution" to the shop's receipt.
 *
 *   Distribution makes a trip: a driver and one or more ready orders, in the order of the stops.
 *   The driver confirms each stop twice: loaded, then delivered. From "loaded" the order is no longer
 *   changed or cancelled. The cashier receives the order: the quantity received per line; less than
 *   handed needs a reason (a difference for the reports – no stock moves: the stock left when the lines
 *   were handed to distribution).
 *
 * Order status (Orders.status) after approval: approved (→ ready, from its lines) → in_trip → loaded →
 * delivered → received. Each step keeps its time and who did it.
 */
var SHORT_REASONS = ['damaged', 'short_in_trip', 'loading_error', 'other'];

var Trips = {
  view: function (t) {
    var stops = Repo.all('TripStops').filter(function (s) { return s.trip_id === t.trip_id; })
      .sort(function (a, b) { return Number(a.seq) - Number(b.seq); })
      .map(function (s) {
        var o = Repo.find('Orders', 'order_id', s.order_id) || {};
        var n = (Repo.groupBy('OrderItems', 'order_id')[s.order_id] || []).filter(function (x) { return x.status !== 'removed'; }).length;
        // the load of this stop: what was handed to distribution for the order, for the driver to check
        var load = (Repo.groupBy('ShopOrderLines', 'order_id')[s.order_id] || []).filter(function (l) { return Util.round((Number(l.handed_qty) || 0) - (Number(l.returned_qty) || 0)) > 0 && l.direct !== true; })
          .map(function (l) {
            var it = Repo.find('Items', 'item_id', l.item_id) || {};
            // a department that works in a shop: picked up there
            var dept = Repo.find('Parties', 'party_id', it.dept || l.dept || '') || {};
            return { item_id: l.item_id, name: l.description || it.name || l.item_id, name_ar: l.description ? '' : it.name_ar || '', qty: Util.round((Number(l.handed_qty) || 0) - (Number(l.returned_qty) || 0)), unit: l.unit,
                     pickup: dept.at_shop || '' };
          });
        return { order_id: s.order_id, order_no: o.order_no, shop_party_id: o.shop_party_id, seq: Number(s.seq), lines: n, load: load,
                 loaded_at: s.loaded_at, delivered_at: s.delivered_at, order_status: o.status, kind: o.kind || '', place: o.place || '',
                 customer_name: o.customer_name || '', customer_phone: o.customer_phone || '', address: o.address || '',
                 delivery_date: o.delivery_date || '', delivery_time: o.delivery_time || '' };
      });
    var out = {};
    Object.keys(t).forEach(function (k) { out[k] = t[k]; });
    out.stops = stops;
    // the driver's vehicle, offered when leaving
    if (!t.vehicle) out.vehicle_hint = String((Repo.find('Users', 'user_id', t.driver_id) || {}).vehicle || '');
    // preparing → loaded (all loaded) → in_transit (one delivered) → completed (all delivered)
    var loaded = stops.filter(function (s) { return s.loaded_at; }).length, delivered = stops.filter(function (s) { return s.delivered_at; }).length;
    if (t.status !== 'cancelled') {
      out.status = !stops.length ? 'preparing' : delivered === stops.length ? 'completed' : delivered || t.departed_at ? 'in_transit' : loaded === stops.length ? 'loaded' : 'preparing';
    }
    return out;
  },

  /**
   * Distribution: the prices for the loading invoices of a trip, only for the shops set to show them
   * (the price of the shop invoice: final price for products, last purchase for store items; per stock unit).
   * p: {trip_id} -> {order_id: {item_id: price}}, with missing: {order_id: [item names]} (items without a price)
   */
  invoicePrices: function (session, p) {
    var t = Repo.find('Trips', 'trip_id', p && p.trip_id);
    Util.require(t, 'not_found');
    var out = {}, want = [], pct = {}, pctStore = {};
    var share = function (v) { return Number(v) > 0 ? Number(v) : 100; };
    Repo.all('TripStops').forEach(function (s) {
      if (s.trip_id !== t.trip_id) return;
      var o = Repo.find('Orders', 'order_id', s.order_id) || {};
      var shop = Repo.find('Parties', 'party_id', o.shop_party_id) || {};
      if (shop.inv_prices !== true) return;
      out[s.order_id] = {};
      pct[s.order_id] = share(shop.inv_pct);
      pctStore[s.order_id] = share(shop.inv_pct_store);
      (Repo.groupBy('ShopOrderLines', 'order_id')[s.order_id] || []).forEach(function (l) { if (l.item_id) want.push(l.item_id); });
    });
    if (!want.length) return { prices: out, missing: {} };
    var costs = Invoices.lastCosts(want), missing = {}, recipeCosts = null;
    Object.keys(out).forEach(function (oid) {
      (Repo.groupBy('ShopOrderLines', 'order_id')[oid] || []).forEach(function (l) {
        // only what goes on the invoice: what is loaded for the shop
        if (!l.item_id || !(Util.round((Number(l.handed_qty) || 0) - (Number(l.returned_qty) || 0)) > 0) || l.direct === true) return;
        var item = Repo.find('Items', 'item_id', l.item_id) || { item_id: l.item_id };
        var pr = Invoices.priceOf(item, costs);
        // a final product with no price set: its cost (recipe at the latest prices), then the shop's %
        if (pr === null) pr = Masters.costPrice(item, recipeCosts || (recipeCosts = Masters.lastCosts()));
        // at a share of the price (the % itself is not printed): a final product at its own %, else the shop's;
        // a store item (raw material) at the shop's % for the stores
        var fin = Stores.of(item) === 'FINAL';
        var k = fin ? (Number(item.inv_pct) > 0 ? Number(item.inv_pct) : pct[oid]) : pctStore[oid];
        if (pr !== null && k !== 100) pr = Util.round(pr * k / 100);
        if (pr !== null) out[oid][l.item_id] = pr;
        else (missing[oid] = missing[oid] || []).push(item.name || l.item_id);
      });
    });
    return { prices: out, missing: missing };
  },

  /** Distribution: every trip (p.open: not completed); the driver: theirs. */
  list: function (session, p) {
    p = p || {};
    var all = Perm.has(session, 'trips.save');
    // one driver's trips, as that driver sees them (distribution, or whoever follows the drivers)
    var driver = p.driver_id && (all || Perm.has(session, 'trips.watch')) ? String(p.driver_id) : '';
    return Repo.all('Trips').filter(function (t) { return driver ? t.driver_id === driver : all || t.driver_id === session.user_id; })
      .reverse().map(Trips.view)
      .filter(function (t) { return !p.open || (t.status !== 'completed' && t.status !== 'cancelled'); })
      .slice(0, Number(p.limit) || 100);
  },

  /** Distribution: a new trip. p: {driver_id, order_ids: [in the order of the stops], note, vehicle (else the driver's)}. */
  save: function (session, p) {
    var ids = (p.order_ids || []).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    Util.require(ids.length, 'nothing_to_save');
    var driver = Repo.find('Users', 'user_id', p.driver_id);
    Util.require(driver && driver.active === true && driver.role === 'driver', 'driver_invalid');
    var cid = Util.clean(p.client_id);
    return withLock(function () {
      var again = cid ? Repo.find('Trips', 'client_id', cid) : null;
      if (again) return { trip: Trips.view(again), duplicate: true, version: Version.get() };
      ids.forEach(function (id) {
        var o = Repo.find('Orders', 'order_id', id);
        Util.require(o && Orders.view(o).status === 'ready', 'order_not_ready', o ? o.order_no : id);
        Util.require(!o.made_at, 'order_branch', o.order_no);
      });
      var now = Util.nowIso();
      var trip = { trip_id: 'T' + Util.pad(Settings.next('seq_trip', 0), 5), driver_id: driver.user_id, status: 'open',
                   note: Util.clean(p.note), created_by: session.user_id, created_at: now, updated_at: now, client_id: cid,
                   vehicle: Util.clean(p.vehicle).slice(0, 30) || String(driver.vehicle || ''), temp: '', departed_at: '', departed_by: '' };
      Repo.append('Trips', [trip]);
      Repo.append('TripStops', ids.map(function (id, i) {
        return { trip_id: trip.trip_id, order_id: id, seq: i + 1, loaded_at: '', loaded_by: '', delivered_at: '', delivered_by: '' };
      }));
      ids.forEach(function (id) { Repo.update('Orders', 'order_id', id, { status: 'in_trip', trip_id: trip.trip_id, updated_at: now }); });
      Audit.log(session.user_id, 'trip_create', 'Trips', trip.trip_id, null, { driver: driver.user_id, orders: ids });
      Notify.tripAssigned(trip, ids.length);
      return { trip: Trips.view(trip), version: Version.bump() };
    });
  },

  /**
   * A branch's order (made in Salwa) sent by the branch with the driver who is there: what is given now is handed
   * (p.lines [{line_id, qty}]), what is not made is closed, and a trip of that one order is made, already loaded.
   * The branch's manager or its cashier on shift. p: {order_id, driver_id, lines, client_id}.
   */
  direct: function (session, p) {
    var cid = Util.clean(p.client_id);
    var again = cid ? Repo.find('Trips', 'client_id', cid) : null;
    if (again) return { trip: Trips.view(again), duplicate: true, version: Version.get() };
    var o = Repo.find('Orders', 'order_id', p.order_id);
    Util.require(o && o.made_at, 'not_found');
    var mine = session.role === 'admin' || (session.role === 'cashier' && session.shop === o.made_at)
      || (session.role === 'branch_manager' && Branches.of(session).indexOf(o.made_at) >= 0);
    Util.require(mine, 'forbidden');
    var driver = Repo.find('Users', 'user_id', p.driver_id);
    Util.require(driver && driver.active === true && driver.role === 'driver', 'driver_invalid');
    var give = (p.lines || []).filter(function (x) { return Util.num(x.qty) > 0; });
    if (give.length) Shop.hand(session, { lines: give, date: Util.today(), client_id: cid || Utilities.getUuid() });
    return withLock(function () {
      var cur = Repo.find('Orders', 'order_id', o.order_id);
      Util.require(cur.status === 'approved', 'order_decided', cur.status);
      var now = Util.nowIso(), touched = {}, handed = 0;
      // what the branch did not make is closed: the shop receives what was sent
      Repo.all('ShopOrderLines').forEach(function (l) {
        if (l.order_id !== cur.order_id) return;
        handed += Number(l.handed_qty) || 0;
        if (l.status !== 'open' && l.status !== 'partial') return;
        Repo.update('ShopOrderLines', 'line_id', l.line_id, { status: Number(l.handed_qty) > 0 ? 'handed' : 'unavailable', reserved_qty: 0,
          reason: 'Not made by the branch', updated_at: now });
        touched[l.item_id] = true;
      });
      Shop.rebalance(Object.keys(touched));
      Util.require(handed > 0, 'nothing_handed');
      var trip = { trip_id: 'T' + Util.pad(Settings.next('seq_trip', 0), 5), driver_id: driver.user_id, status: 'open',
                   note: '', created_by: session.user_id, created_at: now, updated_at: now, client_id: cid,
                   vehicle: String(driver.vehicle || ''), temp: '', departed_at: '', departed_by: '' };
      Repo.append('Trips', [trip]);
      Repo.append('TripStops', [{ trip_id: trip.trip_id, order_id: cur.order_id, seq: 1, loaded_at: now, loaded_by: session.user_id, delivered_at: '', delivered_by: '' }]);
      Repo.update('Orders', 'order_id', cur.order_id, { status: 'loaded', trip_id: trip.trip_id, loaded_at: now, updated_at: now });
      Audit.log(session.user_id, 'trip_direct', 'Trips', trip.trip_id, null, { driver: driver.user_id, order: cur.order_id, from: cur.made_at });
      Notify.tripAssigned(trip, 1);
      OrderNotify.loaded(Repo.find('Orders', 'order_id', cur.order_id), session);
      return { trip: Trips.view(trip), version: Version.bump() };
    });
  },

  /** Distribution: cancels a trip nothing of which was loaded yet; its orders are ready again. */
  cancel: function (session, p) {
    return withLock(function () {
      var t = Repo.find('Trips', 'trip_id', p.trip_id);
      Util.require(t && t.status !== 'cancelled', 'not_found');
      var stops = Repo.all('TripStops').filter(function (s) { return s.trip_id === t.trip_id; });
      Util.require(!stops.some(function (s) { return s.loaded_at; }), 'trip_loaded');
      var now = Util.nowIso();
      stops.forEach(function (s) { Repo.update('Orders', 'order_id', s.order_id, { status: 'approved', trip_id: '', updated_at: now }); });
      Repo.update('Trips', 'trip_id', t.trip_id, { status: 'cancelled', updated_at: now });
      Audit.log(session.user_id, 'trip_cancel', 'Trips', t.trip_id, null, null);
      OrderNotify.tripCancelled(t, session);
      return { trip_id: t.trip_id, version: Version.bump() };
    });
  },

  /** The driver: one stop loaded (step 'load') or delivered (step 'deliver'). p: {trip_id, order_id}. */
  confirm: function (session, p, step) {
    // the admin may load and deliver any trip in the driver's place (recorded as done by the admin)
    var admin = session.role === 'admin';
    if (!admin) Fleet.requireShift(session);
    return withLock(function () {
      var t = Repo.find('Trips', 'trip_id', p.trip_id);
      Util.require(t && t.status !== 'cancelled' && (t.driver_id === session.user_id || admin), 'not_found');
      var s = Repo.all('TripStops').filter(function (x) { return x.trip_id === t.trip_id && x.order_id === p.order_id; })[0];
      Util.require(s, 'not_found');
      var now = Util.nowIso(), ch = {};
      if (step === 'load') {
        if (s.loaded_at) return { trip: Trips.view(t), version: Version.get() };
        ch = { loaded_at: now, loaded_by: session.user_id };
      } else {
        Util.require(s.loaded_at, 'stop_not_loaded');
        // the car leaves with the whole trip: no delivery before every order of it is loaded, and the driver said it left
        Util.require(Repo.all('TripStops').every(function (x) { return x.trip_id !== t.trip_id || x.loaded_at; }), 'trip_not_all_loaded');
        // (a trip already on its way when leaving was added has no departure: it goes on)
        Util.require(t.departed_at || Repo.all('TripStops').some(function (x) { return x.trip_id === t.trip_id && x.delivered_at; }), 'trip_not_departed');
        if (s.delivered_at) return { trip: Trips.view(t), version: Version.get() };
        ch = { delivered_at: now, delivered_by: session.user_id };
      }
      Repo.updateWhere('TripStops', function (x) { return x.trip_id === t.trip_id && x.order_id === p.order_id; }, ch);
      Repo.update('Orders', 'order_id', p.order_id, step === 'load' ? { status: 'loaded', loaded_at: now, updated_at: now }
        : { status: 'delivered', delivered_at: now, updated_at: now });
      Audit.log(session.user_id, step === 'load' ? 'trip_loaded' : 'trip_delivered', 'Orders', p.order_id, null, { trip: t.trip_id, driver: t.driver_id });
      var after = Repo.find('Orders', 'order_id', p.order_id);
      // handed to the customer by the driver: the order is received as it was handed, and goes to its invoice
      if (step === 'deliver' && after.place === 'customer') {
        Orders.view(after).lines.forEach(function (l) {
          Repo.updateWhere('OrderItems', function (r) { return r.order_id === after.order_id && Number(r.line_no) === l.line_no; },
            { received_qty: l.status === 'removed' ? 0 : l.handed_qty, short_reason: '', short_note: '' });
        });
        Repo.update('Orders', 'order_id', after.order_id, { status: 'received', received_at: now, received_by: session.user_id, diff_status: '' });
        after = Repo.find('Orders', 'order_id', after.order_id);
        OrderNotify.send(OrderNotify.cashiers(after), session, 'orders', ['سُلّمت للزبون ' + after.order_no, after.customer_name],
          ['Delivered to the customer ' + after.order_no, after.customer_name]);
        OrderNotify.invoiceReady(after, session);
      } else if (step === 'deliver') Notify.orderDelivered(after);
      else OrderNotify.loaded(after, session);
      return { trip: Trips.view(t), version: Version.bump() };
    });
  },

  /**
   * The driver leaves with the whole trip loaded: the time, the vehicle and the temperature of the products (°C), for
   * the dispatching record. p: {trip_id, vehicle, temp}.
   */
  depart: function (session, p) {
    var admin = session.role === 'admin';
    if (!admin) Fleet.requireShift(session);
    var temp = Util.num(p.temp);
    Util.require(temp !== null && temp >= -40 && temp <= 90, 'temp_invalid');
    var vehicle = Util.clean(p.vehicle).slice(0, 30);
    Util.require(vehicle, 'vehicle_required');
    return withLock(function () {
      var t = Repo.find('Trips', 'trip_id', p.trip_id);
      Util.require(t && t.status !== 'cancelled' && (t.driver_id === session.user_id || admin), 'not_found');
      if (t.departed_at) return { trip: Trips.view(t), version: Version.get() };
      var stops = Repo.all('TripStops').filter(function (x) { return x.trip_id === t.trip_id; });
      Util.require(stops.length && stops.every(function (x) { return x.loaded_at; }), 'trip_not_all_loaded');
      var now = Util.nowIso();
      Repo.update('Trips', 'trip_id', t.trip_id, { vehicle: vehicle, temp: Util.round(temp), departed_at: now, departed_by: session.user_id, updated_at: now });
      // the vehicle is kept for the driver's next trips (not one distribution chose for this trip only)
      var me = Repo.find('Users', 'user_id', t.driver_id);
      if (me && !t.vehicle && String(me.vehicle || '') !== vehicle) Repo.update('Users', 'user_id', me.user_id, { vehicle: vehicle });
      Audit.log(session.user_id, 'trip_departed', 'Trips', t.trip_id, null, { vehicle: vehicle, temp: temp, driver: t.driver_id });
      return { trip: Trips.view(Repo.find('Trips', 'trip_id', t.trip_id)), version: Version.bump() };
    });
  },

  /**
   * The cashier receives a delivered order. p: {order_id, lines: [{line_no, qty, reason, note}], temp (°C on arrival)}.
   * Received ≤ handed; less needs a reason from the list. A line not given: all of what was handed.
   */
  /** A small order purchasing bought and brought whose items are all packaging, cleaning or equipment: no temperature. */
  tempFree: function (o) {
    if (!o.parent_id) return false;
    var items = Repo.groupBy('OrderItems', 'order_id')[o.order_id] || [];
    return items.length > 0 && items.every(function (x) {
      var it = x.purchase === 'shortage' && Repo.find('Items', 'item_id', x.item_id);
      return !!it && ['PACK', 'CLEAN', 'EQUIP'].indexOf(Stores.of(it)) >= 0;
    });
  },

  receive: function (session, p) {
    return withLock(function () {
      var o = Repo.find('Orders', 'order_id', p.order_id);
      // the shop's cashier, or the admin in its place (recorded as received by the admin)
      Util.require(o && o.status === 'delivered' && (o.shop_party_id === Orders.shopOf(session) || session.role === 'admin'), 'not_found');
      // the temperature of the products on arrival, for the dispatching record (the driver wrote it when leaving)
      var temp = Util.num(p.temp);
      var noTemp = p.temp === '' || p.temp === undefined || p.temp === null;
      // what purchasing bought and brought (one item): packaging, cleaning and equipment need no temperature (the user, 2026-12-26)
      if (!(noTemp && Trips.tempFree(o))) Util.require(!noTemp && temp !== null && temp >= -40 && temp <= 90, 'temp_invalid');
      var given = {};
      (p.lines || []).forEach(function (x) { given[Number(x.line_no)] = x; });
      var view = Orders.view(o), short = false;
      view.lines.forEach(function (l) {
        if (l.status === 'removed') return;
        var x = given[l.line_no] || {};
        var q = x.qty === undefined || x.qty === '' ? l.handed_qty : Util.num(x.qty);
        Util.require(q !== null && q >= 0 && q <= l.handed_qty, 'qty_too_much', l.line_no);
        var ch = { received_qty: Util.round(q), short_reason: '', short_note: '' };
        if (q < l.handed_qty) {
          Util.require(SHORT_REASONS.indexOf(x.reason) >= 0, 'reason_required', l.line_no);
          ch.short_reason = x.reason; ch.short_note = Util.clean(x.note);
          short = true;
        }
        Repo.updateWhere('OrderItems', function (r) { return r.order_id === o.order_id && Number(r.line_no) === l.line_no; }, ch);
      });
      var now = Util.nowIso();
      // received less than handed: distribution reviews the difference before the invoice
      Repo.update('Orders', 'order_id', o.order_id, { status: 'received', received_at: now, received_by: session.user_id, updated_at: now,
        diff_status: short ? 'pending' : '', arrival_temp: noTemp ? '' : Util.round(temp) });
      Audit.log(session.user_id, 'order_receive', 'Orders', o.order_id, null, { lines: view.lines.length });
      var after = Repo.find('Orders', 'order_id', o.order_id);
      OrderNotify.received(after, Orders.view(after), session);
      return { order: Orders.view(after), version: Version.bump() };
    });
  },

  /** Active drivers, for the trip form. */
  /** The drivers, each with the vehicle of their last trip (else the one saved with them). */
  /** A driver's trips on the road: left, not cancelled, a stop still to deliver. */
  activeOf: function (userId) {
    var stops = Repo.groupBy('TripStops', 'trip_id');
    return Repo.all('Trips').filter(function (t) {
      if (t.driver_id !== userId || t.status === 'cancelled' || !t.departed_at) return false;
      var s = stops[t.trip_id] || [];
      return s.length && s.some(function (x) { return !x.delivered_at; });
    });
  },

  /**
   * The drivers on the road and their last position. Distribution and the admin: every driver (trips and customers'
   * orders); a branch manager: only the drivers with a stop still to deliver at their shops (only those stops).
   */
  map: function (session) {
    // distribution, the admin and the car park manager follow every driver; a branch manager only those coming to their shops
    var all = Perm.has(session, 'trips.save') || Perm.has(session, 'fleet.list') || session.role === 'admin';
    var myShops = all ? null : Branches.of(session);
    var cache = CacheService.getScriptCache();
    var names = {};
    Repo.all('Parties').forEach(function (p) { if (p.kind === 'shop') names[p.party_id] = p.name; });
    var orders = {};
    Repo.all('Orders').forEach(function (o) { orders[o.order_id] = o; });
    var stopsOf = Repo.groupBy('TripStops', 'trip_id');
    var out = [];
    var logs = Repo.all('VehicleLogs');
    Repo.all('Users').filter(function (u) { return u.role === 'driver' && u.active === true; }).forEach(function (u) {
      var trips = Trips.activeOf(u.user_id).map(function (t) {
        var stops = (stopsOf[t.trip_id] || []).sort(function (a, b) { return Number(a.seq) - Number(b.seq); }).map(function (s) {
          var o = orders[s.order_id] || {};
          return { shop_id: o.shop_party_id || '', shop: names[o.shop_party_id] || o.customer_name || '', delivered: !!s.delivered_at };
        });
        if (myShops) stops = stops.filter(function (s) { return myShops.indexOf(s.shop_id) >= 0; });
        return { trip_id: t.trip_id, vehicle: t.vehicle || '', stops: stops };
      }).filter(function (t) { return !myShops || t.stops.some(function (s) { return !s.delivered; }); });
      var online = all ? Repo.all('OnlineOrders').filter(function (o) { return o.driver === u.user_id && o.status === 'out'; }).map(function (o) { return o.no; }) : [];
      var shift = all ? Fleet.onShift(u.user_id, logs) : null;
      if (!trips.length && !online.length && !shift) return;
      var pos = null;
      try { pos = JSON.parse(cache.get('drv_at_' + u.user_id) || 'null'); } catch (e) { pos = null; }
      out.push({ id: u.user_id, name: u.display_name, vehicle: shift ? String(shift.plate) : (trips[0] || {}).vehicle || String(u.vehicle || ''), pos: pos,
        shift_at: shift ? shift.at : '',
        trips: trips.map(function (t) { return { trip_id: t.trip_id, stops: t.stops.map(function (s) { return { shop: s.shop, delivered: s.delivered }; }) }; }), online: online });
    });
    // the vehicles not with a driver on the road: their last known place (for who follows every vehicle)
    var busy = {};
    out.forEach(function (d) { if (d.vehicle) busy[String(d.vehicle)] = true; });
    var users = {};
    Repo.all('Users').forEach(function (u) { users[u.user_id] = u.display_name; });
    var parked = !all ? [] : Repo.all('Vehicles').filter(function (v) { return v.active !== false && v.last_lat !== '' && v.last_lat !== undefined && !busy[String(v.plate)]; })
      .map(function (v) { return { plate: String(v.plate), model: v.model || '', pos: { lat: Number(v.last_lat), lng: Number(v.last_lng), at: v.last_at }, by: users[v.last_by] || '' }; });
    return { drivers: out, parked: parked };
  },

  drivers: function () {
    var last = {}, at = {};
    Repo.all('Trips').forEach(function (t) {
      if (!t.vehicle) return;
      var k = String(t.departed_at || t.created_at || '');
      if (!at[t.driver_id] || k > at[t.driver_id]) { at[t.driver_id] = k; last[t.driver_id] = String(t.vehicle); }
    });
    return Repo.all('Users').filter(function (u) { return u.role === 'driver' && u.active === true; })
      .map(function (u) { return { user_id: u.user_id, name: u.display_name, vehicle: last[u.user_id] || String(u.vehicle || '') }; });
  }
};

/** Phone messages of the trips. */
Notify.tripAssigned = function (trip, n) {
  Push.toUsers([trip.driver_id], {
    ar: { title: 'رحلة جديدة ' + trip.trip_id, body: n + ' محل' }, en: { title: 'New trip ' + trip.trip_id, body: n + ' shop(s)' },
    page: 'trips', badge: 1 });
};
Notify.orderDelivered = function (o) {
  var cashiers = Repo.all('Users').filter(function (u) { return u.active === true && String(u.shop || '') === o.shop_party_id; })
    .map(function (u) { return u.user_id; });
  Push.toUsers(cashiers, {
    ar: { title: 'وصلت الطلبية ' + o.order_no, body: 'أكّد استلامها' }, en: { title: 'Order ' + o.order_no + ' delivered', body: 'Confirm the receipt' },
    page: 'orders', badge: 1 });
};
