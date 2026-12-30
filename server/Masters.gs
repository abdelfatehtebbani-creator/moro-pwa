/**
 * Masters.gs – items, parties (suppliers/departments), lists, recipes and the bootstrap payload.
 * Names are display text only; every relation uses the stable ID, so a rename touches one cell.
 */
var CATEGORIES = ['Food', 'Packaging'];
var PARTY_KINDS = ['supplier', 'section', 'shop', 'affiliate'];
/** Kinds that take goods from the stores (issues and returns), and may be turned into one another. */
var TAKER_KINDS = ['section', 'shop', 'affiliate'];
/** A supplier's contact details, printed on its LPOs. */
var PARTY_CONTACT = ['tel', 'fax', 'email', 'contact', 'contact_phone'];
var DEFAULT_UNITS = ['BAG', 'BOX', 'PC', 'PK', 'KG', 'L', 'G'];

var Masters = {
  /** The admin's fixed price of a final product (per stock unit); '' = not set. */
  finalPrice: function (v) {
    if (v === '' || v === null || v === undefined) return '';
    var n = Util.num(v);
    Util.require(n !== null && n >= 0, 'price_invalid');
    return Util.round(n);
  },

  /** A shelf life in whole days (1 to 3650), or none. */
  shelfDays: function (v) {
    if (v === '' || v === null || v === undefined) return '';
    var n = Util.num(v);
    Util.require(n !== null && n >= 1 && n <= 3650 && Math.round(n) === n, 'shelf_invalid');
    return n;
  },

  /**
   * The company's menu applied to the final products (names, prices and pictures, one row each, from its file):
   * p.rows: [{item_id, name, name_ar, final_price, photo (data URL)}]. Each row is checked first (a final product,
   * a name no other item has); a picture replaces the item's picture. Nothing else of the item changes.
   */
  menuApply: function (session, p) {
    Util.require(Perm.has(session, 'rename.items') && Perm.has(session, 'final_price'), 'forbidden');
    var rows = (p.rows || []).slice(0, 25);
    Util.require(rows.length, 'nothing_to_save');
    return withLock(function () {
      var out = [];
      rows.forEach(function (r) {
        var it = Repo.find('Items', 'item_id', String(r.item_id || ''));
        Util.require(it && Stores.of(it) === 'FINAL', 'item_unknown', String(r.item_id || ''));
        var ch = {};
        var name = Util.clean(r.name);
        if (name) {
          var dup = Repo.all('Items').filter(function (i) { return Util.key(i.name) === Util.key(name) && i.item_id !== it.item_id; });
          Util.require(!dup.length, 'name_taken', name + ' (' + (dup.length ? dup[0].item_id : '') + ')');
          if (name !== it.name) {
            ch.name = name;
            // the old name stays an other name of the item (found by it in searches), as with any rename
            var aliases = String(it.aliases || '').split(' | ').filter(String);
            if (aliases.indexOf(it.name) < 0) aliases.push(it.name);
            ch.aliases = aliases.join(' | ');
          }
        }
        if (Util.clean(r.name_ar)) ch.name_ar = Util.clean(r.name_ar);
        if (r.final_price !== undefined && r.final_price !== '' && r.final_price !== null) {
          var pr = Util.num(r.final_price);
          Util.require(pr !== null && pr >= 0 && pr <= 1e5, 'amount_invalid', it.item_id);
          ch.final_price = Util.round(pr);
        }
        if (r.photo) ch.online_photo = Photos.add(session, it.item_id, [r.photo])[0];
        if (!Object.keys(ch).length) return;
        var res = Repo.update('Items', 'item_id', it.item_id, ch);
        Audit.log(session.user_id, 'item_menu', 'Items', it.item_id, { name: res.before.name, name_ar: res.before.name_ar, final_price: res.before.final_price },
          { name: res.after.name, name_ar: res.after.name_ar, final_price: res.after.final_price, photo: ch.online_photo ? 'new' : '' });
        out.push(it.item_id);
      });
      return { done: out, version: Version.bump() };
    });
  },

  /**
   * payload: {item_id?, name, store (or category from older apps), unit, min_stock, image, active}
   * byOrder: a new item of an approved purchase order, made while its goods are received (Lpo.receive): the manager approved
   * it on the order, so whoever receives needs no permission to add items or packaging units.
   */
  saveItem: function (session, p, byOrder) {
    return withLock(function () {
      var name = Util.clean(p.name);
      Util.require(name, 'name_required');
      var dup = Repo.all('Items').filter(function (i) { return Util.key(i.name) === Util.key(name) && i.item_id !== p.item_id; });
      Util.require(!dup.length, 'name_taken', dup.length ? dup[0].item_id : '');
      var store = p.store !== undefined ? p.store : (p.category === 'Packaging' ? 'PACK' : p.category === 'Food' ? 'DRY' : '');
      if (!p.item_id) {
        if (byOrder !== true) Perm.require(session, 'add_items');
        Util.require(Stores.valid(store), 'store_invalid');
        Util.require(Util.clean(p.unit), 'unit_required');
        // a new raw material is classed in a generic material (family) with what one of its units holds
        var fam = store !== 'FINAL' ? Families.ofItem(session, p) : null;
        Util.require(fam || Families.RAW_STORES.indexOf(store) < 0, 'family_required');
        var n = 0;
        Repo.column('Items', 'item_id').forEach(function (id) { n = Math.max(n, Number(String(id).slice(1)) || 0); });
        var item = { item_id: 'I' + Util.pad(n + 1, 4), name: name, category: Stores.categoryOf(store), unit: Util.clean(p.unit).toUpperCase(),
                     min_stock: Util.num(p.min_stock) || 0, image: Util.clean(p.image), active: true, aliases: '',
                     created_at: Util.nowIso(), store: store,
                     pack_units: p.pack_units !== undefined && (byOrder === true || Perm.has(session, 'packaging')) ? Packs.pack(Util.clean(p.unit).toUpperCase(), p.pack_units) : '',
                     report_unit: p.report_unit !== undefined && (byOrder === true || Perm.has(session, 'packaging')) ? Util.clean(p.report_unit).toUpperCase() : '',
                     sale_price: Util.num(p.sale_price) === null ? '' : Util.num(p.sale_price), shop_orderable: p.shop_orderable === true,
                     store_unit: p.store_unit !== undefined && Perm.has(session, 'packaging') ? Util.clean(p.store_unit).toUpperCase() : '',
                     final_price: p.final_price !== undefined && Perm.has(session, 'final_price') ? Masters.finalPrice(p.final_price) : '',
                     name_ar: Util.clean(p.name_ar), dept: store === 'FINAL' ? Masters.deptOf(p.dept) : '',
                     shelf_days: p.shelf_days !== undefined && store === 'FINAL' && Perm.has(session, 'final_price') ? Masters.shelfDays(p.shelf_days) : '',
                     family_id: fam ? fam.family_id : '', family_factor: fam ? fam.factor : '',
                     inv_pct: p.inv_pct !== undefined && store === 'FINAL' && Perm.has(session, 'final_price') ? Masters.invPct(p.inv_pct, true) : '',
                     inv_code: p.inv_code !== undefined && Perm.has(session, 'final_price') ? Masters.invCode(p.inv_code) : '' };
        Repo.append('Items', [item]);
        Audit.log(session.user_id, 'item_create', 'Items', item.item_id, null, item);
        return { item: item, version: Version.bump() };
      }
      var cur = Repo.find('Items', 'item_id', p.item_id);
      Util.require(cur, 'not_found');
      var ch = {};
      if (Util.key(name) !== Util.key(cur.name) || name !== cur.name) {
        Perm.require(session, 'rename.items');
        ch.name = name;
        var aliases = String(cur.aliases || '').split(' | ').filter(String);
        if (aliases.indexOf(cur.name) < 0) aliases.push(cur.name);
        ch.aliases = aliases.join(' | ');
      }
      if (p.unit !== undefined && Util.clean(p.unit) && Util.clean(p.unit).toUpperCase() !== String(cur.unit).toUpperCase()) {
        var used = Repo.all('Movements').some(function (m) { return m.item_id === cur.item_id; });
        Util.require(!used, 'unit_change_use_convert');
        ch.unit = Util.clean(p.unit).toUpperCase();
      }
      // moving an item to another store is the admin's (like a rename); older apps send only a category
      if (p.store !== undefined || p.category !== undefined) {
        var curStore = Stores.of(cur);
        var to = p.store !== undefined ? p.store : (Stores.categoryOf(curStore) === p.category ? curStore : store);
        Util.require(Stores.valid(to), 'store_invalid');
        if (to !== curStore || to !== cur.store) {
          if (to !== curStore) Perm.require(session, 'rename.items');
          ch.store = to;
          ch.category = Stores.categoryOf(to);
        }
      }
      if (p.min_stock !== undefined) {
        Perm.require(session, 'min_stock');
        var mn = Util.num(p.min_stock);
        Util.require(mn !== null && mn >= 0, 'min_invalid');
        ch.min_stock = mn;
      }
      if (p.image !== undefined) ch.image = Util.clean(p.image);
      // its generic material (family) and what one of its units holds
      if ((p.family_id !== undefined || p.new_family) && (String(p.family_id || '') !== String(cur.family_id || '') || p.new_family
          || String(p.family_factor) !== String(cur.family_factor === undefined ? '' : cur.family_factor))) {
        Util.require(Perm.has(session, 'add_items') || Perm.has(session, 'rename.items') || Perm.has(session, 'families.save'), 'forbidden');
        var fm = Families.ofItem(session, Object.assign({ name: cur.name }, p));
        ch.family_id = fm ? fm.family_id : '';
        ch.family_factor = fm ? fm.factor : '';
      }
      // a final product: the department that makes it (its shop-order lines go to that department)
      if (p.dept !== undefined && String(p.dept || '') !== String(cur.dept || '')) {
        Perm.require(session, 'rename.items');
        ch.dept = Masters.deptOf(p.dept);
      }
      // the Arabic name is shown to Arabic users only; the name stays the item's name everywhere else
      if (p.name_ar !== undefined && Util.clean(p.name_ar) !== String(cur.name_ar || '')) {
        Perm.require(session, 'rename.items');
        ch.name_ar = Util.clean(p.name_ar);
      }
      if (p.final_price !== undefined && String(p.final_price) !== String(cur.final_price === undefined ? '' : cur.final_price)) {
        Perm.require(session, 'final_price');
        ch.final_price = Masters.finalPrice(p.final_price);
      }
      // a final product's own % of its price on the priced loading invoices (empty: the shop's %)
      if (p.inv_pct !== undefined && String(Masters.invPct(p.inv_pct, true)) !== String(cur.inv_pct === undefined || cur.inv_pct === null ? '' : cur.inv_pct)) {
        Perm.require(session, 'final_price');
        ch.inv_pct = Masters.invPct(p.inv_pct, true);
      }
      // its code on the shop invoices (empty: the MORO id is printed)
      if (p.inv_code !== undefined && Masters.invCode(p.inv_code) !== String(cur.inv_code === undefined || cur.inv_code === null ? '' : cur.inv_code)) {
        Perm.require(session, 'final_price');
        ch.inv_code = Masters.invCode(p.inv_code);
      }
      // a final product's shelf life in days: its expiry is worked out when it is produced (set with its price)
      if (p.shelf_days !== undefined && String(p.shelf_days) !== String(cur.shelf_days === undefined ? '' : cur.shelf_days)) {
        Perm.require(session, 'final_price');
        ch.shelf_days = Masters.shelfDays(p.shelf_days);
      }
      if (p.pack_units !== undefined || p.report_unit !== undefined || p.store_unit !== undefined) {
        Perm.require(session, 'packaging');
        // a storekeeper sets units only for the items of their own stores
        if (session.role === 'storekeeper') Stores.require(session, Stores.of(cur), 'items');
        var stockUnit = ch.unit || cur.unit;
        var packs = p.pack_units !== undefined ? Packs.pack(stockUnit, p.pack_units) : cur.pack_units;
        var defined = function (u) { return !u || u === String(stockUnit).toUpperCase() || Packs.factor({ unit: stockUnit, pack_units: packs }, u); };
        // display units: purchasing chooses its own (receiving, reports), the storekeeper theirs (issues, dashboard)
        var ru = p.report_unit !== undefined ? Util.clean(p.report_unit).toUpperCase() : String(cur.report_unit || '');
        var su = p.store_unit !== undefined ? Util.clean(p.store_unit).toUpperCase() : String(cur.store_unit || '');
        if (ru !== String(cur.report_unit || '')) Util.require(session.role !== 'storekeeper', 'forbidden');
        if (su !== String(cur.store_unit || '')) Util.require(session.role !== 'purchasing', 'forbidden');
        if (p.report_unit !== undefined) Util.require(defined(ru), 'unit_not_defined', ru);
        if (p.store_unit !== undefined) Util.require(defined(su), 'unit_not_defined', su);
        // a unit no longer defined (the larger unit removed) falls back to the base unit
        ch.pack_units = packs;
        ch.report_unit = defined(ru) ? ru : '';
        ch.store_unit = defined(su) ? su : '';
      }
      if (p.sale_price !== undefined) {
        Perm.require(session, 'see_prices');
        var sp = Util.num(p.sale_price);
        Util.require(p.sale_price === '' || (sp !== null && sp >= 0), 'price_invalid');
        ch.sale_price = p.sale_price === '' ? '' : sp;
      }
      if (p.shop_orderable !== undefined) ch.shop_orderable = p.shop_orderable === true;
      if (p.active !== undefined && (p.active === true) !== (cur.active === true)) {
        Perm.require(session, 'rename.items');
        ch.active = p.active === true;
      }
      var res = Repo.update('Items', 'item_id', cur.item_id, ch);
      if (ch.unit) Repo.update('Balances', 'item_id', cur.item_id, { unit: ch.unit });
      Audit.log(session.user_id, 'item_update', 'Items', cur.item_id, res.before, res.after);
      return { item: res.after, version: Version.bump() };
    });
  },

  /** payload: {party_id?, name, kind, active} */
  /** payload: {party_id?, name, kind, active, tel, fax, email, contact, contact_phone} */
  /**
   * The % of the real price billed for final products on a priced loading invoice: '' or above 0 (up to 1000; above 100 bills more than the price).
   * A shop's 100 is kept as '' (the full price); an item's 100 is kept (it overrides the shop's %).
   */
  invPct: function (v, item) {
    if (v === '' || v === null || v === undefined) return '';
    var n = Util.num(v);
    Util.require(n !== null && n > 0 && n <= 1000, 'pct_invalid');
    return n === 100 && !item ? '' : Util.round(n);
  },

  /** An item's code on the shop invoices (the accounting system's), or none: letters, digits, - . / _, at most 20. */
  invCode: function (v) {
    var c = Util.clean(v);
    Util.require(/^[A-Za-z0-9._\/-]{0,20}$/.test(c), 'inv_code_invalid', c);
    return c;
  },

  saveParty: function (session, p) {
    return withLock(function () {
      var name = Util.clean(p.name);
      Util.require(name, 'name_required');
      var dup = Repo.all('Parties').filter(function (x) { return Util.key(x.name) === Util.key(name) && x.party_id !== p.party_id; });
      Util.require(!dup.length, 'name_taken', dup.length ? dup[0].party_id : '');
      if (!p.party_id) {
        Util.require(PARTY_KINDS.indexOf(p.kind) >= 0, 'kind_invalid');
        var n = 0;
        Repo.column('Parties', 'party_id').forEach(function (id) { n = Math.max(n, Number(String(id).slice(1)) || 0); });
        var party = { party_id: 'P' + Util.pad(n + 1, 3), name: name, kind: p.kind, active: true, producing: p.kind === 'section' && p.producing === true,
                      at_shop: p.kind === 'section' ? Masters.atShop(p.at_shop) : '', inv_prices: p.kind === 'shop' && p.inv_prices === true,
                      inv_pct: p.kind === 'shop' && p.inv_pct !== undefined ? Masters.invPct(p.inv_pct) : '',
                      inv_pct_store: p.kind === 'shop' && p.inv_pct_store !== undefined ? Masters.invPct(p.inv_pct_store) : '' };
        PARTY_CONTACT.forEach(function (c) { if (p[c] !== undefined) party[c] = Util.clean(p[c]); });
        Repo.append('Parties', [party]);
        Audit.log(session.user_id, 'party_create', 'Parties', party.party_id, null, party);
        return { party: party, version: Version.bump() };
      }
      var cur = Repo.find('Parties', 'party_id', p.party_id);
      Util.require(cur, 'not_found');
      var ch = {};
      if (name !== cur.name) { Perm.require(session, 'rename.parties'); ch.name = name; }
      // a department that is really a shop becomes one (or back): same ID, so its issues and history stay
      if (p.kind !== undefined && p.kind !== cur.kind) {
        Util.require(TAKER_KINDS.indexOf(cur.kind) >= 0 && TAKER_KINDS.indexOf(p.kind) >= 0, 'kind_invalid');
        Perm.require(session, 'rename.parties');
        ch.kind = p.kind;
        if (p.kind !== 'section') ch.producing = false;
      }
      if (p.active !== undefined && (p.active === true) !== (cur.active === true)) {
        Perm.require(session, 'rename.parties');
        ch.active = p.active === true;
      }
      // a department that makes products (its products' shop-order lines go to it), or not (cleaning, management…)
      if (p.producing !== undefined && cur.kind === 'section' && (p.producing === true) !== (cur.producing === true)) {
        Perm.require(session, 'rename.parties');
        ch.producing = p.producing === true;
      }
      // where a department works: the factory (''), or a shop (its products are picked up there)
      if (p.at_shop !== undefined && cur.kind === 'section' && String(p.at_shop || '') !== String(cur.at_shop || '')) {
        Perm.require(session, 'rename.parties');
        ch.at_shop = Masters.atShop(p.at_shop);
      }
      // a shop whose loading invoice (given to the driver) shows the unit price and the amount
      if (p.inv_prices !== undefined && (p.kind || cur.kind) === 'shop' && (p.inv_prices === true) !== (cur.inv_prices === true)) {
        Perm.require(session, 'rename.parties');
        ch.inv_prices = p.inv_prices === true;
      }
      // the share of the real price billed for the final products on that invoice (empty: 100%)
      if (p.inv_pct !== undefined && (p.kind || cur.kind) === 'shop' && String(Masters.invPct(p.inv_pct)) !== String(cur.inv_pct === undefined || cur.inv_pct === null ? '' : cur.inv_pct)) {
        Perm.require(session, 'rename.parties');
        ch.inv_pct = Masters.invPct(p.inv_pct);
      }
      // the same for the store items (the raw materials: every store but the final products')
      if (p.inv_pct_store !== undefined && (p.kind || cur.kind) === 'shop' && String(Masters.invPct(p.inv_pct_store)) !== String(cur.inv_pct_store === undefined || cur.inv_pct_store === null ? '' : cur.inv_pct_store)) {
        Perm.require(session, 'rename.parties');
        ch.inv_pct_store = Masters.invPct(p.inv_pct_store);
      }
      // a supplier's contact details (printed on the LPO): whoever may add suppliers keeps them up to date
      PARTY_CONTACT.forEach(function (c) { if (p[c] !== undefined && Util.clean(p[c]) !== String(cur[c] || '')) ch[c] = Util.clean(p[c]); });
      var res = Repo.update('Parties', 'party_id', cur.party_id, ch);
      Audit.log(session.user_id, 'party_update', 'Parties', cur.party_id, res.before, res.after);
      return { party: res.after, version: Version.bump() };
    });
  },

  /**
   * payload: {location_id?, name, store, active}. Receipts keep the location's name as it was,
   * so a rename shows in new receipts only. Like parties: anyone with "masters" adds, the admin
   * renames or switches off (a switched-off location leaves the list, its history stays).
   */
  saveLocation: function (session, p) {
    return withLock(function () {
      var name = Util.clean(p.name);
      Util.require(name, 'name_required');
      var dup = Repo.all('Locations').filter(function (x) { return Util.key(x.name) === Util.key(name) && x.location_id !== p.location_id; });
      Util.require(!dup.length, 'name_taken', dup.length ? dup[0].location_id : '');
      var store = p.store !== undefined ? p.store : (p.category === 'Packaging' ? 'PACK' : p.category === 'Food' ? 'DRY' : '');
      if (!p.location_id) {
        Util.require(Stores.valid(store), 'store_invalid');
        var n = 0;
        Repo.column('Locations', 'location_id').forEach(function (id) { n = Math.max(n, Number(String(id).slice(1)) || 0); });
        var loc = { location_id: 'L' + Util.pad(n + 1, 2), name: name, category: Stores.categoryOf(store), active: true, store: store };
        Repo.append('Locations', [loc]);
        Audit.log(session.user_id, 'location_create', 'Locations', loc.location_id, null, loc);
        return { location: loc, version: Version.bump() };
      }
      var cur = Repo.find('Locations', 'location_id', p.location_id);
      Util.require(cur, 'not_found');
      var ch = {};
      if (name !== cur.name) { Perm.require(session, 'rename.locations'); ch.name = name; }
      if ((p.store !== undefined || p.category !== undefined) && store !== Stores.of(cur) &&
          !(p.store === undefined && Stores.categoryOf(Stores.of(cur)) === p.category)) {
        Util.require(Stores.valid(store), 'store_invalid');
        Perm.require(session, 'rename.locations');
        ch.store = store;
        ch.category = Stores.categoryOf(store);
      }
      if (p.active !== undefined && (p.active === true) !== (cur.active === true)) {
        Perm.require(session, 'rename.locations');
        ch.active = p.active === true;
      }
      var res = Repo.update('Locations', 'location_id', cur.location_id, ch);
      Audit.log(session.user_id, 'location_update', 'Locations', cur.location_id, res.before, res.after);
      return { location: res.after, version: Version.bump() };
    });
  },

  /** First run of the Units sheet: the usual units plus every unit the items already use. */
  seedUnits: function () {
    if (Repo.all('Units').length) return;
    var seen = {};
    var units = DEFAULT_UNITS.concat(Repo.column('Items', 'unit')).map(function (u) { return Util.clean(u).toUpperCase(); })
      .filter(function (u) { if (!u || seen[u]) return false; seen[u] = true; return true; });
    Repo.append('Units', units.map(function (u) { return { unit: u, active: true }; }));
  },

  /**
   * payload: {unit, active}. Items, balances and movements keep the unit as text, so a unit is never
   * renamed: a new one is added and the old one switched off (it leaves the lists, history stays).
   */
  saveUnit: function (session, p) {
    return withLock(function () {
      var unit = Util.clean(p.unit).toUpperCase();
      Util.require(unit, 'name_required');
      var cur = Repo.find('Units', 'unit', unit);
      if (!cur) {
        Repo.append('Units', [{ unit: unit, active: true }]);
        Audit.log(session.user_id, 'unit_create', 'Units', unit, null, { unit: unit, active: true });
        return { unit: unit, version: Version.bump() };
      }
      Util.require(p.active !== undefined, 'name_taken', unit);
      if ((p.active === true) === (cur.active === true)) return { unit: unit, version: Version.get() };
      Perm.require(session, 'rename.units');
      var res = Repo.update('Units', 'unit', unit, { active: p.active === true });
      Audit.log(session.user_id, 'unit_update', 'Units', unit, res.before, res.after);
      return { unit: unit, version: Version.bump() };
    });
  },

  /** payload: {list: 'FAST'|'SENSITIVE', item_ids: [...]} – replaces that list. */
  saveList: function (session, p) {
    Util.require(['FAST', 'SENSITIVE'].indexOf(p.list) >= 0, 'list_invalid');
    return withLock(function () {
      var ids = (p.item_ids || []).filter(function (id, i, a) { return a.indexOf(id) === i; });
      ids.forEach(function (id) { Util.require(Repo.find('Items', 'item_id', id), 'item_unknown', id); });
      // each user keeps their own list; the others' lists (and the shared one) stay as they are.
      // An emptied list is remembered by a marker row (LIST#), so the shared list does not come back.
      Perm.require(session, 'report.' + (p.list === 'FAST' ? 'fast' : 'sensitive'));
      var me = session.user_id;
      var keep = Repo.all('Lists').filter(function (r) {
        return !((r.list === p.list || r.list === p.list + '#') && String(r.user_id || '') === me);
      });
      var rows = ids.length ? ids.map(function (id) { return { list: p.list, item_id: id, user_id: me }; })
                            : [{ list: p.list + '#', item_id: '', user_id: me }];
      Repo.replaceAll('Lists', keep.concat(rows));
      Audit.log(session.user_id, 'list_save', 'Lists', p.list, null, { count: ids.length });
      return { count: ids.length, version: Version.bump() };
    });
  },

  /** payload: {product, lines: [{item_id, qty_per_unit}], cost_only} – replaces that product's recipe.
   *  cost_only: the recipe only prices the product; producing it takes nothing from the stores. */
  saveRecipe: function (session, p) {
    var product = Util.clean(p.product);
    Util.require(product, 'name_required');
    return withLock(function () {
      var lines = (p.lines || []).filter(function (l) { return Util.num(l.qty_per_unit) > 0; });
      // a line names an item, or a family (a generic material: the brand is chosen when producing)
      lines.forEach(function (l) { Util.require(Families.isId(l.item_id) ? Repo.find('Families', 'family_id', l.item_id) : Repo.find('Items', 'item_id', l.item_id), 'item_unknown', l.item_id); });
      var all = Repo.all('Recipes');
      var keep = all.filter(function (r) { return Util.key(r.product) !== Util.key(product); });
      // what the recipe was, for the audit (each line: item, quantity per unit, turned off)
      var line = function (r) { return r.item_id + ' ' + Util.round(Number(r.qty_per_unit) * 1e6) / 1e6 + (r.off === true ? ' off' : ''); };
      var before = all.filter(function (r) { return Util.key(r.product) === Util.key(product); }).map(line);
      var rows = lines.map(function (l) {
        return { product: product, item_id: l.item_id, qty_per_unit: Util.num(l.qty_per_unit), cost_only: p.cost_only === true, off: l.off === true };
      });
      Repo.replaceAll('Recipes', keep.concat(rows));
      Audit.log(session.user_id, p.from_calc ? 'recipe_calc_save' : 'recipe_save', 'Recipes', product, { lines: before }, { lines: rows.map(line), cost_only: p.cost_only === true });
      return { lines: lines.length, version: Version.bump() };
    });
  },

  /**
   * The recipes sheet: rows {product, product_ar, ingredient, qty} – qty per unit of the product, in the ingredient's unit.
   * A product is a final product found by its name (English or Arabic); an ingredient is a generic material (by its name),
   * else an item. Lines not found are left out and listed. Without apply: what would happen. With apply: the recipe of
   * each product found is replaced by its lines found.
   */
  importRecipes: function (session, p) {
    var k = function (s) { return Util.key(s).replace(/[^A-Z0-9\u0600-\u06FF]/g, ''); };
    var items = Repo.all('Items').filter(function (i) { return i.active === true; });
    var finals = items.filter(function (i) { return Stores.of(i) === 'FINAL'; });
    var fams = Repo.all('Families').filter(function (f) { return f.active === true; });
    var findProduct = function (en, ar) {
      return finals.filter(function (i) {
        var names = [i.name, i.name_ar].concat(String(i.aliases || '').split(' | ')).map(k).filter(String);
        return (en && names.indexOf(k(en)) >= 0) || (ar && names.indexOf(k(ar)) >= 0);
      })[0];
    };
    var findIngredient = function (name) {
      var f = fams.filter(function (x) { return k(x.name) === k(name) || (x.name_ar && k(x.name_ar) === k(name)); })[0];
      if (f) return f.family_id;
      var it = items.filter(function (x) { return k(x.name) === k(name) || (x.name_ar && k(x.name_ar) === k(name)); })[0];
      return it ? it.item_id : '';
    };
    var byProduct = {}, order = [], noProduct = {}, noIngredient = [], noQty = [];
    (p.rows || []).forEach(function (r) {
      var en = Util.clean(r.product), ar = Util.clean(r.product_ar), ing = Util.clean(r.ingredient), qty = Util.num(r.qty);
      if (!en && !ar) return;
      var prod = findProduct(en, ar);
      if (!prod) { noProduct[en || ar] = true; return; }
      if (!ing) { noIngredient.push((en || ar) + ': —'); return; }
      var id = findIngredient(ing);
      if (!id) { noIngredient.push((en || ar) + ': ' + ing); return; }
      if (!(qty > 0)) { noQty.push((en || ar) + ': ' + ing); return; }
      if (!byProduct[prod.item_id]) { byProduct[prod.item_id] = { item: prod, lines: {} }; order.push(prod.item_id); }
      var b = byProduct[prod.item_id];
      b.lines[id] = Util.round((b.lines[id] || 0) + qty);
    });
    var out = { products: order.length, lines: order.reduce(function (a, id) { return a + Object.keys(byProduct[id].lines).length; }, 0),
                no_product: Object.keys(noProduct), no_ingredient: noIngredient, no_qty: noQty,
                found: order.map(function (id) { return byProduct[id].item.name; }) };
    if (!p.apply) return out;
    return withLock(function () {
      var all = Repo.all('Recipes');
      var names = order.map(function (id) { return Util.key(byProduct[id].item.name); });
      var keep = all.filter(function (r) { return names.indexOf(Util.key(r.product)) < 0; });
      var add = [];
      order.forEach(function (id) {
        var b = byProduct[id];
        var costOnly = all.some(function (r) { return Util.key(r.product) === Util.key(b.item.name) && r.cost_only === true; });
        Object.keys(b.lines).forEach(function (iid) { add.push({ product: b.item.name, item_id: iid, qty_per_unit: b.lines[iid], cost_only: costOnly }); });
      });
      Repo.replaceAll('Recipes', keep.concat(add));
      Audit.log(session.user_id, 'recipes_import', 'Recipes', '', null, { products: out.products, lines: out.lines });
      out.done = true;
      out.version = Version.bump();
      return out;
    });
  },

  /** Everything the app needs to work offline, except the movement history. */
  bootstrap: function (session) {
    var settings = Settings.all();
    var batches = Batches.all();
    ['seq_movement', 'migrated_from', 'migrated_at'].forEach(function (k) { delete settings[k]; });
    // signatures are pictures: only the LPO / cash sheet screens ask for them (lpo.signatures)
    Object.keys(settings).forEach(function (k) { if (k.indexOf('sig_') === 0) delete settings[k]; });
    return {
      user: session,
      permissions: session.perms,
      caps: session.caps,
      // who entered a record: names only, shown in the records lists
      user_names: (function () { var o = {}; Repo.all('Users').forEach(function (u) { o[u.user_id] = u.display_name; }); return o; })(),
      perm_tree: Perm.has(session, 'users.save') ? PERM_TREE : [],
      role_caps: Perm.has(session, 'users.save') ? ROLE_CAPS : {},
      version: Version.get(),
      today: Util.today(),
      settings: settings,
      items: Repo.raw('Items'),
      parties: Repo.raw('Parties'),
      locations: Repo.raw('Locations'),
      units: Repo.raw('Units'),
      purposes: Repo.raw('Purposes'),
      // the user's own report lists; a list they never edited is the shared one (from before personal lists)
      lists: (function () {
        var all = Repo.all('Lists'), me = session.user_id, out = [];
        ['FAST', 'SENSITIVE'].forEach(function (name) {
          var own = all.filter(function (r) { return (r.list === name || r.list === name + '#') && String(r.user_id || '') === me; });
          var rows = own.length ? own.filter(function (r) { return r.list === name; })
                                : all.filter(function (r) { return r.list === name && !r.user_id; });
          rows.forEach(function (r) { out.push([r.list, r.item_id]); });
        });
        return { columns: ['list', 'item_id'], rows: out };
      })(),
      recipes: Repo.raw('Recipes'),
      families: Repo.raw('Families'),
      vehicles: Repo.raw('Vehicles'),
      balances: (function () {
        // last_expiry = the nearest expiry of what is still in stock (not the last receipt's)
        var raw = Repo.raw('Balances'), near = Batches.nearest(batches), c = raw.columns.indexOf('last_expiry'), k = raw.columns.indexOf('item_id');
        raw.rows.forEach(function (r) { if (near[r[k]] !== undefined) r[c] = near[r[k]]; });
        return raw;
      })(),
      batches: (function () {
        var o = {};
        Object.keys(batches).forEach(function (id) { o[id] = batches[id].map(function (x) { return [x.expiry, x.qty]; }); });
        return o;
      })(),
      // the final products received into the store (Receive goods): they have a record of in and out, unlike
      // the products made and sent out at once; the store's filter and the dashboard count only these
      received_final: (function () {
        var seen = {};
        Repo.all('Movements').forEach(function (m) {
          if (m.kind !== 'RECEIPT' || m.status === 'deleted' || seen[m.item_id]) return;
          if (Stores.of(Repo.find('Items', 'item_id', m.item_id)) === 'FINAL') seen[m.item_id] = true;
        });
        return Object.keys(seen);
      })(),
      reserved: Shop.reservedMap(),
      requests_todo: Perm.has(session, 'nav.requests') ? Requests.todo(session) : 0,
      hr_todo: Hr.todo(session) + Penalties.todo(session),
      // the numbers on the HR screen's tabs, and the banners (a new penalty in red, a request accepted in green)
      hr_counts: Hr.counts(session),
      hr_live: Hr.live(),
      maint_todo: Maint.todo(session),
      // expired stock asked to be thrown away, waiting for distribution
      disposals: Batches.disposals(session),
      orders_pending: (Perm.has(session, 'orders.approve') ? Orders.pending() : 0) + (Perm.has(session, 'orders.route') ? Orders.pendingSpecial() : 0),
      follow_late: Perm.has(session, 'orders.follow') ? Orders.followLate() : 0,
      // customers' orders from their phones: the shop that makes them sees the screen, with the new ones on the menu
      online_mine: Perm.has(session, 'nav.online') && Online.mine(session, Online.cfg().shop),
      online_new: Perm.has(session, 'online.accept') ? Online.pending(session) : 0,
      // the driver: customers' orders on the way with them; a cashier: orders to be paid at their shop
      // the driver's phone shares its position while a trip or a customer's order is on its way
      on_shift: session.role === 'driver' && !!Fleet.onShift(session.user_id),
      // a driver whose car is not checked today: a thin reminder on every screen
      check_due: session.role === 'driver' && Perm.has(session, 'fleet.add') && !Fleet.checkedToday(session.user_id),
      drive_share: session.role === 'driver' && (!!Fleet.onShift(session.user_id) || Trips.activeOf(session.user_id).length > 0 || Repo.all('OnlineOrders').some(function (o) { return o.driver === session.user_id && o.status === 'out'; })),
      fleet_open: Perm.has(session, 'fleet.close') ? Fleet.openCount() : 0,
      online_drive: Perm.has(session, 'online.driverList') ? Repo.all('OnlineOrders').filter(function (o) { return o.driver === session.user_id && (o.status === 'handed' || o.status === 'out'); }).length : -1,
      online_pay: (function () {
        if (!Perm.has(session, 'online.pay')) return -1;
        var shop = String((Repo.find('Users', 'user_id', session.user_id) || {}).shop || '');
        return shop ? Repo.all('OnlineOrders').filter(function (o) { return o.pay === 'shop' && o.status === 'accepted' && !o.paid_at && o.pay_shop === shop; }).length : -1;
      })(),
      branch_late: Perm.has(session, 'branches.summary') ? Branches.late(session) : 0,
      shop_todo: Perm.has(session, 'shop.hand') ? Shop.todo(session) : 0,
      // what the stores could not supply, waiting for purchasing to buy it or say it cannot be found
      shortfalls_open: Perm.has(session, 'shortfall.buy') ? Shortfalls.openCount() : 0,
      // products to make for orders: made when the order is handed (no production step), so only who makes without handing is told
      prod_todo: Perm.has(session, 'production.post') && !Perm.has(session, 'shop.hand') ? Shop.prodTodo(session) : 0,
      order_todo: OrderNotify.todo(session),
      decisions: Masters.decisions(session),
      takings_diffs: Perm.has(session, 'sales.decide') ? Repo.all('Shifts').filter(function (s) {
        return s.received_at && Util.round(Number(s.received_amount) || 0) !== Util.round(Number(s.amount) || 0)
          && daysBetweenIso(String(s.received_at).slice(0, 10), Util.today()) <= 90;
      }).map(function (s) { return String(s.received_at); }) : [],
      sales_channels: Perm.has(session, 'sales.list') || Perm.has(session, 'sales.setChannels') ? Sales.channels() : [],
      // today's takings per shop (shifts ended today; shifts still open counted apart), for the dashboard
      takings_today: Perm.has(session, 'dash.takings') ? (function () {
        var today = Util.today(), by = {};
        Repo.all('Shifts').forEach(function (s) {
          var x = by[s.shop_party_id] || (by[s.shop_party_id] = { shop_party_id: s.shop_party_id, amount: 0, shifts: 0, open: 0 });
          if (!s.closed_at) x.open++;
          else if (String(s.closed_at).slice(0, 10) === today) { x.shifts++; x.amount = Util.round(x.amount + (Number(s.amount) || 0)); }
        });
        Repo.all('DailySales').forEach(function (r) {
          if (r.date !== today || r.status === 'returned') return;
          var x = by[r.shop_party_id] || (by[r.shop_party_id] = { shop_party_id: r.shop_party_id, amount: 0, shifts: 0, open: 0 });
          x.amount = Number(r.total) || 0; x.sheet = true;
        });
        return Object.keys(by).map(function (k) { return by[k]; }).filter(function (x) { return x.shifts || x.open || x.sheet; });
      })() : [],
      // approved purchase orders, for a receipt to name the one it answers
      lpo_open: Perm.has(session, 'nav.receive') ? Lpo.openForReceipt() : [],
      lpo_pending: Perm.has(session, 'lpo.decide') ? LpoReview.pending() : 0,
      // the writer's own LPOs that were approved or rejected: the app shows a mark until they are opened
      lpo_decided: Perm.has(session, 'lpo.save') ? Repo.all('LPOs').filter(function (l) {
        return l.created_by === session.user_id && (l.status === 'approved' || l.status === 'rejected');
      }).map(function (l) { return [l.lpo_id, l.status, l.decided_at]; }) : [],
      // the writer's waiting LPOs with a question from the manager
      lpo_asked: Perm.has(session, 'lpo.save') ? LpoReview.askedOf(session.user_id) : 0,
      cash_pending: Perm.has(session, 'cash.decide') ? Repo.all('CashSheets').filter(function (l) { return l.status === 'submitted'; }).length : 0,
      cash_decided: Perm.has(session, 'cash.save') ? Repo.all('CashSheets').filter(function (l) {
        return l.created_by === session.user_id && (l.status === 'approved' || l.status === 'rejected');
      }).map(function (l) { return [l.sheet_id, l.status, l.decided_at]; }) : [],
      lpo_terms: Perm.has(session, 'nav.lpo') ? Settings.get('lpo_terms', LPO_DEFAULT_TERMS) : '',
      lpo_company: Perm.has(session, 'nav.lpo') ? Settings.get('lpo_company', LPO_DEFAULT_COMPANY) : '',
      contacts: Perm.has(session, 'see_prices') ? Repo.raw('Contacts') : { columns: [], rows: [] }
    };
  }
};

