/**
 * Lpo.gs – local purchase orders (LPO): the purchasing officer writes them, the admin approves them,
 * then they are printed in the company's LPO layout.
 *
 * Status: draft → submitted → approved | rejected (a rejected or draft LPO can be edited and sent again).
 * A submitted LPO with a question from the manager is back with its writer (LpoReview.questions): it cannot be approved until
 * the writer corrects it, answers and sends it again.
 * Until it is decided its writer may still change it (p.edit: it stays submitted; what changed is in the audit log only) or delete it.
 * The number is proposed (the highest + 1) and may be changed, but must stay unique.
 * The terms printed at the bottom are one text in Settings (lpo_terms), one term per line.
 */
var LPO_DEFAULT_TERMS = [
  'Supply this order in accordance with the price, terms, delivery method and specifications listed above.',
  'Please notify us immediately if you are unable to ship as specified.',
  'For local orders LPO is considered void after 4 days if the goods are not delivered with in this time frame',
  'Bank transfer'
].join('\n');
/** The company block printed at the top right (one line each). */
var LPO_DEFAULT_COMPANY = ['Al Aker', 'New Industrial Area', 'Street Number 13', 'Mobile : 3002 3774'].join('\n');

var Lpo = {
  /** The number proposed for a new LPO: the highest so far + 1 (Settings lpo_start before the first one). */
  nextNo: function () {
    var max = 0;
    Repo.column('LPOs', 'lpo_no').forEach(function (n) { max = Math.max(max, Number(n) || 0); });
    return max ? max + 1 : Number(Settings.get('lpo_start', 320)) || 320;
  },

  nextId: function () {
    var n = 0;
    Repo.column('LPOs', 'lpo_id').forEach(function (v) { n = Math.max(n, Number(String(v).slice(1)) || 0); });
    return 'L' + Util.pad(n + 1, 5);
  },

  list: function (session, p) {
    var all = Repo.all('LPOs');
    // the purchasing officer sees their own; whoever approves sees all; a reader only (the accountant) every one sent
    if (!Perm.has(session, 'lpo.decide')) all = all.filter(function (l) { return Lpo.sees(session, l); });
    if (p && p.status) all = all.filter(function (l) { return l.status === p.status; });
    all.sort(function (a, b) { return (Number(b.lpo_no) || 0) - (Number(a.lpo_no) || 0); });
    all = all.slice(0, 500);
    var shown = {};
    all.forEach(function (l) { shown[l.party_id] = true; });
    return { lpos: all, party_names: LpoReview.partyNames(shown), talk: LpoReview.talkOf(all), limits: LpoReview.limits(), next_no: Lpo.nextNo(), pending: LpoReview.pending() };
  },

  /** Its writer sees an order; someone who only reads orders (no writing: the accountant) sees every order once sent. */
  sees: function (session, l) {
    if (l.created_by === session.user_id) return true;
    return !Perm.has(session, 'lpo.save') && l.status !== 'draft' && l.status !== 'cancelled';
  },

  get: function (session, p) {
    var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
    Util.require(l, 'not_found');
    Util.require(Perm.has(session, 'lpo.decide') || Lpo.sees(session, l), 'forbidden');
    var lines = Repo.all('LPOLines').filter(function (x) { return x.lpo_id === l.lpo_id; })
      .sort(function (a, b) { return Number(a.line) - Number(b.line); });
    var party = Repo.find('Parties', 'party_id', l.party_id) || {};
    var notes = LpoReview.notesBy()[l.lpo_id] || [];
    return { lpo: l, lines: lines, notes: notes, questions: LpoReview.questions(l, notes), locked: LpoReview.lockedLines(l).map(function (x) { return Number(x.line); }), party_name: party.name || l.party_id };
  },

  /**
   * p: {lpo_id?, lpo_no, date, delivery_date, party_id, requisitioner, tender, non_tender_reason, pr_no, note,
   *     lines: [{item_id, item_text, description, qty, unit, price, from}], submit}
   * An LPO back with its writer (a question on it) is sent again with p.answer, from: the number each line had, and
   * submitted_at, updated_at, last_note as the writer read them.
   * p.edit: its writer changes an LPO that waits for the decision (submitted_at, updated_at as read). It keeps its number and its place;
   * the lines the manager decided on (lpo.get locked) are not in p.lines and stay as they are.
   */
  save: function (session, p) {
    var told = null;
    var res = withLock(function () {
      var back = false, late = false, cur = p.lpo_id ? Repo.find('LPOs', 'lpo_id', p.lpo_id) : null;
      if (p.lpo_id) {
        Util.require(cur, 'not_found');
        Util.require(cur.created_by === session.user_id || Perm.has(session, 'lpo.decide'), 'forbidden');
        var said = LpoReview.notesBy()[cur.lpo_id] || [], asked = LpoReview.questions(cur, said);
        back = cur.status === 'submitted' && asked.length > 0;
        if (p.edit === true) {
          Util.require(cur.created_by === session.user_id, 'forbidden');
          Util.require(cur.status === 'submitted', 'lpo_decided');
          Util.require(!back && LpoReview.same(cur, { submitted_at: String(p.submitted_at), updated_at: String(p.updated_at) }), 'lpo_changed');
          late = true;
        }
        Util.require(late || cur.status === 'draft' || cur.status === 'rejected' || (back && cur.created_by === session.user_id && p.submit === true), 'lpo_locked');
        if (back) Util.require(LpoReview.same(cur, p) && String(p.last_note) === String(said[said.length - 1].note_id), 'lpo_changed');
      }
      var party = Repo.find('Parties', 'party_id', p.party_id);
      Util.require(party && party.kind === 'supplier', 'party_not_supplier');
      Util.require(Util.isDate(String(p.date || '')), 'date_invalid');
      var no = back || late ? Number(cur.lpo_no) : Number(p.lpo_no) || Lpo.nextNo();
      Util.require(no > 0, 'lpo_no_invalid');
      var taken = Repo.all('LPOs').some(function (l) { return Number(l.lpo_no) === no && (!cur || l.lpo_id !== cur.lpo_id); });
      Util.require(!taken, 'lpo_no_taken', no);
      var lines = (p.lines || []).map(function (x, i) {
        var qty = Util.num(x.qty), price = Util.num(x.price);
        Util.require(qty !== null && qty > 0, 'qty_invalid', i + 1);
        Util.require(price !== null && price >= 0, 'price_invalid', i + 1);
        var item = x.item_id ? Repo.find('Items', 'item_id', x.item_id) : null;
        var desc = Util.clean(x.description) || (item ? item.name : '');
        Util.require(desc, 'name_required', i + 1);
        return { line: i + 1, item_id: item ? item.item_id : '', description: desc, qty: Util.round(qty),
                 unit: Util.clean(x.unit).toUpperCase() || (item ? item.unit : ''), price: Util.round(price), total: Util.round(qty * price),
                 item_text: item ? '' : Util.clean(x.item_text).slice(0, 200) };      // typed in the item box, no such item in MORO
      });
      var fixed = late ? LpoReview.lockedLines(cur).filter(function (x) { return x.rejected !== true; }) : [];
      Util.require(lines.length + fixed.length > 0, 'nothing_to_save');
      var total = Util.round(lines.concat(fixed).reduce(function (s, x) { return s + Number(x.total || 0); }, 0));
      var now = Util.nowIso();
      var row = { lpo_no: no, date: String(p.date), delivery_date: Util.isDate(String(p.delivery_date || '')) ? String(p.delivery_date) : '',
        party_id: party.party_id, requisitioner: Util.clean(p.requisitioner), tender: Util.clean(p.tender),
        non_tender_reason: Util.clean(p.non_tender_reason), pr_no: Util.clean(p.pr_no), note: Util.clean(p.note), total: total,
        status: p.submit ? 'submitted' : 'draft', submitted_at: p.submit ? now : '', decided_by: '', decided_at: '', decision_note: '', updated_at: now };
      var id;
      if (late) {
        id = cur.lpo_id;
        var changes = LpoReview.lateEdit(cur, row, lines, p, party);
        if (!changes.length) return { lpo_id: id, lpo_no: no, status: cur.status, version: Version.get() };      // nothing was changed
        Audit.log(session.user_id, 'lpo_edit_sent', 'LPOs', id, cur, { lpo_no: no, total: row.total, lines: lines.length + fixed.length, changes: changes });
        return { lpo_id: id, lpo_no: no, status: cur.status, version: Version.bump() };
      }
      if (cur) {
        id = cur.lpo_id;
        // what the manager reads when it comes back: the changes and the answer (a rejected one sent again: no question left open)
        if (back) told = LpoReview.sentBack(session, cur, asked, lines, p, party, now);
        else if (p.submit && asked.length) LpoReview.write(id, session.user_id, now, 'resent-' + id, [{ kind: 'resent' }]);
        Repo.update('LPOs', 'lpo_id', id, row);
        var keep = Repo.all('LPOLines').filter(function (x) { return x.lpo_id !== id; });
        Repo.replaceAll('LPOLines', keep.concat(lines.map(function (x) { x.lpo_id = id; return x; })));
      } else {
        id = Lpo.nextId();
        row.lpo_id = id; row.created_by = session.user_id; row.created_at = now;
        Repo.append('LPOs', [row]);
        Repo.append('LPOLines', lines.map(function (x) { x.lpo_id = id; return x; }));
      }
      Audit.log(session.user_id, p.submit ? 'lpo_submit' : 'lpo_save', 'LPOs', id, cur, { lpo_no: no, total: total, lines: lines.length });
      if (p.submit && !back) Notify.lpoSubmitted(id, no, party.name, total, session);
      return { lpo_id: id, lpo_no: no, status: row.status, version: Version.bump() };
    });
    if (told) LpoReview.tellBack(told, session);
    return res;
  },

  /** The admin: approve or reject (with a reason) a submitted LPO. */
  decide: function (session, p) {
    return withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      var ok = p.approve === true;
      // approved in Head Office: under its record (Sign.gs); the same request again gets the same answer
      var ref = ok && p.sign_ref ? Sign.ref(session, p) : '';
      if (ref && l.status === 'approved' && l.sign_ref === ref) return { status: l.status, sign_ref: ref, digest: Sign.digest(l), version: Version.get() };
      var signed = ok && !ref ? Sign.own(session, p.sign) : false;
      Util.require(l.status === 'submitted', 'lpo_not_submitted');
      // from the review screen: not when it was taken back and sent again with changes since
      if (p.submitted_at !== undefined) Util.require(LpoReview.same(l, p), 'lpo_changed');
      if (!ok) Util.require(Util.clean(p.note), 'reason_required');
      else {
        Util.require(!LpoReview.questions(l, LpoReview.notesBy()[l.lpo_id]).length, 'lpo_question_open');
        Util.require(!LpoReview.allRejected(l.lpo_id), 'lpo_all_refused');
        Util.require(!LpoReview.refusal(l, LpoReview.notesBy()[l.lpo_id]), 'lpo_refuse_open');
      }
      var on = ok ? LpoReview.decidedOn(l) : [];
      // sign: approved with «إعتماد» (the approver's signature prints), not «موافق»
      var res = Repo.update('LPOs', 'lpo_id', l.lpo_id, { status: ok ? 'approved' : 'rejected', decided_by: session.user_id,
        decided_at: Util.nowIso(), decision_note: Util.clean(p.note), signed: signed, sign_ref: ref, updated_at: Util.nowIso() });
      Audit.log(session.user_id, ok ? 'lpo_approve' : 'lpo_reject', 'LPOs', l.lpo_id, res.before, res.after);
      if (ok) LpoReview.dropRejected([l.lpo_id]);
      Notify.lpoDecided(l, ok, Util.clean(p.note), session, on);
      var out = { status: res.after.status, version: Version.bump() };
      if (ref) { out.sign_ref = ref; out.digest = Sign.digest(res.after); }
      return out;
    });
  },

  /** A draft (or rejected) LPO is removed by its writer; also one sent and not decided yet (whoever asked about it, or approves, is told). */
  remove: function (session, p) {
    return withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      Util.require(l.created_by === session.user_id || Perm.has(session, 'lpo.decide'), 'forbidden');
      var sent = l.status === 'submitted' && l.created_by === session.user_id, asked = sent ? LpoReview.questions(l, LpoReview.notesBy()[l.lpo_id]) : [];
      Util.require(l.status !== 'approved', 'lpo_decided');
      Util.require(l.status === 'draft' || l.status === 'rejected' || sent, 'lpo_locked');
      Repo.update('LPOs', 'lpo_id', l.lpo_id, { status: 'cancelled', updated_at: Util.nowIso() });
      Audit.log(session.user_id, 'lpo_cancel', 'LPOs', l.lpo_id, l, null);
      if (asked.length) Push.toUsers(asked.map(function (q) { return q.user_id; }).filter(function (u, i, a) { return a.indexOf(u) === i; }), {
        ar: { title: 'حُذف LPO ' + l.lpo_no, body: session.display_name + ' · بعد سؤالك عنه' }, en: { title: 'LPO ' + l.lpo_no + ' deleted', body: session.display_name + ' · after your question' }, page: 'lpo', badge: 0 });
      else if (sent) Notify.lpoDeleted(l, session);
      return { version: Version.bump() };
    });
  },

  /** The approved order was sent to its supplier from the app (by WhatsApp, e-mail or the device's share window): written in its history only. p: {lpo_id, how} */
  sent: function (session, p) {
    var how = String(p.how || '');
    Util.require(['wa', 'mail', 'share'].indexOf(how) >= 0, 'bad_request');
    return withLock(function () {
      var l = Repo.find('LPOs', 'lpo_id', p.lpo_id);
      Util.require(l, 'not_found');
      Util.require(l.created_by === session.user_id || Perm.has(session, 'lpo.decide'), 'forbidden');
      Util.require(l.status === 'approved', 'lpo_not_approved', l.lpo_no);
      Audit.log(session.user_id, 'lpo_sent', 'LPOs', l.lpo_id, null, { lpo_no: l.lpo_no, how: how });
      return { version: Version.get() };
    });
  },

  /** Users who have a signature saved. */
  signatureUsers: function () {
    return String(Settings.get('lpo_sig_users', '') || '').split(',').filter(String);
  },

  /** The saved signatures {user_id: data URL}: asked only when an LPO or a cash sheet is printed or sent (kept out of the boot data). */
  signatures: function () {
    var out = {};
    Lpo.signatureUsers().forEach(function (id) { var d = Settings.get('sig_' + id, ''); if (d) out[id] = d; });
    return { sigs: out };
  },

  /** The admin: the terms printed under every LPO and the company block (one per line), and the number to start from. */
  settings: function (session, p) {
    return withLock(function () {
      if (p.terms !== undefined) Settings.set('lpo_terms', String(p.terms || '').replace(/\r/g, '').trim());
      if (p.company !== undefined) Settings.set('lpo_company', String(p.company || '').replace(/\r/g, '').trim());
      if (p.start !== undefined) { var s = Number(p.start); Util.require(s > 0, 'lpo_no_invalid'); Settings.set('lpo_start', s); }
      if (p.limits !== undefined) LpoReview.saveLimits(p.limits || {});
      // a user's signature (a small picture as a data URL), printed on the LPOs and cash sheets they write or approve; '' removes it
      if (p.signature !== undefined) {
        var uid = String(p.signature && p.signature.user_id || '');
        var data = String(p.signature && p.signature.data || '');
        Util.require(Repo.find('Users', 'user_id', uid), 'not_found');
        Util.require(!Sign.covered(uid), 'sign_locked');       // it prints on the orders approved before Head Office's
        Util.require(data === '' || (/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+\/=]+$/.test(data) && data.length <= 45000), 'photo_invalid');
        var ids = Lpo.signatureUsers().filter(function (x) { return x !== uid; });
        if (data) ids.push(uid);
        Settings.set('sig_' + uid, data);
        Settings.set('lpo_sig_users', ids.join(','));
      }
      Audit.log(session.user_id, 'lpo_settings', 'Settings', 'lpo', null, { terms: p.terms !== undefined, company: p.company !== undefined, start: p.start, limits: p.limits,
        signature: p.signature !== undefined ? String(p.signature && p.signature.user_id || '') + (p.signature && p.signature.data ? '' : ' removed') : undefined });
      return { version: Version.bump() };
    });
  }
};

