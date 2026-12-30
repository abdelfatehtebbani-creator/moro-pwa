/**
 * Cash.gs – cash purchases (petty cash): the purchasing officer writes a daily sheet of what was paid in cash
 * (shop materials, expenses, payments to suppliers) and sends it to the admin, like an LPO.
 *
 * The cash in hand is a running balance: what the admin hands over (CashFloat) less every sent or
 * approved sheet. A rejected sheet gives its money back to the balance until it is sent again.
 * Materials bought in cash are received in stock as usual (receive screen); a sheet only records the payment.
 * Bank transfers are not part of a cash sheet.
 * Status: draft → submitted → approved | rejected (a draft or rejected sheet can be edited and sent again)
 *         → settled: after buying, the purchasing officer records what was really paid per line (or «not bought»),
 *           with the invoice photo, and may add lines not in the request; the approved request stays as it was.
 *           A settled sheet takes only what was really paid from the cash; the difference goes back to the balance.
 */
var CASH_KINDS = ['material', 'expense', 'supplier'];

var Cash = {
  /** Cash in hand now: handed over − sheets sent or approved (excluding `except`, the sheet being written). */
  balance: function (except) {
    var inn = 0, out = 0;
    Repo.all('CashFloat').forEach(function (f) { inn += Number(f.amount) || 0; });
    Repo.all('CashSheets').forEach(function (s) { if (s.sheet_id !== except) out += Cash.spent(s); });
    return Util.round(inn - out);
  },

  /** What a sheet takes from the cash: its total while waiting, the approved lines once decided (0 for a draft or rejection),
      what was really paid once settled. */
  spent: function (s) {
    if (s.status === 'settled') return Number(s.settled_total) || 0;
    if (s.status === 'submitted') return Number(s.total) || 0;
    if (s.status === 'approved') return Number(s.approved_total === '' || s.approved_total === undefined ? s.total : s.approved_total) || 0;
    return 0;
  },

  /** The cash history: every hand-over (+) and every sent sheet (−), oldest first, with the balance after each. */
  ledger: function (session) {
    var rows = [];
    Repo.all('CashFloat').forEach(function (f) {
      rows.push({ at: f.created_at, date: f.date, kind: 'float', ref: f.entry_id, note: f.note, by: f.created_by, amount: Number(f.amount) || 0 });
    });
    Repo.all('CashSheets').forEach(function (s) {
      var out = Cash.spent(s);
      if (out) rows.push({ at: s.submitted_at || s.created_at, date: s.date, kind: 'sheet', ref: s.sheet_id, status: s.status, note: s.note,
        by: s.created_by, amount: -out });
    });
    rows.sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    var bal = 0;
    rows.forEach(function (r) { bal = Util.round(bal + r.amount); r.balance = bal; });
    return { rows: rows.reverse().slice(0, 500), balance: bal };
  },

  list: function (session, p) {
    var all = Repo.all('CashSheets').filter(function (s) { return s.status !== 'cancelled'; });
    if (!Perm.has(session, 'cash.decide')) all = all.filter(function (s) { return Cash.sees(session, s); });
    if (p && p.status) all = all.filter(function (s) { return s.status === p.status; });
    all.sort(function (a, b) { return String(b.sheet_id).localeCompare(String(a.sheet_id)); });
    // names typed before (shops, who received the money, who asked): offered while typing
    var names = { payee: {}, paid_by: {}, requested_by: {} };
    Repo.all('CashLines').forEach(function (x) { Object.keys(names).forEach(function (k) { if (x[k]) names[k][x[k]] = true; }); });
    Object.keys(names).forEach(function (k) { names[k] = Object.keys(names[k]).sort(); });
    return { sheets: all.slice(0, 500), balance: Cash.balance(), names: names,
      floats: Repo.all('CashFloat').sort(function (a, b) { return String(b.entry_id).localeCompare(String(a.entry_id)); }).slice(0, 50) };
  },

  /** User decision 2026-12-13: everyone who may open cash purchases sees every sheet, whoever wrote it
      (only its writer, or whoever approves, edits it). */
  sees: function (session, s) {
    return s.status !== 'cancelled';
  },

  get: function (session, p) {
    var s = Repo.find('CashSheets', 'sheet_id', p.sheet_id);
    Util.require(s, 'not_found');
    Util.require(Perm.has(session, 'cash.decide') || Cash.sees(session, s), 'forbidden');
    var lines = Repo.all('CashLines').filter(function (x) { return x.sheet_id === s.sheet_id; })
      .sort(function (a, b) { return Number(a.line) - Number(b.line); })
      // the supplier's name and the writer's name (MyFiles shows the sheet without MORO's lists)
      .map(function (x) { var o = {}; Object.keys(x).forEach(function (k) { o[k] = x[k]; }); var pt = x.party_id ? Repo.find('Parties', 'party_id', x.party_id) : null; o.party_name = pt ? pt.name : ''; return o; });
    var w = Repo.find('Users', 'user_id', s.created_by) || {};
    return { sheet: s, lines: lines, balance: Cash.balance(s.sheet_id), writer: w.display_name || s.created_by };
  },

  /**
   * p: {sheet_id?, date, note, submit,
   *     lines: [{kind, party_id, payee, item_id, description, amount, paid_by, requested_by, branch, qty, uom}]}
   * Laid out like the paper «Petty Cash Request Form»: supplier, branch (Factory / House / a shop), item, qty, UOM, total, remarks (paid_by).
   * party_id: a supplier (required for a supplier payment); payee: a shop or person not in the list.
   */
  save: function (session, p) {
    var res = withLock(function () {
      var cur = p.sheet_id ? Repo.find('CashSheets', 'sheet_id', p.sheet_id) : null;
      if (p.sheet_id) {
        Util.require(cur, 'not_found');
        // user decision 2026-12-13: another user may edit a draft / rejected sheet too; it is marked with their name
        Util.require(cur.status === 'draft' || cur.status === 'rejected', 'lpo_locked');
      }
      Util.require(Util.isDate(String(p.date || '')), 'date_invalid');
      var lines = (p.lines || []).map(function (x, i) {
        var kind = CASH_KINDS.indexOf(x.kind) >= 0 ? x.kind : 'expense';
        var amount = Util.num(x.amount);
        Util.require(amount !== null && amount > 0, 'amount_invalid', i + 1);
        var party = x.party_id ? Repo.find('Parties', 'party_id', x.party_id) : null;
        if (x.party_id) Util.require(party && party.kind === 'supplier', 'party_not_supplier', i + 1);
        if (kind === 'supplier') Util.require(party, 'party_not_supplier', i + 1);
        var item = x.item_id ? Repo.find('Items', 'item_id', x.item_id) : null;
        var desc = Util.clean(x.description) || (item ? item.name : '');
        Util.require(desc, 'name_required', i + 1);
        return { line: i + 1, kind: kind, party_id: party ? party.party_id : '', payee: party ? '' : Util.clean(x.payee),
                 item_id: item ? item.item_id : '', description: desc, amount: Util.round(amount),
                 paid_by: Util.clean(x.paid_by), requested_by: Util.clean(x.requested_by), status: '', reject_note: '',
                 branch: Util.clean(x.branch), qty: Util.num(x.qty) > 0 ? Util.num(x.qty) : '', uom: Util.clean(x.uom) };
      });
      Util.require(lines.length > 0, 'nothing_to_save');
      var total = Util.round(lines.reduce(function (s, x) { return s + x.amount; }, 0));
      var now = Util.nowIso();
      var row = { date: String(p.date), note: Util.clean(p.note), total: total, status: p.submit ? 'submitted' : 'draft',
        // the cash in hand when it was sent (printed as "cash on hand")
        opening: p.submit ? Cash.balance(cur ? cur.sheet_id : '') : '',
        // who sent it for approval: their signature goes above «Procurement Manager»
        submitted_at: p.submit ? now : '', submitted_by: p.submit ? session.user_id : '', decided_by: '', decided_at: '', decision_note: '', approved_total: '', updated_at: now };
      if (cur && cur.created_by !== session.user_id) { row.edited_by = session.user_id; row.edited_at = now; }
      var id;
      if (cur) {
        id = cur.sheet_id;
        Repo.update('CashSheets', 'sheet_id', id, row);
        var keep = Repo.all('CashLines').filter(function (x) { return x.sheet_id !== id; });
        Repo.replaceAll('CashLines', keep.concat(lines.map(function (x) { x.sheet_id = id; return x; })));
      } else {
        var n = 0;
        Repo.column('CashSheets', 'sheet_id').forEach(function (v) { n = Math.max(n, Number(String(v).slice(2)) || 0); });
        id = 'PC' + Util.pad(n + 1, 4);
        row.sheet_id = id; row.created_by = session.user_id; row.created_at = now;
        Repo.append('CashSheets', [row]);
        Repo.append('CashLines', lines.map(function (x) { x.sheet_id = id; return x; }));
      }
      Audit.log(session.user_id, p.submit ? 'cash_submit' : 'cash_save', 'CashSheets', id, cur, { total: total, lines: lines.length });
      return { sheet_id: id, status: row.status, total: total, version: Version.bump() };
    });
    if (p.submit) Notify.cashSubmitted(res.sheet_id, p.date, res.total, session);
    return res;
  },

  /** The admin: approve or reject (with a reason) a sent sheet. */
  decide: function (session, p) {
    var out = withLock(function () {
      var s = Repo.find('CashSheets', 'sheet_id', p.sheet_id);
      Util.require(s, 'not_found');
      Util.require(s.status === 'submitted', 'lpo_not_submitted');
      var ok = p.approve === true;
      var signed = ok && Sign.own(session, p.sign);
      if (!ok) Util.require(Util.clean(p.note), 'reason_required');
      // approving, the admin may refuse single lines, each with its reason: they are not paid from the cash
      var refused = {};
      (ok ? p.rejected_lines || [] : []).forEach(function (r) {
        Util.require(Util.clean(r.note), 'reason_required', r.line);
        refused[String(r.line)] = Util.clean(r.note);
      });
      var lines = Repo.all('CashLines').filter(function (x) { return x.sheet_id === s.sheet_id; });
      var kept = lines.filter(function (x) { return !refused[String(x.line)]; });
      if (ok) Util.require(kept.length > 0, 'cash_all_rejected');
      if (Object.keys(refused).length) {
        var others = Repo.all('CashLines').filter(function (x) { return x.sheet_id !== s.sheet_id; });
        Repo.replaceAll('CashLines', others.concat(lines.map(function (x) {
          var note = refused[String(x.line)];
          x.status = note ? 'rejected' : ''; x.reject_note = note || '';
          return x;
        })));
      }
      var approved = Util.round(kept.reduce(function (sum, x) { return sum + (Number(x.amount) || 0); }, 0));
      var res = Repo.update('CashSheets', 'sheet_id', s.sheet_id, { status: ok ? 'approved' : 'rejected', decided_by: session.user_id,
        decided_at: Util.nowIso(), decision_note: Util.clean(p.note), approved_total: ok ? approved : '', signed: signed, updated_at: Util.nowIso() });
      Audit.log(session.user_id, ok ? 'cash_approve' : 'cash_reject', 'CashSheets', s.sheet_id, res.before, res.after);
      return { sheet: s, ok: ok, status: res.after.status, version: Version.bump() };
    });
    Notify.cashDecided(out.sheet, out.ok, Util.clean(p.note), session, (p.rejected_lines || []).length);
    return { status: out.status, version: out.version };
  },

  /**
   * After buying: what was really paid. The approved lines keep their amount; `actual` is set beside it.
   * p: {sheet_id, note, close,
   *     lines: [{line, actual, not_bought, photos: [kept photo ids], new_photos: [data URL]}],
   *     extra: [{party_id, payee, branch, description, qty, uom, actual, paid_by, photos, new_photos}]  (bought but not in the request)}
   * Without close the settlement is kept and the sheet stays approved; with close every approved line needs its
   * actual amount (or «not bought») and the sheet is closed: only what was really paid leaves the cash.
   */
  settle: function (session, p) {
    return withLock(function () {
      var s = Repo.find('CashSheets', 'sheet_id', p.sheet_id);
      Util.require(s, 'not_found');
      Util.require(s.status === 'approved', 'cash_not_approved');
      var id = s.sheet_id;
      var mine = Repo.all('CashLines').filter(function (x) { return x.sheet_id === id; });
      var asked = mine.filter(function (x) { return x.extra !== true; });
      var given = {};
      (p.lines || []).forEach(function (x) { given[String(x.line)] = x; });
      var photosOf = function (x) {
        var kept = (x.photos || []).map(String).filter(String).slice(0, 3);
        var added = (x.new_photos || []).slice(0, 3 - kept.length);
        return kept.concat(added.length ? Photos.add(session, id, added) : []).join(',');
      };
      var close = p.close === true;
      var lines = asked.map(function (x) {
        var o = {}; Object.keys(x).forEach(function (k) { o[k] = x[k]; });
        if (x.status === 'rejected') { o.actual = ''; o.not_bought = false; return o; }   // refused: never paid
        var g = given[String(x.line)] || {};
        o.not_bought = g.not_bought === true;
        var a = o.not_bought ? 0 : Util.num(g.actual);
        Util.require(a === null || a >= 0, 'amount_invalid', x.line);
        if (close) Util.require(a !== null, 'cash_actual_required', x.line);
        o.actual = a === null ? '' : Util.round(a);
        o.photos = photosOf(g);
        return o;
      });
      var n = asked.reduce(function (m, x) { return Math.max(m, Number(x.line) || 0); }, 0);
      (p.extra || []).forEach(function (x, i) {
        var a = Util.num(x.actual);
        Util.require(a !== null && a > 0, 'amount_invalid', n + 1);
        var party = x.party_id ? Repo.find('Parties', 'party_id', x.party_id) : null;
        if (x.party_id) Util.require(party && party.kind === 'supplier', 'party_not_supplier', n + 1);
        var desc = Util.clean(x.description);
        Util.require(desc, 'name_required', n + 1);
        n++;
        lines.push({ sheet_id: id, line: n, kind: 'material', party_id: party ? party.party_id : '', payee: party ? '' : Util.clean(x.payee),
          item_id: '', description: desc, amount: '', paid_by: Util.clean(x.paid_by), requested_by: '', status: '', reject_note: '',
          branch: Util.clean(x.branch), qty: Util.num(x.qty) > 0 ? Util.num(x.qty) : '', uom: Util.clean(x.uom),
          actual: Util.round(a), not_bought: false, extra: true, photos: photosOf(x) });
      });
      var actualTotal = Util.round(lines.reduce(function (sum, x) { return sum + (Number(x.actual) || 0); }, 0));
      var others = Repo.all('CashLines').filter(function (x) { return x.sheet_id !== id; });
      Repo.replaceAll('CashLines', others.concat(lines));
      var now = Util.nowIso();
      var res = Repo.update('CashSheets', 'sheet_id', id, { settled_total: close ? actualTotal : '', settled_by: session.user_id, settled_at: now,
        settle_note: Util.clean(p.note), status: close ? 'settled' : 'approved', updated_at: now });
      Audit.log(session.user_id, close ? 'cash_settle' : 'cash_settle_save', 'CashSheets', id, res.before, { actual: actualTotal, lines: lines.length });
      return { status: res.after.status, actual_total: actualTotal, balance: Cash.balance(), version: Version.bump() };
    });
  },

  remove: function (session, p) {
    return withLock(function () {
      var s = Repo.find('CashSheets', 'sheet_id', p.sheet_id);
      Util.require(s, 'not_found');
      Util.require(s.created_by === session.user_id || Perm.has(session, 'cash.decide'), 'forbidden');
      Util.require(s.status === 'draft' || s.status === 'rejected', 'lpo_locked');
      Repo.update('CashSheets', 'sheet_id', s.sheet_id, { status: 'cancelled', updated_at: Util.nowIso() });
      Audit.log(session.user_id, 'cash_cancel', 'CashSheets', s.sheet_id, s, null);
      return { version: Version.bump() };
    });
  },

  /** The admin hands over cash (or takes some back with a negative amount): p {date, amount, note}. */
  addFloat: function (session, p) {
    var res = withLock(function () {
      Util.require(Util.isDate(String(p.date || '')), 'date_invalid');
      var amount = Util.num(p.amount);
      Util.require(amount !== null && amount !== 0, 'amount_invalid');
      var n = 0;
      Repo.column('CashFloat', 'entry_id').forEach(function (v) { n = Math.max(n, Number(String(v).slice(1)) || 0); });
      var row = { entry_id: 'F' + Util.pad(n + 1, 4), date: String(p.date), amount: Util.round(amount), note: Util.clean(p.note),
                  created_by: session.user_id, created_at: Util.nowIso() };
      Repo.append('CashFloat', [row]);
      Audit.log(session.user_id, 'cash_float', 'CashFloat', row.entry_id, null, row);
      return { row: row, balance: Cash.balance(), version: Version.bump() };
    });
    Notify.cashFloat(res.row, res.balance, session);
    return { balance: res.balance, version: res.version };
  }
};