/**
 * The admin's own decisions: the approvals this user holds that no other active user (not an admin, not the
 * developer's account) holds too – those are the team's. [{key, route, count}], only those waiting.
 */
/** The latest price paid for each item, per stock unit (its latest receipt with an amount). */
Masters.lastCosts = function () {
  var cost = {}, last = {};
  Repo.all('Movements').forEach(function (m) {
    if (m.kind !== 'RECEIPT' || m.status === 'deleted' || !(Number(m.qty) > 0)) return;
    var amount = Number(m.final_amount !== '' && m.final_amount !== undefined ? m.final_amount : m.amount);
    if (!(amount > 0)) return;
    var k = String(m.date) + '|' + String(m.movement_id);
    if (!last[m.item_id] || k > last[m.item_id]) { last[m.item_id] = k; cost[m.item_id] = { unit: amount / Number(m.qty), date: String(m.date) }; }
  });
  return cost;
};

/** A product's cost from its recipe, at the latest prices paid: {cost (per unit of the product), lines, missing}. */
Masters.recipeCost = function (product, costs) {
  costs = costs || Masters.lastCosts();
  var k = Util.key(product), total = 0, missing = [];
  var lines = Repo.all('Recipes').filter(function (r) { return Util.key(r.product) === k && r.off !== true; }).map(function (r) {
    var c = Families.isId(r.item_id) ? Families.cost(r.item_id, costs) : costs[r.item_id], q = Number(r.qty_per_unit) || 0;
    if (!c) missing.push(r.item_id); else total += q * c.unit;
    return { item_id: r.item_id, qty: q, unit_cost: c ? Util.round(c.unit * 1000) / 1000 : '', date: c ? c.date : '', amount: c ? Util.round(q * c.unit * 100) / 100 : '' };
  });
  var cost = lines.length && !missing.length ? Util.round(total * 100) / 100 : '';
  // the running costs (electricity, salaries…) as a share of the materials, from the latest period entered
  // ...or the product's own estimate (per unit), when one was written for it
  var rate = Overhead.rate();
  var fin = Repo.all('Items').filter(function (i) { return Util.key(i.name) === k && Stores.of(i) === 'FINAL'; })[0];
  var own = fin ? Overhead.ofProduct(fin.item_id) : null;
  var oh = cost === '' ? '' : own ? own.per_unit : Util.round(cost * rate * 100) / 100;
  return { product: product, lines: lines, cost: cost, missing: missing, overhead_rate: own ? '' : rate, overhead_own: own,
    overhead: oh, total: cost === '' ? '' : Util.round((cost + oh) * 100) / 100,
    cost_only: Repo.all('Recipes').some(function (r) { return Util.key(r.product) === k && r.cost_only === true; }) };
};

