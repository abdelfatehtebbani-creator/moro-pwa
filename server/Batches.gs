/**
 * Batches.gs – what is left of each expiry date, worked out from the movements (nothing new to type).
 *
 * The stock on hand is the latest receipts: going back from the newest dated inflow (a receipt, an
 * opening balance, a production output…), each one covers part of the balance until all of it is
 * covered, and each part keeps the expiry of the inflow it came from (the older stock was used first).
 *   17 bags in stock, received 5 (31-Mar-28) today, 4 (31-Mar-28) and 8 (31-Mar-28) before,
 *   and 4 (22-Nov-28) last month  →  17 bags 31-Mar-28.
 * Inflows without a date (returns from a department, adjustments) do not cover the stock: what comes
 * back came from earlier receipts.
 * A count that corrects the expiry (Balances.expiry_reset) is the oldest batch: what was counted, with
 * the counted date; only inflows after the count come before it.
 */
var INFLOW_KINDS = ['RECEIPT', 'OPENING', 'DEPT_RETURN', 'PROD_OUTPUT', 'ADJUST', 'SHOP_RETURN'];

var Batches = {
  /** {item_id: [{expiry, qty}]} nearest expiry first, only the quantities still in stock. */
  all: function () {
    var ins = {};
    Repo.all('Movements').forEach(function (m) {
      var q = Number(m.qty) || 0;
      var expiry = Util.isDate(String(m.expiry || '')) ? String(m.expiry) : '';
      if (m.status === 'deleted' || q <= 0 || !expiry || INFLOW_KINDS.indexOf(m.kind) < 0) return;
      (ins[m.item_id] = ins[m.item_id] || []).push({ date: String(m.date), id: String(m.movement_id), qty: q, expiry: expiry });
    });
    var out = {};
    Repo.all('Balances').forEach(function (b) {
      var balance = Number(b.qty) || 0;
      if (balance <= 0) return;
      var reset = Util.isDate(String(b.expiry_reset || '')) ? String(b.expiry_reset) : '';
      var on = String(b.expiry_reset_on || '');
      // newest first; a count that set the expiry stands for everything received up to its date
      var list = (ins[b.item_id] || []).filter(function (m) { return !reset || m.date > on; })
        .sort(function (a, c) { return a.date === c.date ? (a.id < c.id ? 1 : -1) : (a.date < c.date ? 1 : -1); });
      if (reset) list.push({ expiry: reset, qty: Number(b.expiry_reset_qty) || balance });
      if (!list.length) return;
      var kept = {}, left = balance, last = '';
      for (var i = 0; i < list.length && left > 0; i++) {
        var x = Math.min(left, list[i].qty);
        kept[list[i].expiry] = Util.round((kept[list[i].expiry] || 0) + x);
        left = Util.round(left - x);
        last = list[i].expiry;
      }
      // more in stock than all the dated inflows (old data): the rest is as old as the oldest batch
      if (left > 0) kept[last] = Util.round(kept[last] + left);
      out[b.item_id] = Object.keys(kept).filter(function (e) { return kept[e] > 0; }).sort()
        .map(function (e) { return { expiry: e, qty: kept[e] }; });
    });
    return out;
  },

  /** What is in stock past its expiry: {item_id: {qty, expiry (the oldest)}} (only the items that have some). */
  expired: function (batches) {
    var b = batches || Batches.all(), today = Util.today(), out = {};
    Object.keys(b).forEach(function (id) {
      b[id].forEach(function (x) {
        if (!x.expiry || x.expiry >= today || !(x.qty > 0)) return;
        var o = out[id] = out[id] || { qty: 0, expiry: x.expiry };
        o.qty = Util.round(o.qty + x.qty);
        if (x.expiry < o.expiry) o.expiry = x.expiry;
      });
    });
    return out;
  },

  /**
   * Expired stock is not handed out (to a department or a shop): the oldest stock goes out first, and it is past
   * its date. The storekeeper checks the date: corrects it when it was typed wrong (fixExpiry), or records the
   * disposal of what expired (disposeExpired); then the item goes out again.
   */
  requireFresh: function (ids, expired) {
    var ex = expired || Batches.expired();
    (ids || []).forEach(function (id) {
      var x = ex[id];
      if (!x) return;
      var it = Repo.find('Items', 'item_id', id) || { name: id, unit: '' };
      throw new AppError('stock_expired', it.name + ' (' + x.qty + ' ' + (it.unit || '') + ', ' + x.expiry + ')');
    });
  },

  /** The storekeeper's correction of an expiry typed wrong: every inflow of the item with that date. p: {item_id, from, to} */
  fixExpiry: function (session, p) {
    Util.require(Util.isDate(String(p.from || '')) && Util.isDate(String(p.to || '')) && p.from !== p.to, 'expiry_invalid');
    Stores.requireItem(session, p.item_id, 'receive');
    return withLock(function () {
      var n = 0, now = Util.nowIso();
      Repo.all('Movements').forEach(function (m) {
        if (m.item_id !== p.item_id || m.status === 'deleted' || String(m.expiry) !== p.from || INFLOW_KINDS.indexOf(m.kind) < 0 || !(Number(m.qty) > 0)) return;
        Repo.update('Movements', 'movement_id', m.movement_id, { expiry: p.to, updated_by: session.user_id, updated_at: now });
        n++;
      });
      var b = Repo.find('Balances', 'item_id', p.item_id);
      var ch = {};
      if (b && String(b.expiry_reset) === p.from) ch.expiry_reset = p.to;
      if (b && String(b.last_expiry) === p.from) ch.last_expiry = p.to;
      if (Object.keys(ch).length) { Repo.update('Balances', 'item_id', p.item_id, ch); n++; }
      Util.require(n, 'not_found');
      Repo.all('Disposals').forEach(function (d) {
        if (d.item_id === p.item_id && d.status === 'pending' && String(d.expiry) === p.from)
          Repo.update('Disposals', 'disposal_id', d.disposal_id, { status: 'cancelled', decided_by: session.user_id, decided_at: now, decision_note: 'Expiry corrected to ' + p.to });
      });
      Audit.log(session.user_id, 'expiry_fix', 'Items', p.item_id, { expiry: p.from }, { expiry: p.to, rows: n });
      return { changed: n, version: Version.bump() };
    });
  },

  /** How much of an item is past `upTo` (and past today) now. */
  expiredUpTo: function (id, upTo) {
    var today = Util.today();
    return Util.round((Batches.all()[id] || []).filter(function (y) { return y.expiry && y.expiry <= upTo && y.expiry < today; })
      .reduce(function (a, y) { return a + y.qty; }, 0));
  },

  /** The storekeeper asks to throw away what expired of an item; distribution approves it (Batches.decideDisposal).
   *  p: {item_id, expiry, note, client_id}. One request waiting per item. */
  disposeExpired: function (session, p) {
    var it = Repo.find('Items', 'item_id', p.item_id);
    Util.require(it, 'not_found', p.item_id);
    Perm.canKind(session, 'DISPOSAL');
    Stores.require(session, Stores.of(it), Stores.opOfKind('DISPOSAL'));
    var x = Batches.expired()[p.item_id];
    Util.require(x, 'nothing_to_save');
    var upTo = String(p.expiry || x.expiry);
    var q = Batches.expiredUpTo(p.item_id, upTo);
    Util.require(q > 0, 'nothing_to_save');
    return withLock(function () {
      var cid = Util.clean(p.client_id);
      var open = Repo.all('Disposals').filter(function (d) { return d.item_id === p.item_id && d.status === 'pending' || (cid && d.client_id === cid); })[0];
      if (open) return { disposal: Batches.disposalView(open), duplicate: true, version: Version.get() };
      var d = { disposal_id: 'DS' + Util.pad(Settings.next('seq_disposal', 0), 5), item_id: p.item_id, expiry: upTo, qty: q, unit: it.unit,
        note: Util.clean(p.note), status: 'pending', requested_by: session.user_id, requested_at: Util.nowIso(),
        decided_by: '', decided_at: '', decision_note: '', movement_id: '', client_id: cid };
      Repo.append('Disposals', [d]);
      Audit.log(session.user_id, 'disposal_request', 'Disposals', d.disposal_id, null, { item_id: d.item_id, qty: q, expiry: upTo });
      var body = it.name + ' · ' + q + ' ' + it.unit + ' · ' + upTo + ' · ' + session.display_name;
      Push.toUsers(Push.usersWith('stock.disposalDecide').filter(function (u) { return u !== session.user_id; }), {
        ar: { title: 'طلب إتلاف بانتظار اعتمادك', body: body }, en: { title: 'A disposal awaits your approval', body: body }, page: 'dashboard' });
      return { disposal: Batches.disposalView(d), version: Version.bump() };
    });
  },

  /** Distribution approves (one DISPOSAL of what is still past that date, the stock goes down) or refuses (a reason). */
  decideDisposal: function (session, p) {
    var ok = p.approve === true;
    var note = Util.clean(p.note);
    Util.require(ok || note, 'reason_required');
    return withLock(function () {
      var d = Repo.find('Disposals', 'disposal_id', p.disposal_id);
      Util.require(d, 'not_found', p.disposal_id);
      Util.require(d.status === 'pending', 'disposal_decided');
      var it = Repo.find('Items', 'item_id', d.item_id) || {};
      var ch = { decided_by: session.user_id, decided_at: Util.nowIso(), decision_note: note };
      if (ok) {
        // what is past that date now (a date corrected meanwhile, an earlier disposal): nothing left, nothing to throw away
        var q = Batches.expiredUpTo(d.item_id, String(d.expiry));
        if (q > 0) {
          var saved = Movements.save(session, { movements: [{ client_id: 'disposal-' + d.disposal_id, kind: 'DISPOSAL', date: Util.today(), party_id: '',
            item_id: d.item_id, qty: q, unit: it.unit || d.unit, expiry: String(d.expiry),
            purpose: 'Expired ' + d.expiry + ' (' + d.disposal_id + ')' }] }, null, '_checked');
          ch.movement_id = saved.saved[0].movement_id;
          ch.qty = q;
          ch.status = 'approved';
        } else ch.status = 'cancelled';
      } else ch.status = 'rejected';
      Repo.update('Disposals', 'disposal_id', d.disposal_id, ch);
      Audit.log(session.user_id, 'disposal_' + ch.status, 'Disposals', d.disposal_id, { status: 'pending' }, ch);
      if (d.requested_by !== session.user_id) {
        var body = (it.name || d.item_id) + ' · ' + (ch.qty || d.qty) + ' ' + d.unit + (note ? ' · ' + note : '');
        var ar = { approved: 'اعتُمد الإتلاف', rejected: 'رُفض طلب الإتلاف', cancelled: 'لا كمية منتهية للإتلاف' }[ch.status];
        var en = { approved: 'Disposal approved', rejected: 'Disposal refused', cancelled: 'Nothing expired to dispose of' }[ch.status];
        Push.toUsers([d.requested_by], { ar: { title: ar, body: body }, en: { title: en, body: body }, page: 'dashboard' });
      }
      return { disposal: Batches.disposalView(Repo.find('Disposals', 'disposal_id', d.disposal_id)), version: Version.bump() };
    });
  },

  disposalView: function (d) {
    var u = Repo.find('Users', 'user_id', d.requested_by) || {};
    return { disposal_id: d.disposal_id, item_id: d.item_id, expiry: String(d.expiry), qty: Number(d.qty) || 0, unit: d.unit, note: d.note,
      status: d.status, requested_by: d.requested_by, requested_name: u.display_name || d.requested_by, requested_at: String(d.requested_at),
      decision_note: d.decision_note };
  },

  /** The requests waiting, for who asks or approves (the bootstrap). */
  disposals: function (session) {
    if (!Perm.has(session, 'stock.disposeExpired') && !Perm.has(session, 'stock.disposalDecide')) return [];
    return Repo.all('Disposals').filter(function (d) { return d.status === 'pending'; }).map(Batches.disposalView);
  },

  /** Nearest expiry of the stock on hand of each item ('' when none). */
  nearest: function (batches) {
    var out = {};
    Object.keys(batches).forEach(function (id) {
      var d = batches[id].filter(function (x) { return x.expiry; })[0];
      out[id] = d ? d.expiry : '';
    });
    return out;
  }
};
