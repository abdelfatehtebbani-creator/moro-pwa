/**
 * ServerReports.gs – the accountant's reports built on the server (MyFiles shows them; MORO's app builds the same
 * reports on the device in app/js/reports.js – the two are kept the same: stock value, cost and margin, takings,
 * sales by channel, losses). A report is {title, subtitle, columns: [{label, type}], rows}; types: t text, n number,
 * m money, d date. In Arabic (p.lang 'ar') the words are read through the reports' dictionary (SREP_AR), as on the app.
 */
var SREP_IDS = ['valuation', 'margin', 'takings', 'salesChannels', 'losses'];
var SREP_STORES = { CHILLED: 'Chilled foods', DRY: 'Dry foods', PACK: 'Packaging', FINAL: 'Final products', CLEAN: 'Cleaning', EQUIP: 'Equipment and tools' };

var SRep = {
  /** p: {id, from, to, asof, stores: [..], lang} */
  build: function (session, p) {
    p = p || {};
    var id = String(p.id || '');
    Util.require(SREP_IDS.indexOf(id) >= 0, 'not_found');
    Util.require(Perm.has(session, 'report.' + id), 'forbidden');
    if (id !== 'valuation') Util.require(Util.isDate(String(p.from || '')) && Util.isDate(String(p.to || '')) && p.from <= p.to, 'dates_invalid');
    var ctx = SRep.context(p);
    var rep = SRep[id](p, ctx, session);
    return p.lang === 'ar' ? SRep.localize(rep) : rep;
  },

  context: function (p) {
    var items = {};
    Repo.all('Items').forEach(function (it) { items[it.item_id] = it; });
    var bal = {};
    Repo.all('Balances').forEach(function (b) { bal[b.item_id] = Number(b.qty) || 0; });
    var parties = {};
    Repo.all('Parties').forEach(function (x) { parties[x.party_id] = x; });
    var movs = Repo.all('Movements').concat(Repo.all('Archive')).filter(function (m) { return m.status !== 'deleted'; });
    var ar = p.lang === 'ar';
    var stores = (p.stores && p.stores.length) ? p.stores : null;
    return {
      items: items, bal: bal, movs: movs, ar: ar,
      name: function (id) { var it = items[id]; if (!it) return id; return ar && String(it.name_ar || '').trim() ? it.name_ar : it.name; },
      party: function (id) { return (parties[id] || {}).name || id; },
      storeOf: function (it) { return !it ? '' : STORES.indexOf(it.store) >= 0 ? it.store : it.category === 'Packaging' ? 'PACK' : 'DRY'; },
      inStores: function (id) { if (!stores) return true; var it = items[id]; return stores.indexOf(STORES.indexOf((it || {}).store) >= 0 ? it.store : (it && it.category === 'Packaging' ? 'PACK' : 'DRY')) >= 0; },
      storesText: function () { return !stores || stores.length === STORES.length ? '' : '  ·  Stores: ' + STORES.filter(function (s) { return stores.indexOf(s) >= 0; }).map(function (s) { return SREP_STORES[s]; }).join(', '); },
      ru: function (id, qty) {
        var it = items[id];
        var f = it && it.report_unit ? Packs.factor(it, it.report_unit) : null;
        return f && f !== 1 ? [Math.round((qty / f) * 1e6) / 1e6, String(it.report_unit).toUpperCase()] : [qty, it ? it.unit : ''];
      },
      inRange: function (d) { d = String(d || '').slice(0, 10); return (!p.from || d >= p.from) && (!p.to || d <= p.to); }
    };
  },

  r6: function (n) { return Math.round(n * 1e6) / 1e6; },
  money: function (v) { return Math.round(v * 100) / 100; },
  cols: function (defs) { return defs.map(function (d) { return { label: d[0], type: d[1] }; }); },
  period: function (p) { return 'Period: ' + p.from + '  to  ' + p.to; },

  /** The last purchase price of each item (per stock unit), from the receipts. */
  unitCosts: function (movs) {
    var last = {};
    movs.forEach(function (m) {
      if (m.kind !== 'RECEIPT' || !(Number(m.qty) > 0)) return;
      var amount = Number(m.final_amount !== '' && m.final_amount !== undefined ? m.final_amount : m.amount);
      if (!(amount > 0)) return;
      var k = String(m.date) + '|' + String(m.movement_id || m.created_at || '');
      var cur = last[m.item_id];
      if (!cur || k > cur.k) last[m.item_id] = { k: k, cost: amount / Number(m.qty) };
    });
    var out = {};
    Object.keys(last).forEach(function (id) { out[id] = last[id].cost; });
    return out;
  },

  // ---------- the value of the stock on a date
  valuation: function (p, c) {
    var at = Util.isDate(String(p.asof || '')) ? p.asof : Util.today();
    var after = {};
    c.movs.forEach(function (m) { if (String(m.date) > at) after[m.item_id] = SRep.r6((after[m.item_id] || 0) + Number(m.qty)); });
    var cost = SRep.unitCosts(c.movs.filter(function (m) { return String(m.date) <= at; }));
    var by = {}, rows = [];
    Object.keys(c.items).forEach(function (id) {
      var it = c.items[id];
      if (!c.inStores(id)) return;
      var q = SRep.r6((c.bal[id] || 0) - (after[id] || 0));
      if (!q && !(p.zero === true && it.active === true)) return;
      var u = cost[id];
      var v = u === undefined ? '' : SRep.money(q * u);
      var st = SREP_STORES[c.storeOf(it)];
      if (v !== '') by[st] = SRep.money((by[st] || 0) + v);
      var r = c.ru(id, q);
      rows.push([st, id, c.name(id), r[0], r[1], u === undefined ? '' : !r[0] ? SRep.money(u / (c.ru(id, 1)[0] || 1)) : SRep.money(v / r[0]), v]);
    });
    rows.sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])) || String(a[2]).localeCompare(String(b[2])); });
    var sts = Object.keys(by).sort();
    sts.forEach(function (st) { rows.push([st, '', 'Total ' + st, '', '', '', by[st]]); });
    if (sts.length) rows.push(['', '', 'Total', '', '', '', SRep.money(sts.reduce(function (a, st) { return a + by[st]; }, 0))]);
    return { title: 'Stock value on ' + at, subtitle: 'Balance on that day at the last purchase price before it' + c.storesText() + '  ·  No price: never bought',
      columns: SRep.cols([['Store', 't'], ['Item no.', 't'], ['Item', 't'], ['Quantity', 'n'], ['Unit', 't'], ['Unit cost (QR)', 'm'], ['Value (QR)', 'm']]), rows: rows };
  },

  // ---------- cost and margin of what was invoiced to the shops
  margin: function (p, c, session) {
    var data = Finance.margin(session, { from: p.from, to: p.to });
    var cost = SRep.unitCosts(c.movs);
    var recipe = {};
    (data.recipes || []).forEach(function (r) { var k = String(r.product).trim().toUpperCase(); (recipe[k] = recipe[k] || []).push(r); });
    var fc = data.family_costs || {};
    var costOf = function (id) {
      var it = c.items[id];
      if (!it) return undefined;
      if (c.storeOf(it) !== 'FINAL') return cost[id];
      var lines = recipe[String(it.name).trim().toUpperCase()];
      if (!lines) return undefined;
      var total = 0;
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i];
        var u = /^F\d+$/.test(String(l.item_id || '')) ? fc[l.item_id] : cost[l.item_id];
        if (u === undefined) return undefined;
        total += l.qty_per_unit * u;
      }
      var own = (data.overhead_products || {})[id];
      return own !== undefined ? total + own : total * (1 + (Number(data.overhead_rate) || 0));
    };
    var by = {}, order = [], shops = {};
    data.lines.forEach(function (x) {
      var k = x.item_id || 'special|' + x.description;
      if (!by[k]) { by[k] = { name: x.item_id ? c.name(x.item_id) : x.description + ' (special)', unit: x.unit, qty: 0, sales: 0, cost: 0, known: true }; order.push(k); }
      var r = by[k];
      var u = x.item_id ? costOf(x.item_id) : undefined;
      r.qty += x.qty; r.sales += x.amount;
      if (u === undefined) r.known = false; else r.cost += u * x.qty;
      var s = shops[x.shop_party_id] || (shops[x.shop_party_id] = { sales: 0, cost: 0, unknown: 0 });
      s.sales += x.amount; if (u === undefined) s.unknown += x.amount; else s.cost += u * x.qty;
    });
    var pct = function (m, s) { return s ? Math.round((m / s) * 1000) / 10 : ''; };
    var rows = order.map(function (k) { return by[k]; }).sort(function (a, b) { return b.sales - a.sales; }).map(function (r) {
      var m = r.known ? SRep.money(r.sales - r.cost) : '';
      return ['Item', r.name, SRep.r6(r.qty), r.unit, SRep.money(r.sales), r.known ? SRep.money(r.cost) : '', m, r.known ? pct(r.sales - r.cost, r.sales) : '', '', ''];
    });
    var took = data.takings || {};
    var ids = {};
    Object.keys(shops).concat(Object.keys(took)).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).sort(function (a, b) { return String(c.party(a)).localeCompare(String(c.party(b))); }).forEach(function (id) {
      var s = shops[id] || { sales: 0, cost: 0, unknown: 0 };
      var known = s.sales - s.unknown, tk = took[id] || 0;
      rows.push(['Shop', c.party(id), '', '', SRep.money(s.sales), SRep.money(s.cost), SRep.money(known - s.cost), pct(known - s.cost, known), SRep.money(tk), SRep.money(tk - s.sales)]);
    });
    return { title: 'Cost and margin of the shop invoices', subtitle: SRep.period(p) + '  ·  Cost: recipe ingredients or the item at its last purchase price'
        + '  ·  Empty: no cost known (no recipe, special product)  ·  A shop margin leaves out the lines without cost'
        + '  ·  Takings: the cash its cashiers declared; takings − invoiced below zero: it sold less than it received',
      columns: SRep.cols([['Line', 't'], ['Item / shop', 't'], ['Quantity', 'n'], ['Unit', 't'], ['Sales (QR)', 'm'], ['Cost (QR)', 'm'], ['Margin (QR)', 'm'], ['Margin %', 'n'],
        ['Takings (QR)', 'm'], ['Takings − invoiced (QR)', 'm']]), rows: rows };
  },

  // ---------- the shops' takings, per day, shop and cashier
  takings: function (p, c, session) {
    var list = Takings.list(session, { from: p.from, to: p.to });
    var by = {}, order = [];
    list.forEach(function (s) {
      var k = s.date + '|' + s.shop_party_id + '|' + s.cashier;
      if (!by[k]) { by[k] = { date: s.date, shop: s.shop_party_id, cashier: s.cashier, n: 0, amount: 0, got: 0, open: 0, diff: 0 }; order.push(k); }
      var r = by[k];
      r.n++; r.amount += s.amount;
      if (s.received_amount === '') r.open++; else { r.got += s.received_amount; r.diff += s.diff; }
    });
    var rows = order.map(function (k) { return by[k]; })
      .sort(function (a, b) { return a.date === b.date ? String(c.party(a.shop)).localeCompare(String(c.party(b.shop))) : a.date < b.date ? 1 : -1; })
      .map(function (r) { return [r.date, c.party(r.shop), r.cashier, r.n, SRep.money(r.amount), SRep.money(r.got), SRep.money(r.diff), r.open]; });
    if (rows.length > 1) {
      var sum = function (i) { return rows.reduce(function (a, r) { return a + r[i]; }, 0); };
      rows.push(['', 'Total', '', sum(3), SRep.money(sum(4)), SRep.money(sum(5)), SRep.money(sum(6)), sum(7)]);
    }
    return { title: 'Shop takings', subtitle: SRep.period(p) + '  ·  Difference = received − declared (negative: short)',
      columns: SRep.cols([['Date', 'd'], ['Shop', 't'], ['Cashier', 't'], ['Shifts', 'n'], ['Declared (QR)', 'm'], ['Received (QR)', 'm'], ['Difference (QR)', 'm'], ['Not received yet', 'n']]), rows: rows };
  },

  // ---------- the daily sales sheets: each shop and day by channel
  salesChannels: function (p, c, session) {
    var days = Sales.list(session, { from: p.from, to: p.to });
    var chans = Sales.channels();
    var used = chans.filter(function (ch) { return days.some(function (d) { return d.channels[ch.id] !== undefined; }); });
    var name = function (ch) { return (c.ar ? ch.name_ar || ch.name_en : ch.name_en || ch.name_ar) || ch.id; };
    var STATUS = { draft: 'Draft', submitted: 'Sent', approved: 'Approved', returned: 'Returned' };
    var rows = days.map(function (d) {
      return [d.date, c.party(d.shop_party_id), SRep.money(d.cash)].concat(used.map(function (ch) { return d.channels[ch.id] === undefined ? '' : SRep.money(d.channels[ch.id]); }))
        .concat([SRep.money(d.total), STATUS[d.status] || d.status]);
    });
    if (rows.length > 1) {
      rows.push(['', 'Total', SRep.money(days.reduce(function (a, d) { return a + d.cash; }, 0))]
        .concat(used.map(function (ch) { return SRep.money(days.reduce(function (a, d) { return a + (d.channels[ch.id] || 0); }, 0)); }))
        .concat([SRep.money(days.reduce(function (a, d) { return a + d.total; }, 0)), '']));
    }
    return { title: 'Sales by channel', subtitle: SRep.period(p) + '  ·  Cash: the shifts of the day; the other channels: the daily sales sheet',
      columns: SRep.cols([['Date', 'd'], ['Shop', 't'], ['Cash (QR)', 'm']].concat(used.map(function (ch) { return [name(ch) + ' (QR)', 'm']; })).concat([['Total (QR)', 'm'], ['Status', 't']])), rows: rows };
  },

  // ---------- losses: disposals, count differences, returns decided damaged or expired, goods lost on the way
  losses: function (p, c, session) {
    var extra = Finance.losses(session, { from: p.from, to: p.to });
    var prices = Perm.has(session, 'see_prices');
    var cost = prices ? SRep.unitCosts(c.movs) : {};
    var rows = [], total = 0;
    var add = function (date, type, id, label, q, unit, why) {
      var v = id && cost[id] !== undefined ? SRep.money(q * cost[id]) : '';
      if (v !== '') total += v;
      var r = id ? c.ru(id, q) : [q, unit];
      rows.push([date, type, label, r[0], r[1]].concat(prices ? [v] : []).concat([why]));
    };
    (extra.returns || []).filter(function (r) { return c.inStores(r.item_id); }).forEach(function (r) {
      add(r.date, r.decision === 'expired' ? 'Return: expired' : 'Return: damaged', r.item_id, c.name(r.item_id), r.qty, r.unit,
        c.party(r.shop_party_id) + ' · ' + (r.source === 'diff' ? 'receipt difference' : r.reason) + ' · ' + r.ref);
    });
    (extra.lost || []).filter(function (r) { return !r.item_id || c.inStores(r.item_id); }).forEach(function (r) {
      add(r.date, 'Lost on the way', r.item_id, r.item_id ? c.name(r.item_id) : r.description, r.qty, r.unit,
        c.party(r.shop_party_id) + ' · ' + r.reason + (r.note ? ': ' + r.note : '') + ' · ' + r.ref);
    });
    c.movs.filter(function (m) { return (m.kind === 'DISPOSAL' || m.kind === 'ADJUST') && c.inRange(m.date) && c.inStores(m.item_id) && Number(m.qty); })
      .forEach(function (m) {
        var q = Number(m.qty);
        var type = m.kind === 'DISPOSAL' ? 'Disposal' : String(m.doc_no || '').charAt(0) === 'C' ? 'Count difference' : 'Adjustment';
        var v = cost[m.item_id] !== undefined ? SRep.money(q * cost[m.item_id]) : '';
        if (v !== '') total += v;
        var r = c.ru(m.item_id, q);
        rows.push([m.date, type, c.name(m.item_id), r[0], r[1]].concat(prices ? [v] : []).concat([m.purpose || m.doc_no || '']));
      });
    rows.sort(function (a, b) { return a[0] === b[0] ? String(a[2]).localeCompare(String(b[2])) : a[0] < b[0] ? -1 : 1; });
    if (prices && rows.length) rows.push(['', 'Total', '', '', '', SRep.money(total), '']);
    return { title: 'Losses: disposals, count differences, returns and goods lost on the way', subtitle: SRep.period(p) + c.storesText() + '  ·  Negative = stock lost',
      columns: SRep.cols([['Date', 'd'], ['Type', 't'], ['Item', 't'], ['Quantity', 'n'], ['Unit', 't']].concat(prices ? [['Value (QR)', 'm']] : []).concat([['Reason / document', 't']])), rows: rows };
  },

  // ---------- Arabic: the same dictionary as the app's reports (app/js/reports-ar.js), for these reports
  word: function (s) {
    if (typeof s !== 'string' || !s) return s;
    if (SREP_AR[s] !== undefined) return SREP_AR[s];
    if (s.indexOf('  ·  ') >= 0) return s.split('  ·  ').map(SRep.word).join('  ·  ');
    if (s.indexOf(' · ') >= 0) return s.split(' · ').map(SRep.word).join(' · ');
    var m;
    if ((m = s.match(/^Period: (.+)  to  (.+)$/))) return 'الفترة: ' + m[1] + ' إلى ' + m[2];
    if ((m = s.match(/^Stores: (.+)$/))) return 'المخازن: ' + m[1].split(', ').map(SRep.word).join('، ');
    if ((m = s.match(/^Stock value on (.+)$/))) return 'قيمة المخزون في ' + m[1];
    if ((m = s.match(/^Total (.+)$/))) return 'إجمالي ' + SRep.word(m[1]);
    if ((m = s.match(/^(.+) \(special\)$/))) return m[1] + ' (خاص)';
    if ((m = s.match(/^(.+) \(QR\)$/))) return SRep.word(m[1]) + ' (ر.ق)';
    return s;
  },
  localize: function (rep) {
    return { title: SRep.word(rep.title), subtitle: SRep.word(rep.subtitle), rtl: true,
      columns: rep.columns.map(function (c) { return { label: SRep.word(c.label), type: c.type }; }),
      rows: rep.rows.map(function (r) { return r.map(function (v, i) { return rep.columns[i] && rep.columns[i].type === 't' ? SRep.word(v) : v; }); }) };
  }
};