/**
 * A final product's price for the loading invoices and the items table when none is set: its cost
 * (with the running costs when known), from its recipe at the latest prices paid; null when unknown.
 */
Masters.costPrice = function (item, costs) {
  if (!item || Stores.of(item) !== 'FINAL') return null;
  var c = Masters.recipeCost(item.name, costs);
  var v = c.total !== '' ? c.total : c.cost;
  return v === '' || !(Number(v) > 0) ? null : Number(v);
};

/** Final products whose recipe now costs more than the price set (a purchase made dearer since). */
Masters.costOverPrice = function () {
  var costs = Masters.lastCosts(), seen = {}, n = 0;
  Repo.all('Recipes').forEach(function (r) {
    if (r.off === true) return;
    var k = Util.key(r.product);
    if (seen[k]) return;
    seen[k] = true;
    var it = Repo.all('Items').filter(function (i) { return Util.key(i.name) === k && Stores.of(i) === 'FINAL' && i.active === true; })[0];
    if (!it || it.final_price === '' || it.final_price === undefined) return;
    var c = Masters.recipeCost(r.product, costs).total;
    if (c !== '' && c > Number(it.final_price)) n++;
  });
  return n;
};

var DECISIONS = [
  { key: 'lpo', route: 'lpo', perm: 'lpo.decide', count: function () { return LpoReview.pending(); } },
  { key: 'cash', route: 'lpo', perm: 'cash.decide', count: function () { return Repo.all('CashSheets').filter(function (s) { return s.status === 'submitted'; }).length; } },
  { key: 'counts', route: 'counts', perm: 'counts.approve', count: function () { return Repo.all('Counts').filter(function (c) { return c.status === 'open'; }).length; } },
  { key: 'special', route: 'orderapprove', perm: 'orders.route', count: function () { return Orders.pendingSpecial(); } },
  { key: 'sales', route: 'accounts', perm: 'sales.decide', count: function () { return Repo.all('DailySales').filter(function (r) { return r.status === 'submitted'; }).length; } },
  { key: 'cost', route: 'masters', perm: 'final_price', count: function () { return Masters.costOverPrice(); } }
];