/**
 * Notify – who is told about an LPO: the badge in the app, and a phone / computer notification (Push.gs).
 * A sent LPO goes to whoever approves; the decision goes back to its writer.
 * The cash purchases open on the same page as the LPOs: topic tells them apart (MYFILES_NOTIFY_PAGES, runtime/link.cjs of moro-next).
 */
var Notify = {
  lpoSubmitted: function (id, no, supplier, total, session) {
    var pending = LpoReview.pending();
    var body = supplier + ' · ' + Number(total).toFixed(2) + ' QR · ' + session.display_name;
    Push.toUsers(Push.usersWith('lpo.decide').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: 'LPO ' + no + ' بانتظار اعتمادك', body: body }, en: { title: 'LPO ' + no + ' awaits your approval', body: body },
      page: 'lpo', badge: pending });
  },
  /** An LPO waiting for the decision was deleted by its writer. */
  lpoDeleted: function (l, session) {
    var body = ((Repo.find('Parties', 'party_id', l.party_id) || {}).name || '') + ' · ' + session.display_name;
    Push.toUsers(Push.usersWith('lpo.decide').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: 'حُذف LPO ' + l.lpo_no + ' قبل اعتمادك', body: body }, en: { title: 'LPO ' + l.lpo_no + ' deleted before your approval', body: body },
      page: 'lpo', badge: LpoReview.pending() });
  },
  /** on: what the manager decided on the items of the approved order (LpoReview.decidedOn): told here, not before. */
  lpoDecided: function (lpo, ok, note, session, on) {
    if (lpo.created_by === session.user_id) return;
    on = on || [];
    var party = (Repo.find('Parties', 'party_id', lpo.party_id) || {}).name || '';
    Push.toUsers([lpo.created_by], {
      ar: { title: 'LPO ' + lpo.lpo_no + (ok ? ' اعتُمد' : ' رُفض'), body: party + (ok ? (on.length ? ' · ' + LpoReview.decidedWords(on, true) : '') + ' · يمكنك طباعته الآن' : ' · ' + note) },
      en: { title: 'LPO ' + lpo.lpo_no + (ok ? ' approved' : ' rejected'), body: party + (ok ? (on.length ? ' · ' + LpoReview.decidedWords(on, false) : '') + ' · you can print it now' : ' · ' + note) },
      page: 'lpo', badge: 1 });
  },
  /** New items added while an LPO was received: whoever keeps the items list completes them (the other language's name, the picture). */
  itemsMade: function (lpo, items, session) {
    var names = items.map(function (i) { return i.item_id + ' ' + i.name; }).join(' · ');
    Push.toUsers(Push.usersWith('rename.items').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: (items.length === 1 ? 'صنف جديد' : 'أصناف جديدة: ' + items.length) + ' من LPO ' + lpo.lpo_no, body: names + ' · أكمل الاسم بالعربية والصورة' },
      en: { title: (items.length === 1 ? 'New item' : items.length + ' new items') + ' from LPO ' + lpo.lpo_no, body: names + ' · complete the Arabic name and the picture' },
      page: 'masters', badge: 0 });
  },
  cashSubmitted: function (id, date, total, session) {
    var pending = Repo.all('CashSheets').filter(function (l) { return l.status === 'submitted'; }).length;
    var body = Number(total).toFixed(2) + ' QR · ' + session.display_name;
    Push.toUsers(Push.usersWith('cash.decide').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: 'مشتريات نقدية ' + date + ' بانتظار اعتمادك', body: body }, en: { title: 'Cash purchases ' + date + ' await your approval', body: body },
      page: 'lpo', topic: 'cash', badge: pending });
  },
  cashDecided: function (sheet, ok, note, session, refused) {
    if (sheet.created_by === session.user_id) { if (ok) Notify.cashToHandOver(sheet, session); return; }
    var amount = Number(sheet.total).toFixed(2) + ' QR';
    Push.toUsers([sheet.created_by], {
      ar: { title: 'مشتريات نقدية ' + sheet.date + (ok ? ' اعتُمدت' : ' رُفضت'),
            body: amount + (ok ? (refused ? ' · رُفض ' + refused + ' سطر، افتحها لترى السبب' : '') : ' · ' + note) },
      en: { title: 'Cash purchases ' + sheet.date + (ok ? ' approved' : ' rejected'),
            body: amount + (ok ? (refused ? ' · ' + refused + ' line(s) refused, open it for the reason' : '') : ' · ' + note) },
      page: 'lpo', topic: 'cash', badge: 1 });
    if (ok) Notify.cashToHandOver(sheet, session);
  },
  /** An approved sheet: whoever hands over the cash (the accountant) is told how much to give purchasing. */
  cashToHandOver: function (sheet, session) {
    var s = Repo.find('CashSheets', 'sheet_id', sheet.sheet_id) || sheet;
    var amount = Number(s.approved_total !== '' && s.approved_total !== undefined ? s.approved_total : s.total).toFixed(2) + ' QR';
    var buyer = (Repo.find('Users', 'user_id', s.created_by) || {}).display_name || '';
    Push.toUsers(Push.usersWith('cash.float').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: 'اعتُمدت مشتريات نقدية ' + s.date + ': ' + amount, body: 'سلّم النقد لمسؤول المشتريات' + (buyer ? ' · ' + buyer : '') },
      en: { title: 'Cash purchases ' + s.date + ' approved: ' + amount, body: 'Hand the cash over to purchasing' + (buyer ? ' · ' + buyer : '') },
      page: 'lpo', topic: 'cash', badge: 1 });
  },
  /** Cash handed over: whoever writes the cash sheets is told, with the new balance. */
  cashFloat: function (row, balance, session) {
    var amount = Number(row.amount).toFixed(2) + ' QR', bal = Number(balance).toFixed(2) + ' QR';
    Push.toUsers(Push.usersWith('cash.save').filter(function (u) { return u !== session.user_id; }), {
      ar: { title: (row.amount > 0 ? 'استلمت نقدًا: ' : 'استُرجع نقد: ') + amount, body: 'الرصيد النقدي الآن ' + bal + (row.note ? ' · ' + row.note : '') },
      en: { title: (row.amount > 0 ? 'Cash handed to you: ' : 'Cash taken back: ') + amount, body: 'Cash balance now ' + bal + (row.note ? ' · ' + row.note : '') },
      page: 'lpo', topic: 'cash', badge: 1 });
  }
};

