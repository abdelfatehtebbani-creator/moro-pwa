/**
 * Export.gs – one table of the database, page by page, for the move to PostgreSQL (moro-next/scripts/migrate).
 * Only the admin (users.manage). The rows are read as the app reads them (the same values); nothing is changed.
 */
var Export = {
  /** p: {table, offset, limit} → {table, columns, rows, total, next} */
  table: function (session, p) {
    var name = String(p.table || '');
    Util.require(SCHEMA[name], 'not_found');
    var raw = Repo.raw(name);
    var offset = Math.max(0, Number(p.offset) || 0);
    var limit = Math.min(5000, Math.max(1, Number(p.limit) || 2000));
    var rows = raw.rows.slice(offset, offset + limit);
    Audit.log(session.user_id, 'export_table', name, '', null, { offset: offset, rows: rows.length });
    return { table: name, columns: raw.columns, rows: rows, total: raw.rows.length, next: offset + rows.length < raw.rows.length ? offset + rows.length : null };
  },

  /** The tables and their number of rows. */
  tables: function () {
    return Object.keys(SCHEMA).map(function (n) { return { table: n, rows: Repo.raw(n).rows.length }; });
  }
};

/**
 * Fixing broken test data, on the development copy (MORO DIV) only, never on the users (their roles and ticks):
 * each op changes or removes the nth row whose `key` column equals `value` (rows with the same key told apart).
 * p: {ops: [{table, key, value, nth, set: {col: value}} | {table, key, value, nth, remove: true}]}
 */
var DivFix = {
  apply: function (session, p) {
    Util.require(Auth.noPin(), 'forbidden', 'dev_only');
    var ss = SpreadsheetApp.getActive(), done = [];
    (p.ops || []).forEach(function (op) {
      Util.require(SCHEMA[op.table] && op.table !== 'Users', 'forbidden', op.table);
      var sh = ss.getSheetByName(op.table);
      var data = sh.getDataRange().getValues();
      var head = data[0], k = head.indexOf(op.key);
      Util.require(k >= 0, 'not_found', op.key);
      var hits = [];
      for (var r = 1; r < data.length; r++) if (String(data[r][k]) === String(op.value)) hits.push(r);
      var row = hits[Number(op.nth) || 0];
      Util.require(row !== undefined, 'not_found', op.table + ' ' + op.value + ' #' + op.nth);
      if (op.remove) { sh.deleteRow(row + 1); done.push(op.table + ' ' + op.value + ' #' + op.nth + ' removed'); return; }
      Object.keys(op.set || {}).forEach(function (c) {
        var ci = head.indexOf(c);
        Util.require(ci >= 0, 'not_found', c);
        sh.getRange(row + 1, ci + 1).setValue(op.set[c]);
      });
      done.push(op.table + ' ' + op.value + ' #' + op.nth + ' set ' + Object.keys(op.set || {}).join(','));
    });
    SpreadsheetApp.flush();
    Repo.reset();
    Audit.log(session.user_id, 'maint_fix', 'DIV', '', null, { ops: done.length });
    return { done: done, version: Version.bump() };
  }
};