Masters.decisions = function (session) {
  var me = Repo.find('Users', 'user_id', session.user_id) || {};
  if (session.role !== 'admin' || me.developer === true) return [];
  var others = Repo.all('Users').filter(function (u) { return u.active === true && u.user_id !== session.user_id && u.role !== 'admin' && u.developer !== true; })
    .map(function (u) { return Perm.permsOf(u); });
  return DECISIONS.filter(function (d) { return Perm.has(session, d.perm) && !others.some(function (ps) { return ps.indexOf(d.perm) >= 0; }); })
    .map(function (d) { return { key: d.key, route: d.route, count: d.count() }; }).filter(function (d) { return d.count > 0; });
};

/** Minutes without activity before the app goes back to the home screen (0 = never). Read by every device from the bootstrap settings. */
/** The admin: producing takes the recipes' ingredients from the stores, or not (until the recipes are complete). p: {on} */
Masters.saveRecipeStock = function (session, p) {
  return withLock(function () {
    var before = Settings.get('recipes_take_stock', '');
    Settings.set('recipes_take_stock', p.on === true ? '1' : '');
    Audit.log(session.user_id, 'settings_recipe_stock', 'Settings', 'recipes_take_stock', before, p.on === true ? '1' : '');
    return { on: p.on === true, version: Version.bump() };
  });
};

