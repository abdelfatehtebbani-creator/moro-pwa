/**
 * HrFile.gs – "My file": each employee sees their own HR data (documents and their expiry, joining date).
 *
 *   The data is a copy of MyFiles' employees list (its Excel export), uploaded by HR; MyFiles stays the
 *   source. After the merge it is read from MyFiles directly. An employee sees only their own row: their
 *   account is linked to the row by the worker's ID card number (QID), or by HR by hand. No salary here.
 */
var HrFile = {
  EMP_FIELDS: ['code', 'name', 'qid', 'qid_expiry', 'company', 'nationality', 'job', 'phone', 'passport_no', 'passport_expiry',
               'health_no', 'health_expiry', 'contract_expiry', 'joining_date', 'rejoin_date'],
  DATES: ['qid_expiry', 'passport_expiry', 'health_expiry', 'contract_expiry', 'joining_date', 'rejoin_date'],

  /** The row of an employee linked to this user: by hand (Users.emp_code), else by their worker's QID. */
  rowOf: function (userId) {
    var u = Repo.find('Users', 'user_id', userId);
    var emps = Repo.all('HrEmployees').filter(function (e) { return e.active !== false; });
    if (u && u.emp_code) { var byCode = emps.filter(function (e) { return String(e.code) === String(u.emp_code); })[0]; if (byCode) return byCode; }
    var w = Repo.all('Workers').filter(function (x) { return x.user_id === userId && x.qid; })[0];
    if (!w) return null;
    var hits = emps.filter(function (e) { return String(e.qid).replace(/\D/g, '') === String(w.qid).replace(/\D/g, ''); });
    return hits.length === 1 ? hits[0] : null;                 // two rows with the same QID: HR links by hand
  },

  view: function (e) {
    var out = {};
    HrFile.EMP_FIELDS.forEach(function (k) { out[k] = e[k] === undefined || e[k] === null ? '' : String(e[k]); });
    return out;
  },

  /** The user's own file (null when not linked). */
  mine: function (session) {
    var e = HrFile.rowOf(session.user_id);
    return { file: e ? HrFile.view(e) : null, updated_at: Settings.get('hr_emps_at', '') };
  },

  date: function (v) {
    var s = Util.clean(v);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    var m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    return '';
  },

  /** HR uploads MyFiles' employees export. p: {rows: [{code, name, qid, …}], apply}. Checked first, then saved. */
  importRows: function (session, p) {
    var rows = (p.rows || []).slice(0, 3000).map(function (r) {
      var o = {};
      HrFile.EMP_FIELDS.forEach(function (k) { o[k] = HrFile.DATES.indexOf(k) >= 0 ? HrFile.date(r[k]) : Util.clean(r[k]); });
      o.qid = String(o.qid || '').replace(/\D/g, '');
      return o;
    }).filter(function (r) { return r.code && r.name; });
    Util.require(rows.length, 'nothing_to_save');
    var seenCode = {}, qids = {}, dupCodes = 0;
    rows = rows.filter(function (r) { if (seenCode[r.code]) { dupCodes++; return false; } seenCode[r.code] = true; return true; });
    rows.forEach(function (r) { if (r.qid) qids[r.qid] = (qids[r.qid] || 0) + 1; });
    var cur = {};
    Repo.all('HrEmployees').forEach(function (e) { cur[String(e.code)] = e; });
    var out = { rows: rows.length, new_rows: rows.filter(function (r) { return !cur[r.code]; }).length,
      gone: Object.keys(cur).filter(function (c) { return !seenCode[c] && cur[c].active !== false; }).length,
      dup_qid: Object.keys(qids).filter(function (q) { return qids[q] > 1; }).length, dup_code: dupCodes, no_qid: rows.filter(function (r) { return !r.qid; }).length };
    if (!p.apply) return out;
    return withLock(function () {
      var now = Util.nowIso();
      var add = [];
      rows.forEach(function (r) {
        var row = {};
        HrFile.EMP_FIELDS.forEach(function (k) { row[k] = r[k]; });
        row.active = true; row.updated_at = now; row.updated_by = session.user_id;
        if (cur[r.code]) Repo.update('HrEmployees', 'code', r.code, row); else add.push(row);
      });
      if (add.length) Repo.append('HrEmployees', add);
      // no longer in the list: kept, marked inactive (MyFiles is the source; nothing is deleted here)
      Object.keys(cur).forEach(function (c) { if (!seenCode[c] && cur[c].active !== false) Repo.update('HrEmployees', 'code', c, { active: false, updated_at: now, updated_by: session.user_id }); });
      Settings.set('hr_emps_at', now);
      Audit.log(session.user_id, 'hr_employees_import', 'HrEmployees', '', null, { rows: rows.length, new_rows: out.new_rows, gone: out.gone });
      out.linked = HrFile.list(session).filter(function (e) { return e.user_id; }).length;
      out.version = Version.bump();
      return out;
    });
  },

  /** HR: every employee of the copy, with the account linked to them. */
  list: function (session) {
    // every active account, the developer's too (they may be an employee as well)
    var users = Repo.all('Users').filter(function (u) { return u.active === true; });
    var byCode = {}, byQid = {};
    users.forEach(function (u) { if (u.emp_code) byCode[String(u.emp_code)] = u; });
    Repo.all('Workers').forEach(function (w) { if (w.user_id && w.qid) byQid[String(w.qid).replace(/\D/g, '')] = Repo.find('Users', 'user_id', w.user_id); });
    var qidCount = {};
    Repo.all('HrEmployees').forEach(function (e) { if (e.active !== false && e.qid) qidCount[e.qid] = (qidCount[e.qid] || 0) + 1; });
    return Repo.all('HrEmployees').filter(function (e) { return e.active !== false; }).map(function (e) {
      var u = byCode[String(e.code)] || (qidCount[e.qid] === 1 ? byQid[String(e.qid)] : null);
      return { code: String(e.code), name: e.name, company: e.company || '', job: e.job || '', qid_expiry: e.qid_expiry || '',
        dup_qid: qidCount[e.qid] > 1, user_id: u && u.active === true ? u.user_id : '', user_name: u && u.active === true ? u.display_name : '',
        by_hand: !!byCode[String(e.code)] };
    }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  },

  /** HR: every active account to link (themselves included), with its department. */
  users: function () {
    var names = {};
    Repo.all('Parties').forEach(function (p) { names[p.party_id] = p.name; });
    return Repo.all('Users').filter(function (u) { return u.active === true; })
      .map(function (u) { return { user_id: u.user_id, name: u.display_name, username: u.username, dept: names[Auth.deptsOf(u)[0]] || '' }; })
      .sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  },

  /** HR links an account to an employee by hand (or unlinks: user_id ''). p: {code, user_id} */
  link: function (session, p) {
    var code = Util.clean(p.code);
    Util.require(Repo.find('HrEmployees', 'code', code), 'not_found');
    return withLock(function () {
      // one account per employee: the code leaves any other account
      Repo.all('Users').forEach(function (u) { if (String(u.emp_code || '') === code && u.user_id !== p.user_id) Repo.update('Users', 'user_id', u.user_id, { emp_code: '' }); });
      if (p.user_id) {
        var u = Repo.find('Users', 'user_id', String(p.user_id));
        Util.require(u, 'not_found');
        Repo.update('Users', 'user_id', u.user_id, { emp_code: code });
      }
      Audit.log(session.user_id, 'hr_employee_link', 'Users', p.user_id || '', null, { code: code });
      return { ok: true, version: Version.bump() };
    });
  }
};
