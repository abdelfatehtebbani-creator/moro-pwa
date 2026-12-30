/**
 * Sign.gs – who signs an approval, and from where (the management's decision, 2026-12-30).
 *
 * A user on the list (MYFILES_SIGN_USERS of moro-next: __signUsers) signs in Head Office only. In MORO they approve with
 * «موافق», without a signature. An approval sent by Head Office's server carries a proof signed with its key: the server
 * checked it before this code runs, and __signBy is the email it names ('' without a proof). The order then keeps sign_ref,
 * the number of Head Office's record, and signed stays false: MORO's own saved signature never prints on it.
 * An order without sign_ref prints as it always did.
 */
var Sign = {
  covered: function (userId) { return typeof __signUsers !== 'undefined' && __signUsers.indexOf(String(userId)) >= 0; },
  proof: function () { return typeof __signBy === 'undefined' ? '' : String(__signBy || ''); },

  /** An approval without a Head Office record: is it signed with MORO's own signature? */
  own: function (session, sign) {
    // a proof on what Head Office cannot sign yet (cash, counts), or without its record's number, is never taken as a plain approval
    Util.require(!Sign.proof(), 'sign_proof');
    Util.require(sign !== true || !Sign.covered(session.user_id), 'sign_from_ho');
    return sign === true;
  },

  /** The record's number of an order approved in Head Office. o: {sign_ref, submitted_at, updated_at}, all as Head Office read them. */
  ref: function (session, o) {
    Util.require(Sign.proof() && Sign.proof() === String(session.myfiles_email || '').trim().toLowerCase(), 'sign_proof');
    var ref = String(o.sign_ref || '').toLowerCase();
    Util.require(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ref), 'sign_proof');
    Util.require(o.submitted_at !== undefined && o.updated_at !== undefined, 'lpo_changed');
    return ref;
  },

  /** What was approved, as 64 hex digits: the number, date, supplier, items and total. Receiving the goods does not change it. */
  digest: function (l) {
    var text = function (v) { return v === null || v === undefined ? '' : String(v); }, num = function (v) { return Number(v) || 0; };
    var lines = Repo.all('LPOLines').filter(function (x) { return x.lpo_id === l.lpo_id && x.rejected !== true; })
      .sort(function (a, b) { return Number(a.line) - Number(b.line); })
      .map(function (x) { return [num(x.line), text(x.description), num(x.qty), text(x.unit), num(x.price), num(x.total)]; });
    var what = JSON.stringify(['lpo', text(l.lpo_id), text(l.lpo_no), text(l.date), text(l.party_id), num(l.total), lines]);
    return Utilities.computeHmacSha256Signature(what, 'moro-approval/v1').map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  },

  /** Is this order approved under this record? {kind, id, sign_ref, approved, digest?} */
  status: function (o) {
    var l = o.kind === 'lpo' ? Repo.find('LPOs', 'lpo_id', String(o.id)) : null;
    var ok = !!l && l.status === 'approved' && !!o.sign_ref && String(l.sign_ref || '') === String(o.sign_ref).toLowerCase();
    var out = { kind: o.kind, id: o.id, sign_ref: o.sign_ref, approved: ok };
    if (ok) out.digest = Sign.digest(l);
    return out;
  },

  /** For printing: what to ask Head Office the signature with ({} for an order it did not sign). Only who may open the order. */
  ask: function (session, p) {
    var l = Lpo.get(session, { lpo_id: p.lpo_id }).lpo;
    return l.status === 'approved' && l.sign_ref ? { sign_ref: String(l.sign_ref), kind: 'lpo', id: l.lpo_id, digest: Sign.digest(l) } : {};
  }
};