/**
 * Who goods are issued to directly from «Issue goods» (not through a department's request or a shop order):
 * mode 'all' (as before, the default), 'none' (only through the requests) or 'chosen' (the departments and shops
 * in the list). The owner's parties (affiliates) are not concerned: they have no request screen.
 */
Masters.issueDirectOk = function (party) {
  if (!party || party.kind === 'affiliate') return true;
  var mode = Settings.get('issue_direct', '') || 'all';
  if (mode === 'all') return true;
  if (mode === 'none') return false;
  return String(Settings.get('issue_direct_list', '')).split(',').indexOf(String(party.party_id)) >= 0;
};

Masters.saveIssueDirect = function (session, p) {
  var mode = String(p.mode || '');
  Util.require(['all', 'none', 'chosen'].indexOf(mode) >= 0, 'issue_direct_mode');
  var ids = (p.parties || []).map(String).filter(function (id) {
    var x = Repo.find('Parties', 'party_id', id); return x && (x.kind === 'section' || x.kind === 'shop');
  });
  if (mode === 'chosen') Util.require(ids.length, 'issue_direct_none_chosen');
  return withLock(function () {
    var before = { mode: Settings.get('issue_direct', '') || 'all', list: Settings.get('issue_direct_list', '') };
    Settings.set('issue_direct', mode);
    Settings.set('issue_direct_list', mode === 'chosen' ? ids.join(',') : before.list);
    Audit.log(session.user_id, 'settings_issue_direct', 'Settings', 'issue_direct', before, { mode: mode, list: Settings.get('issue_direct_list', '') });
    return { mode: mode, version: Version.bump() };
  });
};