/**
 * Approved LPOs not yet received in full, for the receiving screen: [lpo_no, party_id, date, lines], lines [[item_id, qty, unit, left]]
 * (left in the LPO's unit, from the receipts that name the LPO). A line without an item (a new name) keeps its LPO open: these
 * lines come fifth, [[line, name typed, description, qty, unit, price]], made items or linked to one when received (Lpo.receive);
 * sixth, what was already received under this LPO of items on none of its lines [[item_id, qty in stock units]]: perhaps the same goods.
 */
Lpo.openForReceipt = function () {
  var got = {}, byNo = {};
  Repo.all('Movements').forEach(function (m) {
    if (m.kind !== 'RECEIPT' || m.status === 'deleted' || !m.lpo_no) return;
    var k = String(m.lpo_no) + '|' + m.item_id;
    got[k] = (got[k] || 0) + (Number(m.qty) || 0);
    (byNo[String(m.lpo_no)] = byNo[String(m.lpo_no)] || {})[m.item_id] = true;
  });
  var lines = Repo.groupBy('LPOLines', 'lpo_id');
  // an LPO whose rest the storekeeper closed (an item refused, or not coming), or that purchasing ended by hand, is not offered any more
  return Repo.all('LPOs').filter(function (l) { return l.status === 'approved' && !l.closed_at && !LpoTrack.ended(l); }).map(function (l) {
    var open = false, news = [], on = {};
    var ls = (lines[l.lpo_id] || []).map(function (x) {
      if (!x.item_id) {
        open = true;
        news.push([Number(x.line), String(x.item_text || ''), String(x.description || ''), Number(x.qty) || 0, String(x.unit || ''), Number(x.price) || 0]);
        return null;
      }
      on[x.item_id] = true;
      var it = Repo.find('Items', 'item_id', x.item_id);
      var f = Packs.factor(it, x.unit);
      var q = Number(x.qty) || 0;
      var left = f ? Util.round(Math.max(0, q - (got[String(l.lpo_no) + '|' + x.item_id] || 0) / f)) : q;
      if (!f || left > 0) open = true;
      // [item, ordered, unit, still to come, price per unit] (the price: receiving the whole LPO at once)
      return [x.item_id, q, String(x.unit || ''), left, Number(x.price) || 0];
    }).filter(Boolean);
    var other = news.length ? Object.keys(byNo[String(l.lpo_no)] || {}).filter(function (id) { return !on[id]; })
      .map(function (id) { return [id, Util.round(got[String(l.lpo_no) + '|' + id])]; }) : [];
    return open ? [String(l.lpo_no), l.party_id, String(l.date), ls, news, other] : null;
  }).filter(Boolean).slice(-300);
};

