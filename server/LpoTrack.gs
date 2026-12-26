/**
 * LpoTrack.gs – what became of the purchase orders («متابعة الأوامر»): received in full, in part, not at all, refused.
 *
 * The state comes from the receipts that name the order. Purchasing may put another state by hand (goods that came
 * without naming the order, goods refused, an order that will not come): it is a mark on the order only
 * (LPOs.track, track_by, track_at, track_note). No movement is written, the stock and the accounts do not change.
 * The marks never replace the manager's approval: only an approved order takes one.
 */
/** Marks that end an order: it is not offered on receiving any more. 'open' takes the mark (and «إغلاق الباقي») away. */
var LPO_TRACK_ENDS = ['received', 'cancelled', 'refused'];

var LpoTrack = {
  /** Ended by hand? */
  ended: function (l) { return LPO_TRACK_ENDS.indexOf(String(l.track || '')) >= 0; },

  /** Changes whenever the state is changed by hand: a screen read before that does not overwrite it. */
  stamp: function (l) { return [l.track || '', l.track_at || '', l.closed_at || ''].join('|'); },

  /** 'submitted' | 'rejected' (by the manager) | of an approved one: 'none' | 'partial' | 'received' | 'cancelled' | 'refused' | 'closed' (the rest closed by the store). */
  stateOf: function (l, lines) {
    if (l.status !== 'approved') return l.status;
    if (lines.length && lines.every(function (x) { return x.left === 0; })) return 'received';      // what really came wins over a mark
    if (LpoTrack.ended(l)) return l.track;
    if (l.closed_at) return 'closed';
    return lines.some(function (x) { return x.got > 0; }) ? 'partial' : 'none';
  },

  /** What the receipts brought of each line, in the line's unit; an item on two lines fills the first, then the next. got '' = cannot be known (no item, or a unit without factor). */
  linesOf: function (l, rows, named) {
    var last = {}, rest = {};
    rows.forEach(function (x, i) { if (x.item_id) last[x.item_id] = i; });
    return rows.map(function (x, i) {
      var r = { line: Number(x.line), item_id: x.item_id || '', description: x.description, item_text: x.item_text || '', unit: x.unit, qty: Number(x.qty) || 0, got: '', left: '' };
      var f = x.item_id ? Packs.factor(Repo.find('Items', 'item_id', x.item_id), x.unit) : 0;
      if (!f) return r;
      if (rest[x.item_id] === undefined) rest[x.item_id] = named[String(l.lpo_no) + '|' + x.item_id] || 0;
      var take = last[x.item_id] === i ? rest[x.item_id] : Math.min(rest[x.item_id], r.qty * f);
      rest[x.item_id] -= take;
      r.got = Util.round(take / f);
      r.left = Util.round(Math.max(0, r.qty - r.got));
      return r;
    });
  },

  /** The items the manager refused, no longer on the approved order (from the notes; one taken back or ordered again is not refused). */
  refusedOf: function (rows, notes) {
    var by = {}, on = {};
    rows.forEach(function (x) { on[Util.key(LpoReview.nameOf(x))] = true; });
    (notes || []).forEach(function (n) {
      if (n.kind === 'reject') by[Util.key(n.item)] = { item: n.item, note: n.note || '', by: n.user_id };
      else if (n.kind === 'restore') delete by[Util.key(n.item)];
    });
    return Object.keys(by).filter(function (k) { return !on[k]; }).map(function (k) { return by[k]; });
  },

  /** Every order sent (the last 500) with its state and lines. Who writes orders sees their own; whoever approves, or only reads, sees all. */
  list: function (session) {
    var all = Repo.all('LPOs').filter(function (l) {
      return (l.status === 'submitted' || l.status === 'approved' || l.status === 'rejected') && (Perm.has(session, 'lpo.decide') || Lpo.sees(session, l));
    }).sort(function (a, b) { return (Number(b.lpo_no) || 0) - (Number(a.lpo_no) || 0); }).slice(0, 500);
    var rows = Repo.groupBy('LPOLines', 'lpo_id'), notes = LpoReview.notesBy(), named = {}, loose = {};
    Repo.all('Movements').forEach(function (m) {
      if (m.kind !== 'RECEIPT' || m.status === 'deleted' || m.status === 'cancelled') return;
      if (m.lpo_no) { var k = String(m.lpo_no) + '|' + m.item_id; named[k] = (named[k] || 0) + (Number(m.qty) || 0); }
      else { var s = m.party_id + '|' + m.item_id; (loose[s] = loose[s] || []).push([String(m.date), Number(m.qty) || 0, m.doc_no || '']); }
    });
    return { orders: all.map(function (l) {
      var mine = (rows[l.lpo_id] || []).slice().sort(function (a, b) { return Number(a.line) - Number(b.line); });
      var lines = LpoTrack.linesOf(l, mine, named), state = LpoTrack.stateOf(l, lines);
      // receipts of the same supplier and item since the order that name no order: a hint to put the state right, never counted
      if (l.status === 'approved' && state !== 'received') lines.forEach(function (x) {
        if (x.left === '' || x.left <= 0) return;
        var f = Packs.factor(Repo.find('Items', 'item_id', x.item_id), x.unit);
        var r = (loose[l.party_id + '|' + x.item_id] || []).filter(function (y) { return y[0] >= String(l.date); }).sort(function (a, b) { return a[0].localeCompare(b[0]); })[0];
        if (r) x.loose = { date: r[0], qty: Util.round(r[1] / f), doc_no: r[2] };
      });
      return { lpo_id: l.lpo_id, lpo_no: l.lpo_no, date: l.date, delivery_date: l.delivery_date, party_id: l.party_id, total: Number(l.total) || 0,
        created_by: l.created_by, decided_by: l.decided_by, decided_at: l.decided_at, decision_note: l.decision_note, status: l.status,
        state: state, stamp: LpoTrack.stamp(l), track: l.track || '', track_by: l.track_by || '', track_at: l.track_at || '', track_note: l.track_note || '',
        closed_by: l.closed_by || '', closed_at: l.closed_at || '', lines: lines, refused: l.status === 'approved' ? LpoTrack.refusedOf(mine, notes[l.lpo_id]) : [] };
    }) };
  },

  /**
   * Purchasing puts the state of approved orders by hand. p: {orders: [{lpo_id, stamp}], state: received | cancelled | refused | open, note}
   * open: back to what the receipts say, and offered on receiving again. All the orders or none.
   */
  set: function (session, p) {
    return withLock(function () {
      var state = String(p.state || ''), note = Util.clean(p.note).slice(0, 300), now = Util.nowIso();
      Util.require(state === 'open' || LPO_TRACK_ENDS.indexOf(state) >= 0, 'lpo_track_invalid');
      Util.require(note || (state !== 'cancelled' && state !== 'refused'), 'reason_required');
      var todo = (p.orders || []).map(function (o) {
        var l = Repo.find('LPOs', 'lpo_id', o.lpo_id);
        Util.require(l, 'not_found');
        Util.require(Perm.has(session, 'lpo.decide') || Lpo.sees(session, l), 'forbidden');
        Util.require(l.status === 'approved', 'lpo_not_approved', l.lpo_no);
        Util.require(LpoTrack.stamp(l) === String(o.stamp), 'lpo_changed');
        return l;
      });
      Util.require(todo.length > 0, 'nothing_to_save');
      todo.forEach(function (l) {
        var ch = { track: state === 'open' ? '' : state, track_by: session.user_id, track_at: now, track_note: note };
        if (state === 'open') { ch.closed_by = ''; ch.closed_at = ''; }
        Repo.update('LPOs', 'lpo_id', l.lpo_id, ch);
        Audit.log(session.user_id, 'lpo_track', 'LPOs', l.lpo_id, { track: l.track || '', closed_at: l.closed_at || '' }, { lpo_no: l.lpo_no, track: state, note: note });
      });
      return { done: todo.length, version: Version.bump() };
    });
  }
};