/** The address of MyFiles (the admin staff's app): a button opens it for the admin and HR. '' = no button. */
Masters.saveMyFilesUrl = function (session, p) {
  var url = Util.clean(p.url);
  Util.require(!url || /^https?:\/\/[^\s]+$/.test(url), 'url_invalid');
  return withLock(function () {
    var before = Settings.get('myfiles_url', '');
    Settings.set('myfiles_url', url);
    Audit.log(session.user_id, 'settings_myfiles_url', 'Settings', 'myfiles_url', before, url);
    return { url: url, version: Version.bump() };
  });
};

/** The hour the working day starts (0-12): a normal order made before it is for that same morning. p: {hour} */
Masters.saveDayStart = function (session, p) {
  var n = Util.num(p.hour);
  Util.require(n !== null && n >= 0 && n <= 12 && Math.round(n) === n, 'day_start_invalid');
  return withLock(function () {
    var before = Settings.get('day_start_hour', '');
    Settings.set('day_start_hour', String(n));
    Audit.log(session.user_id, 'settings_day_start', 'Settings', 'day_start_hour', before, n);
    return { hour: n, version: Version.bump() };
  });
};

Masters.saveIdle = function (session, p) {
  var m = Util.num(p.minutes);
  Util.require(m !== null && m >= 0 && m <= 240 && Math.round(m) === m, 'idle_minutes_invalid');
  return withLock(function () {
    var before = Settings.get('idle_home_minutes', '');
    Settings.set('idle_home_minutes', String(m));
    Audit.log(session.user_id, 'settings_idle', 'Settings', 'idle_home_minutes', before, m);
    return { minutes: m, version: Version.bump() };
  });
};