/**
 * The storekeeper closes what is left of an approved LPO (an item refused, or not coming): it is no longer offered
 * on receiving, whatever was received of it. Nothing else changes (its receipts stay). p: {lpo_no}
 */
Lpo.closeReceipt = function (session, p) {
  return withLock(function () {
    var l = Repo.find('LPOs', 'lpo_no', String(p.lpo_no || ''));
    if (!l) l = Repo.all('LPOs').filter(function (x) { return String(x.lpo_no) === String(p.lpo_no || ''); })[0];
    Util.require(l && l.status === 'approved', 'not_found', p.lpo_no);
    if (l.closed_at) return { lpo_no: String(l.lpo_no), version: Version.bump() };
    var now = Util.nowIso();
    Repo.update('LPOs', 'lpo_id', l.lpo_id, { closed_by: session.user_id, closed_at: now });
    Audit.log(session.user_id, 'lpo_receipt_closed', 'LPOs', l.lpo_id, null, { lpo_no: l.lpo_no });
    return { lpo_no: String(l.lpo_no), version: Version.bump() };
  });
};

/**
 * Goods of an approved LPO received together, with the lines that name no item («اسم جديد»): each becomes a new item, or is
 * linked to the item the receiver says it is, and the LPO line then holds that item. All of it is saved, or nothing.
 * p: {lpo_no, items: [{line, description, item_id, pack_factor}                      linked (pack_factor: when the LPO's unit is not known to it)
 *                   | {line, description, name, name_ar, store, unit, pack_factor,   new: unit = its base unit, pack_factor = base units in one LPO unit
 *                      family_id | new_family, family_factor}],
 *     movements: as movements.save, with line in place of item_id for those items}
 */
