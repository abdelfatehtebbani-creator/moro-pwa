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