/** Arabic names of many items at once (an imported list): p.names [{item_id, name_ar}]; '' clears one. */
Masters.namesAr = function (session, p) {
  var given = {};
  (p.names || []).forEach(function (x) { if (x && x.item_id) given[String(x.item_id).trim()] = Util.clean(x.name_ar); });
  var ids = Object.keys(given);
  Util.require(ids.length, 'nothing_to_save');
  return withLock(function () {
    var n = 0;
    Repo.setColumn('Items', 'name_ar', function (i) {
      if (!(i.item_id in given) || given[i.item_id] === String(i.name_ar || '')) return String(i.name_ar || '');
      n++;
      return given[i.item_id];
    });
    Audit.log(session.user_id, 'items_names_ar', 'Items', '', null, { changed: n, sent: ids.length });
    return { changed: n, version: Version.bump() };
  });
};

/**
 * Final products from a price list, at once: p.rows [{dept, name, name_ar, unit, price}], p.apply.
 * Without apply it only says what would happen (the admin checks first). A department is found by its
 * name, or made (a producing department); a product is found by its name (or an old name): its
 * department, Arabic name and price are updated; a new one goes to the FINAL store. A name already
 * used by a raw material is never turned into a product: that line is left for the admin.
 */
Masters.UNIT_ALIASES = { 'PC/PCS': 'PC', 'PCS': 'PC', 'PIECE': 'PC', 'LRT': 'L', 'LTR': 'L' };
/** The ways a department is written: "Section (الكنافة) Kunafa", "Kunafa" and "الكنافة" are the same one. */
Masters.deptKeys = function (name) {
  var s = String(name || ''), keys = [Util.key(s)];
  var inside = (s.match(/\(([^)]*)\)/) || [])[1];
  if (inside && Util.key(inside)) keys.push(Util.key(inside));
  var outside = Util.key(s.replace(/\([^)]*\)/g, ' ').replace(/\bsection\b/ig, ' '));
  if (outside) keys.push(outside);
  return keys;
};
/**
 * Raw materials from a sheet (name, name_ar, unit, store, family, family_ar, family_unit, factor): checked first, then
 * saved at once. Each one is classed in its generic material (made when new) with what one of its units holds.
 * A name already there is left as it is (nothing is overwritten).
 */
Masters.importRaw = function (session, p) {
  var rows = (p.rows || []).slice(0, 1000);
  Util.require(rows.length, 'nothing_to_save');
  var names = {}, fams = {}, seen = {};
  Repo.all('Items').forEach(function (i) { names[Util.key(i.name)] = i; });
  Repo.all('Families').forEach(function (f) { fams[Util.key(f.name)] = f; if (f.name_ar) fams[Util.key(f.name_ar)] = f; });
  var plan = rows.map(function (r, ix) {
    var l = { line: ix + 1, name: Util.clean(r.name), name_ar: Util.clean(r.name_ar), store: Util.clean(r.store).toUpperCase() || 'DRY',
              family: Util.clean(r.family), family_ar: Util.clean(r.family_ar), family_unit: Util.clean(r.family_unit).toUpperCase() || 'KG',
              factor: Util.num(r.factor) };
    var u = Util.clean(r.unit).toUpperCase();
    l.unit = Masters.UNIT_ALIASES[u] || u;
    if (!l.name) { l.action = 'bad'; l.why = 'name_required'; return l; }
    if (!l.unit) { l.action = 'bad'; l.why = 'unit_required'; return l; }
    if (!Stores.valid(l.store) || Families.RAW_STORES.indexOf(l.store) < 0) { l.action = 'bad'; l.why = 'store_invalid'; return l; }
    if (!l.family && !l.family_ar) { l.action = 'bad'; l.why = 'family_required'; return l; }
    if (!(l.factor > 0)) { l.action = 'bad'; l.why = 'family_factor'; return l; }
    var k = Util.key(l.name);
    if (seen[k]) { l.action = 'dup'; l.why = String(seen[k]); return l; }
    seen[k] = l.line;
    if (names[k]) { l.action = 'exists'; l.item_id = names[k].item_id; return l; }
    var f = fams[Util.key(l.family)] || fams[Util.key(l.family_ar)];
    l.family_id = f ? f.family_id : '';
    l.action = 'new';
    return l;
  });
  var counts = {};
  plan.forEach(function (l) { counts[l.action] = (counts[l.action] || 0) + 1; });
  var newFams = {};
  plan.forEach(function (l) { if (l.action === 'new' && !l.family_id) newFams[Util.key(l.family || l.family_ar)] = l.family || l.family_ar; });
  var out = { plan: plan, counts: counts, new_families: Object.keys(newFams).map(function (k) { return newFams[k]; }) };
  if (!p.apply) return out;
  return withLock(function () {
    var made = 0, famIds = {};
    plan.forEach(function (l) {
      if (l.action !== 'new') return;
      var fk = Util.key(l.family || l.family_ar);
      var q = { name: l.name, name_ar: l.name_ar, unit: l.unit, store: l.store, family_factor: l.factor };
      if (l.family_id || famIds[fk]) q.family_id = l.family_id || famIds[fk];
      else q.new_family = { name: l.family || l.family_ar, name_ar: l.family_ar, unit: l.family_unit };
      var res = Masters.saveItem(session, q);
      var it = Repo.find('Items', 'item_id', (res && res.item && res.item.item_id) || (res && res.item_id) || '') || Repo.all('Items').filter(function (i) { return Util.key(i.name) === Util.key(l.name); })[0];
      if (it && !famIds[fk]) famIds[fk] = it.family_id;
      made++;
    });
    Audit.log(session.user_id, 'items_import_raw', 'Items', '', null, { created: made });
    return { created: made, version: Version.bump() };
  });
};

