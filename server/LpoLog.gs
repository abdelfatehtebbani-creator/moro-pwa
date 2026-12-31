/**
 * LpoLog.gs – the history of the purchase orders («سجل الأوامر»): where each one is now and since when, and every step of one
 * order: when, who, what, and the state after it.
 *
 * Nothing is written for it but the sending to the supplier (Lpo.sent): the steps are read from the audit log, the notes
 * between the manager and the writer (LpoNotes) and the receipts that name the order. So the older orders have theirs too.
 */
var LpoLog = {
  /** p: {lpo_id} the steps of one order; without it, the orders. */
  get: function (session, p) { return p && p.lpo_id ? LpoLog.one(session, p.lpo_id) : LpoLog.list(session); },

  /** Who writes orders sees their own; whoever approves sees all but the others' drafts; a reader every order sent. */
  sees: function (session, l) {
    if (l.created_by === session.user_id) return true;
    if (!Perm.has(session, 'lpo.decide')) return Lpo.sees(session, l);
    return l.status !== 'draft' && (l.status !== 'cancelled' || !!l.submitted_at);
  },

  receipts: function (each) {
    ['Movements', 'Archive'].forEach(function (s) {
      Repo.all(s).forEach(function (m) { if (m.kind === 'RECEIPT' && m.lpo_no && m.status !== 'deleted' && m.status !== 'cancelled') each(m); });
    });
  },

  /** The last 500 orders: state, who has it (manager, purchasing, store, '' when it ended) and since when. */
  list: function (session) {
    var all = Repo.all('LPOs').filter(function (l) { return LpoLog.sees(session, l); })
      .sort(function (a, b) { return (Number(b.lpo_no) || 0) - (Number(a.lpo_no) || 0) || String(b.lpo_id).localeCompare(String(a.lpo_id)); }).slice(0, 500);
    var rows = Repo.groupBy('LPOLines', 'lpo_id'), notes = LpoReview.notesBy(), named = {}, came = {}, shown = {};
    LpoLog.receipts(function (m) {
      var no = String(m.lpo_no), k = no + '|' + m.item_id, at = String(m.created_at || m.date);
      named[k] = (named[k] || 0) + (Number(m.qty) || 0);
      if (at > (came[no] || '')) came[no] = at;
    });
    return { orders: all.map(function (l) {
      var mine = rows[l.lpo_id] || [], said = notes[l.lpo_id] || [], open = LpoReview.questions(l, said), state, at, since;
      if (l.status === 'submitted') {
        state = open.length ? 'asked' : 'submitted'; at = open.length ? 'purchasing' : 'manager';
        since = l.submitted_at;
        if (open.length) since = open[0].created_at;
        else said.forEach(function (n) { if ((n.kind === 'withdraw' || (!n.kind && n.user_id === l.created_by)) && String(n.created_at) > String(since)) since = n.created_at; });
      } else if (l.status === 'approved') {
        state = LpoTrack.stateOf(l, LpoTrack.linesOf(l, mine, named));
        at = state === 'none' || state === 'partial' ? 'store' : '';
        since = state === 'none' ? l.decided_at : state === 'closed' ? l.closed_at : state === 'cancelled' || state === 'refused' ? l.track_at
          : came[String(l.lpo_no)] || l.track_at || l.decided_at;
      } else {
        state = l.status === 'cancelled' ? 'deleted' : l.status;
        at = state === 'deleted' ? '' : 'purchasing';
        since = l.status === 'rejected' ? l.decided_at : l.updated_at || l.created_at;
      }
      shown[l.party_id] = true;
      return { lpo_id: l.lpo_id, lpo_no: l.lpo_no, date: l.date, party_id: l.party_id, total: Number(l.total) || 0, created_by: l.created_by,
        state: state, at: at, since: since || '', items: mine.map(LpoReview.nameOf).join(' · ') };
    }), party_names: LpoReview.partyNames(shown) };
  },

  /**
   * The steps of an order, the first one first: [{at, by, what, state, …}]. what: draft, sent, resent, answered, edited, asked, said,
   * withdrawn, item_off, item_back, item_qty, refuse, unrefuse, split, moved, approved, rejected, deleted, to_supplier, received,
   * marked, closed, item_new, item_linked.
   */
  one: function (session, id) {
    var l = Repo.find('LPOs', 'lpo_id', id);
    Util.require(l, 'not_found');
    Util.require(LpoLog.sees(session, l), 'forbidden');
    var out = [], notes = LpoReview.notesBy()[id] || [];
    // rank: which of two steps of the same second came first
    var add = function (at, by, what, state, rank, over) { var e = Object.assign({ at: String(at || ''), by: by || '', what: what, state: state }, over); e.rank = rank; out.push(e); return e; };
    var read = function (s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
    var answers = {}, first = true;
    // the PostgreSQL server hands over this order's rows only (the audit log is big: read whole it would slow every request after)
    (typeof AUDIT_OF === 'function' ? AUDIT_OF(id) : Repo.all('Audit')).forEach(function (a) {
      if (a.entity_id !== id || (a.entity !== 'LPOs' && a.entity !== 'LPOLines')) return;
      var was = read(a.before), now = read(a.after) || {};
      if (a.action === 'lpo_save') { add(a.at, a.user_id, first ? 'draft' : 'draft_changed', 'draft', 0, { total: now.total, items: now.lines }); first = false; }
      else if (a.action === 'lpo_submit') {
        first = false;
        var back = was && was.status === 'submitted';
        var e = add(a.at, a.user_id, back ? 'answered' : was && was.status === 'rejected' ? 'resent' : 'sent', 'submitted', back ? 2 : 0, { total: now.total, items: now.lines });
        if (back) answers[a.at + '|' + a.user_id] = e;
      }
      else if (a.action === 'lpo_edit_sent') add(a.at, a.user_id, 'edited', '', 1, { total: now.total, changes: (now.changes || []).map(function (c) {
        return { kind: c.kind, item: c.item || '', a: c.qty_was === undefined ? c.from : c.qty_was, b: c.qty_now === undefined ? c.to : c.qty_now, unit: c.unit || '', note: c.note || '' }; }) });
      else if (a.action === 'lpo_approve') add(a.at, a.user_id, 'approved', 'approved', 3, { total: Number(now.total) || 0, signed: now.signed === true || !!now.sign_ref, since: now.submitted_at || '' });
      else if (a.action === 'lpo_reject') add(a.at, a.user_id, 'rejected', 'rejected', 3, { note: now.decision_note || '', since: now.submitted_at || '' });
      else if (a.action === 'lpo_cancel') add(a.at, a.user_id, 'deleted', 'deleted', 4);
      else if (a.action === 'lpo_sent') add(a.at, a.user_id, 'to_supplier', '', 4, { how: now.how || '' });
      else if (a.action === 'lpo_track') add(a.at, a.user_id, 'marked', now.track === 'open' ? '?' : now.track, 5, { mark: now.track, note: now.note || '' });
      else if (a.action === 'lpo_receipt_closed') add(a.at, a.user_id, 'closed', 'closed', 5);
      else if (a.action === 'lpo_line_linked' || a.action === 'lpo_line_item_new') add(a.at, a.user_id, a.action === 'lpo_line_linked' ? 'item_linked' : 'item_new', '', 4, { item: now.name || '', item_id: now.item_id || '' });
    });
    notes.forEach(function (n) {
      var mine = n.user_id === l.created_by, e = mine ? answers[n.created_at + '|' + n.user_id] : null;
      if (e) {      // what the writer changed and answered when sending the order back
        if (n.kind) (e.changes = e.changes || []).push({ kind: n.kind, item: n.item || '', a: n.qty_was, b: n.qty_now, unit: n.unit || '', note: n.note || '' }); else e.note = n.note;
        return;
      }
      var put = function (what, state, over) { add(n.created_at, n.user_id, what, state, 1, Object.assign({ item: n.item || '', note: n.note || '' }, over)); };
      if (!n.kind) put(mine ? 'said' : 'asked', mine ? 'submitted' : 'asked');
      else if (n.kind === 'withdraw') put('withdrawn', 'submitted');
      else if (n.kind === 'reject') put('item_off', '');
      else if (n.kind === 'restore') put('item_back', '');
      else if (n.kind === 'qty') put('item_qty', '', { a: n.qty_was, b: n.qty_now, unit: n.unit || '' });
      else if (n.kind === 'refuse' || n.kind === 'unrefuse' || n.kind === 'moved') put(n.kind, '');
      else if (n.kind === 'split') { add(n.created_at, n.user_id, 'split', 'submitted', 0, { note: n.note }); first = false; }
    });
    // before the audit log had it, or for a step it misses: the stamps of the order itself
    var has = function (list) { return out.some(function (e) { return list.indexOf(e.what) >= 0; }); };
    if (l.submitted_at && !has(['sent', 'resent', 'answered', 'split'])) add(l.submitted_at, l.created_by, 'sent', 'submitted', 0);
    if (l.decided_at && !has(['approved', 'rejected'])) add(l.decided_at, l.decided_by, l.status === 'rejected' ? 'rejected' : 'approved', l.status === 'rejected' ? 'rejected' : 'approved', 3, { note: l.decision_note || '', signed: l.signed === true || !!l.sign_ref });

    var by = {}, lines = Repo.groupBy('LPOLines', 'lpo_id')[id] || [], no = String(l.lpo_no);
    if (l.status === 'approved') LpoLog.receipts(function (m) {
      if (String(m.lpo_no) !== no) return;
      var at = String(m.created_at || m.date + 'T00:00:00'), k = [at, m.created_by, m.doc_no].join('|');
      var e = by[k] || (by[k] = add(at, m.created_by, 'received', '+', 4.5, { doc_no: m.doc_no || '', got: [] }));
      e.got.push({ item_id: m.item_id, item: (Repo.find('Items', 'item_id', m.item_id) || {}).name || m.item_id, qty: Number(m.qty) || 0, unit: m.unit });
    });
    out.sort(function (a, b) { return a.at.localeCompare(b.at) || a.rank - b.rank; });
    // the state after each step; the receipts add up
    var named = {}, state = 'draft', came = function () {
      var rows = LpoTrack.linesOf(l, lines, named);
      return rows.length && rows.every(function (x) { return x.left === 0; }) ? 'received' : rows.some(function (x) { return x.got > 0; }) || Object.keys(named).length ? 'partial' : 'approved';
    };
    out.forEach(function (e) {
      delete e.rank;
      if (e.what === 'received') {
        e.got.forEach(function (x) { var k = no + '|' + x.item_id; named[k] = (named[k] || 0) + x.qty; });
        e.state = came();
        e.left = LpoTrack.linesOf(l, lines, named).filter(function (x) { return x.left !== 0; }).map(LpoReview.nameOf);
      } else if (e.state === '?') e.state = came();
      state = e.state = e.state || state;
    });
    return { lpo_id: id, lpo_no: l.lpo_no, steps: out };
  }
};