var SREP_AR = {
  'Cost and margin of the shop invoices': 'التكلفة والهامش لفواتير المحلات', 'Sales by channel': 'المبيعات حسب القناة', 'Shop takings': 'مقبوضات المحلات',
  'Losses: disposals, count differences, returns and goods lost on the way': 'الخسائر: الإتلاف وفروق الجرد والمرتجعات والضائع في الطريق',
  'Balance on that day at the last purchase price before it': 'الرصيد في ذلك اليوم بسعر آخر شراء قبله', 'No price: never bought': 'بلا سعر: لم يُشترَ قط',
  'Cost: recipe ingredients or the item at its last purchase price': 'التكلفة: مكوّنات الوصفة أو الصنف بسعر آخر شراء',
  'Empty: no cost known (no recipe, special product)': 'فارغ: تكلفة غير معروفة (بلا وصفة، منتج خاص)',
  'A shop margin leaves out the lines without cost': 'هامش المحل لا يشمل الأسطر بلا تكلفة', 'Negative = stock lost': 'السالب = مخزون مفقود',
  'Takings: the cash its cashiers declared; takings − invoiced below zero: it sold less than it received': 'المقبوضات: ما صرّح به كاشيرو المحل؛ المقبوضات − المفوتر تحت الصفر: باع أقل مما استلم',
  'Difference = received − declared (negative: short)': 'الفرق = المستلم − المصرّح به (السالب: عجز)',
  'Cash: the shifts of the day; the other channels: the daily sales sheet': 'النقد: نوبات اليوم؛ بقية القنوات: يومية المبيعات',
  'Store': 'المخزن', 'Item': 'الصنف', 'Item no.': 'رقم الصنف', 'Quantity': 'الكمية', 'Unit': 'الوحدة', 'Unit cost': 'تكلفة الوحدة', 'Value': 'القيمة', 'Total': 'الإجمالي',
  'Line': 'السطر', 'Item / shop': 'الصنف / المحل', 'Sales': 'المبيعات', 'Cost': 'التكلفة', 'Margin': 'الهامش', 'Margin %': 'الهامش %',
  'Takings': 'المقبوضات', 'Takings − invoiced': 'المقبوضات − المفوتر', 'Shop': 'المحل', 'Date': 'التاريخ', 'Cashier': 'الكاشير', 'Shifts': 'النوبات',
  'Declared': 'المصرّح به', 'Received': 'المستلم', 'Difference': 'الفرق', 'Not received yet': 'لم يُستلم بعد', 'Cash': 'النقد', 'Status': 'الحالة',
  'Type': 'النوع', 'Reason / document': 'السبب / المستند', 'Draft': 'مسودة', 'Sent': 'مُرسلة', 'Approved': 'معتمدة', 'Returned': 'مُعادة',
  'Return: expired': 'مرتجع: منتهي الصلاحية', 'Return: damaged': 'مرتجع: تالف', 'Lost on the way': 'ضائع في الطريق', 'Disposal': 'إتلاف',
  'Count difference': 'فرق جرد', 'Adjustment': 'تسوية', 'receipt difference': 'فرق استلام',
  'Chilled foods': 'مواد مبرّدة', 'Dry foods': 'مواد جافة', 'Packaging': 'تغليف', 'Final products': 'المنتج النهائي', 'Cleaning': 'مواد تنظيف',
  'Equipment and tools': 'المعدات والأدوات'
};
