/**
 * Loading.gs – the loading list of the distribution helpers (they load the shops' orders for the drivers).
 *
 *   The approved shop orders of a delivery day, read only: in total by item, and in detail by shop.
 *   A helper writes a note on an item or a shop (seen by the distribution manager, who replies or closes it)
 *   and marks a shop "loaded" when its order is on the truck. Nothing of the orders themselves changes here.
 *
 *   LoadNotes: one row per note. LoadMarks: one row per day and shop (a mark taken off stays, inactive).
 */
var Loading = {
  /** The approved orders still to be delivered, by delivery day. */
  orders: function () {
    return Repo.all('Orders').filter(function (o) { return o.status === 'approved' && !o.delivered_at; });
  },

  name: function (id) { var u = id ? Repo.find('Users', 'user_id', id) : null; return u ? (u.display_name || u.username || id) : (id || ''); },

  /** p: {day}. The day's shops with their lines, the notes and the marks; days: the days that have orders. */
  list: function (session, p) {
    p = p || {};
    var all = Loading.orders();
    var days = {};
    all.forEach(function (o) { var d = String(o.delivery_date || '').slice(0, 10); if (d) days[d] = true; });
    var dayList = Object.keys(days).sort();
    var today = Util.today();
    var day = String(p.day || '').slice(0, 10);
    if (!day || !days[day]) day = days[today] ? today : (dayList.filter(function (d) { return d >= today; })[0] || dayList[dayList.length - 1] || today);
    var shops = {};
    all.filter(function (o) { return String(o.delivery_date || '').slice(0, 10) === day; }).forEach(function (o0) {
      var o = Orders.view(o0);
      var s = shops[o.shop_party_id] || (shops[o.shop_party_id] = { shop_party_id: o.shop_party_id,
        shop_name: (Repo.find('Parties', 'party_id', o.shop_party_id) || {}).name || o.shop_party_id, orders: [], lines: [] });
      s.orders.push({ order_id: o.order_id, order_no: o.order_no, kind: o.kind || 'normal', ready: o.status === 'ready', trip_id: o.trip_id || '', loaded_at: o.loaded_at || '' });
      o.lines.forEach(function (l) {
        if (['removed', 'cancelled', 'unavailable'].indexOf(l.status) >= 0) return;
        var q = l.handed_qty > 0 ? l.handed_qty : (l.approved_qty === '' ? l.qty : l.approved_qty);
        if (!(q > 0)) return;
        s.lines.push({ order_no: o.order_no, item_id: l.item_id || '', description: l.item_id ? '' : l.description, qty: q, unit: l.unit || '',
          prepared: l.status !== 'open' && l.status !== 'partial' });
      });
    });
    var marks = {};
    Repo.all('LoadMarks').forEach(function (m) { if (String(m.day) === day && m.active === true) marks[m.shop_party_id] = { by: Loading.name(m.marked_by), at: m.marked_at }; });
    var list = Object.keys(shops).map(function (k) { var s = shops[k]; s.mark = marks[k] || null; return s; })
      .sort(function (a, b) { return String(a.shop_name).localeCompare(String(b.shop_name)); });
    var notes = Repo.all('LoadNotes').filter(function (n) { return String(n.day) === day; }).map(Loading.viewNote).reverse();
    return { day: day, days: dayList, shops: list, notes: notes,
      can: { note: Perm.has(session, 'loading.note'), mark: Perm.has(session, 'loading.mark'), reply: Perm.has(session, 'loading.reply') } };
  },

  viewNote: function (n) {
    return { note_id: n.note_id, day: String(n.day), kind: n.kind, ref: n.ref, text: n.text, by: Loading.name(n.created_by), at: n.created_at,
      status: n.status || 'open', reply: n.reply || '', reply_by: Loading.name(n.replied_by), reply_at: n.replied_at || '' };
  },

  /** A helper's note on an item or a shop of a day. p: {day, kind: 'item'|'shop', ref, text, client_id}. */
  note: function (session, p) {
    var day = String(p.day || '').slice(0, 10), kind = Util.clean(p.kind), ref = Util.clean(p.ref), text = Util.clean(p.text);
    Util.require(/^\d{4}-\d{2}-\d{2}$/.test(day) && (kind === 'item' || kind === 'shop') && ref, 'bad_request');
    Util.require(text, 'note_required');
    return withLock(function () {
      var cid = Util.clean(p.client_id);
      if (cid) { var dup = Repo.find('LoadNotes', 'client_id', cid); if (dup) return { note: Loading.viewNote(dup), duplicate: true }; }
      var row = { note_id: 'LN' + Util.pad(Settings.next('seq_load_note', 0), 5), day: day, kind: kind, ref: ref, text: text.slice(0, 500),
        created_by: session.user_id, created_at: Util.nowIso(), status: 'open', reply: '', replied_by: '', replied_at: '', client_id: cid };
      Repo.append('LoadNotes', [row]);
      Audit.log(session.user_id, 'load_note', 'LoadNotes', row.note_id, null, { day: day, kind: kind, ref: ref });
      var what = kind === 'shop' ? ((Repo.find('Parties', 'party_id', ref) || {}).name || ref) : ((Repo.find('Items', 'item_id', ref) || {}).name || ref);
      OrderNotify.send(Push.usersWith('loading.reply'), session, 'loadlist', ['ملاحظة تحميل: ' + what, text.slice(0, 120)], ['Loading note: ' + what, text.slice(0, 120)]);
      return { note: Loading.viewNote(row), version: Version.bump() };
    });
  },

  /** The distribution manager answers a note, or closes it. p: {note_id, reply, close}. */
  reply: function (session, p) {
    return withLock(function () {
      var n = Repo.find('LoadNotes', 'note_id', Util.clean(p.note_id));
      Util.require(n, 'not_found');
      var ch = { replied_by: session.user_id, replied_at: Util.nowIso() };
      if (Util.clean(p.reply)) ch.reply = Util.clean(p.reply).slice(0, 500);
      ch.status = p.close === false ? 'open' : (p.close ? 'closed' : (n.status || 'open'));
      var res = Repo.update('LoadNotes', 'note_id', n.note_id, ch);
      Audit.log(session.user_id, 'load_note_reply', 'LoadNotes', n.note_id, res.before, res.after);
      if (n.created_by !== session.user_id) OrderNotify.send([n.created_by], session, 'loadlist', ['رد على ملاحظتك', ch.reply || (ch.status === 'closed' ? 'أُغلقت' : '')],
        ['Reply to your note', ch.reply || (ch.status === 'closed' ? 'Closed' : '')]);
      return { note: Loading.viewNote(res.after), version: Version.bump() };
    });
  },

  /** A shop's order of the day is on the truck (on: true), or not any more (on: false). p: {day, shop, on}. */
  mark: function (session, p) {
    var day = String(p.day || '').slice(0, 10), shop = Util.clean(p.shop);
    Util.require(/^\d{4}-\d{2}-\d{2}$/.test(day) && shop, 'bad_request');
    return withLock(function () {
      var now = Util.nowIso(), on = p.on !== false;
      var m = Repo.all('LoadMarks').filter(function (x) { return String(x.day) === day && x.shop_party_id === shop; })[0];
      if (m) Repo.updateWhere('LoadMarks', function (x) { return String(x.day) === day && x.shop_party_id === shop; }, { active: on, marked_by: session.user_id, marked_at: now });
      else Repo.append('LoadMarks', [{ day: day, shop_party_id: shop, active: on, marked_by: session.user_id, marked_at: now }]);
      Audit.log(session.user_id, on ? 'load_mark' : 'load_unmark', 'LoadMarks', day + '/' + shop, null, { on: on });
      return { mark: on ? { by: Loading.name(session.user_id), at: now } : null, version: Version.bump() };
    });
  }
};