Lpo.receive = function (session, p) {
  return withLock(function () {
    var moves = p.movements || [], items = p.items || [];
    Util.require(moves.length > 0, 'nothing_to_save');
    Perm.canKind(session, 'RECEIPT');
    // sent again after the answer was lost: all of it is already saved
    var known = {};
    Repo.column('Movements', 'client_id').forEach(function (id) { if (id) known[id] = true; });
    if (moves.every(function (m) { return m.client_id && known[m.client_id]; })) return Movements.save(session, { movements: moves });
    var l = Repo.all('LPOs').filter(function (x) { return String(x.lpo_no) === String(p.lpo_no || ''); })[0];
    Util.require(l && l.status === 'approved', 'lpo_unknown', p.lpo_no);
    var rows = Repo.all('LPOLines').filter(function (x) { return x.lpo_id === l.lpo_id; });
    var made = {}, fams = {}, created = [], linked = [];
    items.forEach(function (x) {
      var no = Number(x.line), row = rows.filter(function (r) { return Number(r.line) === no; })[0];
      Util.require(row && !row.item_id && !made[no] && String(row.description) === String(x.description), 'lpo_line_changed');
      var bought = Util.clean(row.unit).toUpperCase(), f = Util.num(x.pack_factor), it;
      if (x.item_id) {
        it = Repo.find('Items', 'item_id', x.item_id);
        Util.require(it && it.active === true, 'item_unknown', x.item_id);
        if (bought && !Packs.factor(it, bought)) {
          // the LPO's unit is new to this item: how many stock units it holds, by whoever may set packaging units
          Util.require(Perm.has(session, 'packaging') && f > 0, 'unit_not_defined', bought);
          var packs = Packs.list(it).concat([{ unit: bought, factor: f }]);
          var res = Repo.update('Items', 'item_id', it.item_id, { pack_units: Packs.pack(it.unit, packs) });
          Audit.log(session.user_id, 'item_update', 'Items', it.item_id, res.before, res.after);
        }
        linked.push(it.item_id);
      } else {
        // a final product has the admin's price and its own department: it is not made here
        Util.require(Stores.valid(x.store) && x.store !== 'FINAL', 'store_invalid');
        Stores.require(session, x.store, 'receive');
        var base = Util.clean(x.unit).toUpperCase();
        Util.require(base, 'unit_required');
        // the stock unit is the smallest one: the LPO's unit holds one of it or more
        if (bought && bought !== base) Util.require(f !== null && f >= 1, 'factor_invalid');
        var fam = { family_id: x.family_id, new_family: x.new_family }, key = x.new_family ? Util.key(x.new_family.name) : '';
        if (key && fams[key]) fam = { family_id: fams[key] };                     // two new items of the same new generic material
        var packed = bought && bought !== base;
        it = Masters.saveItem(session, { name: x.name, name_ar: x.name_ar, store: x.store, unit: base,
          pack_units: packed ? [{ unit: bought, factor: f }] : [], report_unit: packed ? bought : '',
          family_id: fam.family_id, new_family: fam.new_family, family_factor: x.family_factor }, true).item;
        if (key) fams[key] = it.family_id;
        created.push(it);
      }
      made[no] = it.item_id;
      Audit.log(session.user_id, x.item_id ? 'lpo_line_linked' : 'lpo_line_item_new', 'LPOLines', l.lpo_id, null,
        { lpo_no: l.lpo_no, line: no, name: row.item_text || row.description, item_id: it.item_id });
    });
    if (items.length) Repo.setColumn('LPOLines', 'item_id', function (r) { return (r.lpo_id === l.lpo_id && made[Number(r.line)]) || r.item_id; });
    var out = Movements.save(session, { movements: moves.map(function (m) {
      var c = {};
      Object.keys(m).forEach(function (k) { if (k !== 'line') c[k] = m[k]; });
      if (!c.item_id) c.item_id = made[Number(m.line)] || '';
      c.kind = 'RECEIPT'; c.lpo_no = String(l.lpo_no); c.party_id = l.party_id;
      return c;
    }) });
    if (created.length) Notify.itemsMade(l, created, session);
    out.created = created.map(function (i) { return { item_id: i.item_id, name: i.name }; });
    out.linked = linked;
    return out;
  });
};