Masters.importItems = function (session, p) {
  var rows = (p.rows || []).slice(0, 2000);
  Util.require(rows.length, 'nothing_to_save');
  var prices = Perm.has(session, 'final_price');
  var run = function () {
    var depts = {}, byName = {}, seen = {}, plan = [], newDepts = [], sections = [];
    Repo.all('Parties').forEach(function (x) { if (x.kind === 'section') { depts[Util.key(x.name)] = x; sections.push(x); } });
    // a department written another way in the list is the existing one (unless it could be two)
    var findDept = function (name) {
      if (depts[Util.key(name)]) return depts[Util.key(name)];
      var mine = Masters.deptKeys(name);
      var hits = sections.filter(function (x) { return Masters.deptKeys(x.name).some(function (k) { return mine.indexOf(k) >= 0; }); });
      if (hits.length > 1) return 'ambiguous';
      if (hits.length) depts[Util.key(name)] = hits[0];
      return hits[0] || null;
    };
    Repo.all('Items').forEach(function (i) {
      byName[Util.key(i.name)] = i;
      String(i.aliases || '').split(' | ').filter(String).forEach(function (a) { if (!byName[Util.key(a)]) byName[Util.key(a)] = i; });
    });
    rows.forEach(function (r, ix) {
      var line = { line: ix + 1, name: Util.clean(r && r.name), name_ar: Util.clean(r && r.name_ar), dept: Util.clean(r && r.dept), old_name: Util.clean(r && r.old_name) };
      var u = Util.clean(r && r.unit).toUpperCase();
      line.unit = Masters.UNIT_ALIASES[u] || u;
      var price = r && r.price !== undefined && r.price !== null && String(r.price).trim() !== '' ? Util.num(r.price) : '';
      line.price = price;
      plan.push(line);
      if (!line.name || !line.dept) { line.action = 'bad'; line.why = 'name_dept_required'; return; }
      if (price === null || (price !== '' && price < 0)) { line.action = 'bad'; line.why = 'price_invalid'; return; }
      var k = Util.key(line.name);
      if (seen[k]) { line.action = 'dup'; line.why = String(seen[k]); return; }
      seen[k] = line.line;
      var found = findDept(line.dept);
      if (found === 'ambiguous') { line.action = 'bad'; line.why = 'dept_ambiguous'; return; }
      if (!found) { depts[Util.key(line.dept)] = { party_id: '', name: line.dept, kind: 'section' }; newDepts.push(line.dept); }
      line.dept_id = depts[Util.key(line.dept)].party_id;
      line.dept_name = depts[Util.key(line.dept)].name;
      var cur = byName[k];
      // renamed in the list: the product under its old name gets the new one (a raw material never does)
      if (!cur && line.old_name && byName[Util.key(line.old_name)] && Stores.of(byName[Util.key(line.old_name)]) === 'FINAL' && !seen['old:' + Util.key(line.old_name)]) {
        cur = byName[Util.key(line.old_name)];
        seen['old:' + Util.key(line.old_name)] = line.line;
        line.renamed_from = cur.name;
      }
      if (!cur) {
        if (!line.unit) { line.action = 'bad'; line.why = 'unit_required'; return; }
        line.action = 'new';
        return;
      }
      line.item_id = cur.item_id;
      if (Stores.of(cur) !== 'FINAL') { line.action = 'conflict'; line.why = Stores.of(cur); return; }
      var d = depts[Util.key(line.dept)], ch = line.renamed_from ? ['name'] : [];
      if (String(cur.dept || '') !== String(d.party_id || '-')) ch.push('dept');
      if (line.name_ar && line.name_ar !== String(cur.name_ar || '')) ch.push('name_ar');
      if (prices && price !== '' && String(price) !== String(cur.final_price === undefined ? '' : cur.final_price)) ch.push('price');
      if (line.unit && line.unit !== String(cur.unit || '').toUpperCase()) line.unit_differs = String(cur.unit);
      line.action = ch.length ? 'update' : 'same';
      line.changes = ch;
    });
    var counts = {};
    plan.forEach(function (l) { counts[l.action] = (counts[l.action] || 0) + 1; });
    var res = { plan: plan, new_depts: newDepts, counts: counts, prices: prices };
    if (!p.apply) return res;

    Perm.require(session, 'add_items');
    var n = 0, np = 0, now = Util.nowIso(), created = [], updated = [];
    Repo.column('Parties', 'party_id').forEach(function (id) { np = Math.max(np, Number(String(id).slice(1)) || 0); });
    var parties = newDepts.map(function (name) {
      var party = { party_id: 'P' + Util.pad(++np, 3), name: name, kind: 'section', active: true, producing: true };
      depts[Util.key(name)] = party;
      return party;
    });
    if (parties.length) Repo.append('Parties', parties);
    Repo.column('Items', 'item_id').forEach(function (id) { n = Math.max(n, Number(String(id).slice(1)) || 0); });
    var items = [];
    plan.forEach(function (l) {
      var d = depts[Util.key(l.dept)];
      if (l.action === 'new') {
        var item = { item_id: 'I' + Util.pad(++n, 4), name: l.name, category: Stores.categoryOf('FINAL'), unit: l.unit, min_stock: 0, image: '',
                     active: true, aliases: '', created_at: now, store: 'FINAL', pack_units: '', report_unit: '', sale_price: '', shop_orderable: false,
                     store_unit: '', final_price: prices && l.price !== '' ? Util.round(l.price) : '', name_ar: l.name_ar, dept: d.party_id };
        items.push(item);
        l.item_id = item.item_id;
        created.push(item.item_id);
      } else if (l.action === 'update') {
        var ch = { dept: d.party_id };
        if (l.renamed_from) {
          Perm.require(session, 'rename.items');
          var cur0 = Repo.find('Items', 'item_id', l.item_id), aliases = String(cur0.aliases || '').split(' | ').filter(String);
          if (aliases.indexOf(cur0.name) < 0) aliases.push(cur0.name);
          ch.name = l.name;
          ch.aliases = aliases.join(' | ');
        }
        if (l.changes.indexOf('name_ar') >= 0) ch.name_ar = l.name_ar;
        if (l.changes.indexOf('price') >= 0) ch.final_price = Util.round(l.price);
        Repo.update('Items', 'item_id', l.item_id, ch);
        updated.push(l.item_id);
      }
    });
    if (items.length) Repo.append('Items', items);
    Audit.log(session.user_id, 'items_import', 'Items', '', null,
      { created: created, updated: updated, departments: parties.map(function (x) { return x.party_id; }), counts: counts });
    res.created = created.length;
    res.updated = updated.length;
    res.departments = parties.length;
    res.version = Version.bump();
    return res;
  };
  return p.apply ? withLock(run) : run();
};

/** The shop a department works in, or '' (the factory). */
Masters.atShop = function (id) {
  id = String(id || '');
  if (!id) return '';
  var p = Repo.find('Parties', 'party_id', id);
  Util.require(p && p.kind === 'shop', 'shop_invalid');
  return id;
};

/** A department (a section party) for a final product, or '' (checked). */
Masters.deptOf = function (id) {
  id = String(id || '');
  if (!id) return '';
  var p = Repo.find('Parties', 'party_id', id);
  Util.require(p && p.kind === 'section', 'party_not_section');
  return id;
};

function daysBetweenIso(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5); }

/** The items' codes on the shop invoices, from a file: p.codes [{item_id, inv_code}]. An empty code changes nothing. */
Masters.invCodes = function (session, p) {
  Perm.require(session, 'final_price');
  var rows = (p.codes || []).slice(0, 2000).filter(function (r) { return Util.clean(r.inv_code); });
  Util.require(rows.length, 'nothing_to_save');
  return withLock(function () {
    var n = 0, unknown = [];
    rows.forEach(function (r) {
      var it = Repo.find('Items', 'item_id', String(r.item_id || ''));
      if (!it) { unknown.push(String(r.item_id || '')); return; }
      var code = Masters.invCode(r.inv_code), was = String(it.inv_code === undefined || it.inv_code === null ? '' : it.inv_code);
      if (code === was) return;
      Repo.update('Items', 'item_id', it.item_id, { inv_code: code });
      Audit.log(session.user_id, 'item_inv_code', 'Items', it.item_id, { inv_code: was }, { inv_code: code });
      n++;
    });
    return { changed: n, unknown: unknown, version: n ? Version.bump() : Version.get() };
  });
};
