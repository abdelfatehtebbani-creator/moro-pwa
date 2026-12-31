/**
 * Api.gs – the web app entry point used by the PWA.
 *
 * Request:  POST, body (sent as text/plain to avoid a CORS preflight) =
 *           {"action": "movements.save", "token": "...", "payload": {...}}
 * Response: {"ok": true, "data": {...}}  or  {"ok": false, "error": {"code": "...", "detail": "..."}}
 * Error codes are translated in the app; unexpected errors are logged and returned as "server_error".
 */
var API_VERSION = '1.0.0';

var ROUTES = {
  'auth.me':          function (s) { return s; },
  'auth.changePin':   function (s, p) { return Auth.changePin(s, p); },
  'data.bootstrap':   function (s) { return Masters.bootstrap(s); },
  'data.version':     function () { return { version: Version.get() }; },
  'movements.query':  function (s, p) { return Movements.query(s, p); },
  'movements.save':   function (s, p) { return Movements.save(s, p); },
  'coffee.list':      function (s) { return Coffee.list(s); },
  'coffee.pack':      function (s, p) { return Coffee.pack(s, p); },
  'coffee.roastStart': function (s, p) { return Coffee.roastStart(s, p); },
  'coffee.roastFinish': function (s, p) { return Coffee.roastFinish(s, p); },
  'coffee.packBags':  function (s, p) { return Coffee.packBags(s, p); },
  'coffee.defaults':  function (s, p) { return Coffee.saveDefaults(s, p); },
  'movements.update': function (s, p) { return Movements.update(s, p); },
  'movements.delete': function (s, p) { return Movements.remove(s, p); },
  'stock.fixExpiry':  function (s, p) { return Batches.fixExpiry(s, p); },
  'stock.disposeExpired': function (s, p) { return Batches.disposeExpired(s, p); },
  'stock.disposalDecide': function (s, p) { return Batches.decideDisposal(s, p); },
  'items.save':       function (s, p) { return Masters.saveItem(s, p); },
  'items.namesAr':    function (s, p) { return Masters.namesAr(s, p); },
  'items.import':     function (s, p) { return Masters.importItems(s, p); },
  'items.importRaw':  function (s, p) { return Masters.importRaw(s, p); },
  'items.invCodes':   function (s, p) { return Masters.invCodes(s, p); },
  'items.menuApply':  function (s, p) { return Masters.menuApply(s, p); },
  'parties.save':     function (s, p) { return Masters.saveParty(s, p); },
  'locations.save':   function (s, p) { return Masters.saveLocation(s, p); },
  'units.save':       function (s, p) { return Masters.saveUnit(s, p); },
  'items.convertUnit': function (s, p) { return Packs.convert(s, p); },
  'lists.save':       function (s, p) { return Masters.saveList(s, p); },
  'recipes.save':     function (s, p) { return Masters.saveRecipe(s, p); },
  'recipes.import':   function (s, p) { return Masters.importRecipes(s, p); },
  'recipes.cost':     function (s, p) { return Masters.recipeCost(String(p.product || '')); },
  'families.save':    function (s, p) { return Families.save(s, p); },
  'families.import':  function (s, p) { return Families.importRows(s, p); },
  'items.complete':   function (s, p) { return Families.complete(s, p); },
  'overhead.list':    function (s, p) { return Overhead.list(); },
  'overhead.save':    function (s, p) { return Overhead.save(s, p); },
  'overhead.delete':  function (s, p) { return Overhead.remove(s, p); },
  'overhead.product': function (s, p) { return Overhead.saveProduct(s, p); },
  'production.preview': function (s, p) { return Production.preview(p.product, Util.num(p.qty) || 1); },
  'production.post':  function (s, p) { return Production.post(s, p); },
  'requests.list':    function (s, p) { return Requests.list(s, p); },
  'counts.list':      function (s, p) { return Counts.list(s, p); },
  'counts.get':       function (s, p) { return Counts.get(s, p); },
  'counts.open':      function (s, p) { return Counts.open(s, p); },
  'counts.save':      function (s, p) { return Counts.save(s, p); },
  'counts.approve':   function (s, p) { return Counts.approve(s, p); },
  'counts.cancel':    function (s, p) { return Counts.cancel(s, p); },
  'push.register':    function (s, p) { return Push.register(s, p); },
  'push.unregister':  function (s, p) { return Push.unregister(s, p); },
  'cash.list':        function (s, p) { return Cash.list(s, p); },
  'cash.get':         function (s, p) { return Cash.get(s, p); },
  'cash.save':        function (s, p) { return Cash.save(s, p); },
  'cash.decide':      function (s, p) { return Cash.decide(s, p); },
  'cash.settle':      function (s, p) { return Cash.settle(s, p); },
  'cash.delete':      function (s, p) { return Cash.remove(s, p); },
  'cash.float':       function (s, p) { return Cash.addFloat(s, p); },
  'cash.ledger':      function (s) { return Cash.ledger(s); },
  'lpo.list':         function (s, p) { return Lpo.list(s, p); },
  'lpo.get':          function (s, p) { return Lpo.get(s, p); },
  'lpo.save':         function (s, p) { return Lpo.save(s, p); },
  'lpo.decide':       function (s, p) { return Lpo.decide(s, p); },
  'lpo.review':       function (s, p) { return LpoReview.review(s, p); },
  'lpo.comment':      function (s, p) { return LpoReview.comment(s, p); },
  'lpo.amend':        function (s, p) { return LpoReview.amend(s, p); },
  'lpo.pass':         function (s, p) { return LpoReview.pass(s, p); },
  'lpo.sheetSigs':    function (s, p) { return Sign.ask(s, p); },
  'lpo.refuse':       function (s, p) { return LpoReview.refuse(s, p); },
  'lpo.history':      function (s, p) { return LpoLog.get(s, p); },
  'lpo.sent':         function (s, p) { return Lpo.sent(s, p); },
  'lpo.approveMany':  function (s, p) { return LpoReview.approveMany(s, p); },
  'lpo.delete':       function (s, p) { return Lpo.remove(s, p); },
  'lpo.track':        function (s) { return LpoTrack.list(s); },
  'lpo.setTrack':     function (s, p) { return LpoTrack.set(s, p); },
  'lpo.settings':     function (s, p) { return Lpo.settings(s, p); },
  'lpo.signatures':   function () { return Lpo.signatures(); },
  'lpo.receive':     function (s, p) { return Lpo.receive(s, p); },
  'lpo.closeReceipt': function (s, p) { return Lpo.closeReceipt(s, p); },
  'settings.idle':    function (s, p) { return Masters.saveIdle(s, p); },
  'settings.dayStart': function (s, p) { return Masters.saveDayStart(s, p); },
  'settings.recipeStock': function (s, p) { return Masters.saveRecipeStock(s, p); },
  'settings.issueDirect': function (s, p) { return Masters.saveIssueDirect(s, p); },
  'kiosk.off':        function (s, p) { return Kiosk.saveOff(s, p); },
  'requests.create':  function (s, p) { return Requests.create(s, p); },
  'requests.fulfil':  function (s, p) { return Requests.fulfil(s, p); },
  'requests.cancel':  function (s, p) { return Requests.cancel(s, p); },
  'requests.followup': function (s, p) { return Requests.followup(s, p); },
  'requests.reject':  function (s, p) { return Requests.reject(s, p); },
  'users.list':       function () { return Auth.listUsers(); },
  'users.save':       function (s, p) { return Auth.saveUser(s, p); },
  'audit.list':       function (s, p) { return Audit.list(p || {}); },
  'shop.list':        function (s, p) { return Shop.list(s, p); },
  'orders.list':      function (s, p) { return Orders.list(s, p); },
  'orders.daySum':    function (s, p) { return Orders.daySum(s, p); },
  'orders.save':      function (s, p) { return Orders.save(s, p); },
  'orders.cancel':    function (s, p) { return Orders.cancel(s, p); },
  'orders.shift':     function (s, p) { return Orders.shift(s, p); },
  'orders.shiftEnd':  function (s, p) { return Orders.shiftEnd(s, p); },
  'orders.approve':   function (s, p) { return Orders.approve(s, p); },
  'orders.amend':     function (s, p) { return Orders.amend(s, p); },
  'orders.reject':    function (s, p) { return Orders.reject(s, p); },
  'orders.merge':     function (s, p) { return Orders.merge(s, p); },
  'orders.closeShort': function (s, p) { return Orders.closeShort(s, p); },
  'orders.acceptDiff': function (s, p) { return Orders.acceptDiff(s, p); },
  'orders.route':     function (s, p) { return Orders.route(s, p); },
  'orders.follow':    function () { return Orders.follow(); },
  'orders.setFollowHours': function (s, p) { return Orders.setFollowHours(s, p); },
  'push.flush':       function () { return Push.flush(); },
  'exec.summary':     function (s, p) { return Exec.summary(s, p); },
  'branches.summary': function (s, p) { return Branches.summary(s, p); },
  'batches.list':     function (s, p) { return BatchRec.list(s, p); },
  'batches.get':      function (s, p) { return BatchRec.get(s, p); },
  'batches.save':     function (s, p) { return BatchRec.save(s, p); },
  'branches.note':    function (s, p) { return Branches.note(s, p); },
  'branches.order':   function (s, p) { return Branches.order(s, p); },
  'report.losses':    function (s, p) { return Finance.losses(s, p); },
  // the accountant's reports built on the server (MyFiles); each checks its own report tick
  'report.build':     function (s, p) { return SRep.build(s, p); },
  'report.margin':    function (s, p) { return Finance.margin(s, p); },
  'accounts.statement': function (s, p) { return Accounts.statement(s, p); },
  'accounts.balances': function () { return Accounts.balances(); },
  'accounts.pay':     function (s, p) { return Accounts.pay(s, p); },
  'accounts.void':    function (s, p) { return Accounts.void(s, p); },
  'accounts.lpo':     function (s, p) { return Accounts.lpoMatch(s, p); },
  'accounts.openings': function () { return Accounts.openings(); },
  'accounts.parties': function () { return Accounts.parties(); },
  'accounts.setOpening': function (s, p) { return Accounts.setOpening(s, p); },
  'accounts.setStart': function (s, p) { return Accounts.setStart(s, p); },
  'loading.list':     function (s, p) { return Loading.list(s, p); },
  'loading.note':     function (s, p) { return Loading.note(s, p); },
  'loading.reply':    function (s, p) { return Loading.reply(s, p); },
  'loading.mark':     function (s, p) { return Loading.mark(s, p); },
  'shifts.list':      function (s, p) { return Takings.list(s, p); },
  'shifts.open':      function (s, p) { return Takings.open(s, p); },
  'shifts.receive':   function (s, p) { return Takings.receive(s, p); },
  'report.takings':   function (s, p) { return Takings.list(s, p); },
  'sales.list':       function (s, p) { return Sales.list(s, p); },
  'sales.day':        function (s, p) { Util.require(Util.isDate(String(p.date || '')), 'date_invalid'); return Sales.day(s, p); },
  'sales.save':       function (s, p) { return Sales.save(s, p); },
  'sales.decide':     function (s, p) { return Sales.decide(s, p); },
  'sales.setChannels': function (s, p) { return Sales.setChannels(s, p); },
  'report.salesChannels': function (s, p) { return { days: Sales.list(s, { from: p.from, to: p.to }), channels: Sales.channels() }; },
  'settings.close':   function (s, p) { return Period.save(s, p); },
  'photos.get':       function (s, p) { return Photos.get(s, p); },
  // the photos of items (their picture), several at once: the cashier's cards show them faintly behind the name
  // the store items' last purchase price per stock unit (the price the loading invoices use), for those who see prices
  'items.lastCosts':  function (s) {
    Util.require(Perm.has(s, 'see_prices') || Perm.has(s, 'final_price'), 'forbidden');
    var ids = Repo.all('Items').filter(function (i) { return Stores.of(i) !== 'FINAL'; }).map(function (i) { return i.item_id; });
    // and the final products with no price set: their cost (as the loading invoice takes it)
    var rc = Masters.lastCosts(), fin = {};
    Repo.all('Items').forEach(function (i) {
      if (Stores.of(i) !== 'FINAL' || i.active !== true || !(i.final_price === '' || i.final_price === null || i.final_price === undefined)) return;
      var c = Masters.costPrice(i, rc);
      if (c !== null) fin[i.item_id] = c;
    });
    return { costs: Invoices.lastCosts(ids), final_costs: fin };
  },
  'items.photos':     function (s, p) {
    var mine = {};
    Repo.all('Items').forEach(function (i) { if (i.online_photo) mine[String(i.online_photo)] = true; });
    var want = {};
    (p.ids || []).slice(0, 60).forEach(function (id) { if (mine[String(id)]) want[String(id)] = []; });
    Repo.all('Photos').forEach(function (x) { if (want[x.photo_id]) want[x.photo_id].push(x); });
    var out = {};
    Object.keys(want).forEach(function (id) { if (want[id].length) out[id] = want[id].sort(function (a, b) { return Number(a.part) - Number(b.part); }).map(function (x) { return String(x.data); }).join(''); });
    return out;
  },
  'returns.list':     function (s, p) { return Returns.list(s, p); },
  'hr.create':        function (s, p) { return Hr.create(s, p); },
  'hr.mine':          function (s) { return Hr.mine(s); },
  'hr.list':          function (s, p) { return Hr.list(s, p); },
  'hr.seen':          function (s, p) { return Hr.seen(s, p); },
  'hr.decide':        function (s, p) { return Hr.decide(s, p); },
  'hr.cancel':        function (s, p) { return Hr.cancel(s, p); },
  'pen.people':       function (s) { return Penalties.people(s); },
  'pen.categories':   function () { return Penalties.categories(); },
  'pen.deductions':   function (s, p) { return Penalties.deductions(s, p); },
  'hr.advances':      function (s) { return Hr.advances(s); },
  'hr.advancePaid':   function (s, p) { return Hr.advancePaid(s, p); },
  'pen.add':          function (s, p) { return Penalties.add(s, p); },
  'pen.mine':         function (s) { return Penalties.mine(s); },
  'pen.list':         function (s) { return Penalties.list(s); },
  'pen.review':       function (s, p) { return Penalties.review(s, p); },
  'pen.respond':      function (s, p) { return Penalties.respond(s, p); },
  'pen.decide':       function (s, p) { return Penalties.decide(s, p); },
  'pen.seen':         function (s) { return Penalties.seenAll(s); },
  'pen.setCategories': function (s, p) { return Penalties.setCategories(s, p); },
  'hr.seenMine':      function (s) { return Hr.seenMine(s); },
  'hr.myFile':        function (s) { return HrFile.mine(s); },
  'hr.empList':       function (s) { return HrFile.list(s); },
  'hr.empLink':       function (s, p) { return HrFile.link(s, p); },
  'hr.empUsers':      function () { return HrFile.users(); },
  'admin.export':     function (s, p) { return Export.table(s, p); },
  'admin.exportTables': function () { return Export.tables(); },
  'admin.fixDiv':     function (s, p) { return DivFix.apply(s, p); },
  // the move to the new server: this copy stops taking writes (on) or takes them again (off); reading goes on
  'admin.readOnly':   function (s, p) {
    var props = PropertiesService.getScriptProperties();
    if (p.on === true) { withLock(function () { Audit.log(s.user_id, 'read_only_on', 'Settings', 'MORO_READONLY', null, null); }); props.setProperty('MORO_READONLY', '1'); }
    else if (p.on === false) { props.deleteProperty('MORO_READONLY'); withLock(function () { Audit.log(s.user_id, 'read_only_off', 'Settings', 'MORO_READONLY', null, null); }); }
    return { read_only: props.getProperty('MORO_READONLY') === '1' };
  },
  'maint.places':     function (s) { return { places: Maint.places(s), faults: Maint.faults(), assets: Maint.assets() }; },
  'maint.create':     function (s, p) { return Maint.create(s, p); },
  'maint.list':       function (s, p) { return Maint.list(s, p); },
  'maint.act':        function (s, p) { return Maint.act(s, p); },
  'maint.confirm':    function (s, p) { return Maint.confirm(s, p); },
  'maint.askMoney':   function (s, p) { return Maint.askMoney(s, p); },
  'maint.money':      function (s, p) { return Maint.money(s, p); },
  'maint.expense':    function (s, p) { return Maint.expense(s, p); },
  'maint.saveAsset':  function (s, p) { return Maint.saveAsset(s, p); },
  'maint.setFaults':  function (s, p) { return Maint.setFaults(s, p); },
  'settings.hrLive':  function (s, p) { return Hr.setLive(s, p); },
  'settings.deptHandAuto': function (s, p) { return Shop.setAutoHand(s, p); },
  'settings.myfilesUrl': function (s, p) { return Masters.saveMyFilesUrl(s, p); },
  'returns.create':   function (s, p) { return Returns.create(s, p); },
  'returns.decide':   function (s, p) { return Returns.decide(s, p); },
  'returns.receive':  function (s, p) { return Returns.receive(s, p); },
  'orders.receive':   function (s, p) { return Trips.receive(s, p); },
  'invoices.create':  function (s, p) { return Invoices.create(s, p); },
  'invoices.list':    function (s, p) { return Invoices.list(s, p); },
  'invoices.get':     function (s, p) { return Invoices.get(s, p); },
  'orders.report':    function (s, p) { return Invoices.report(s, p); },
  'trips.list':       function (s, p) { return Trips.list(s, p); },
  'trips.drivers':    function () { return Trips.drivers(); },
  'trips.save':       function (s, p) { return Trips.save(s, p); },
  'trips.prices':     function (s, p) { return Trips.invoicePrices(s, p); },
  'trips.direct':     function (s, p) { return Trips.direct(s, p); },
  'trips.cancel':     function (s, p) { return Trips.cancel(s, p); },
  'trips.load':       function (s, p) { return Trips.confirm(s, p, 'load'); },
  'trips.deliver':    function (s, p) { return Trips.confirm(s, p, 'deliver'); },
  'vehicles.save':    function (s, p) { return Vehicles.save(s, p); },
  'online.list':      function (s) { return Online.list(s); },
  'online.driverList': function (s) { return Online.driverList(s); },
  'online.payList':   function (s) { return Online.payList(s); },
  'online.pay':       function (s, p) { return Online.pay(s, p); },
  'online.called':    function (s, p) { return Online.called(s, p); },
  'online.accept':    function (s, p) { return Online.accept(s, p); },
  'online.reject':    function (s, p) { return Online.reject(s, p); },
  'online.hand':      function (s, p) { return Online.hand(s, p); },
  'online.fawranOk':  function (s, p) { return Online.fawranOk(s, p); },
  'online.setTrusted': function (s, p) { return Online.setTrusted(s, p); },
  'online.depart':    function (s, p) { return Online.depart(s, p); },
  'online.where':     function (s, p) { return Online.where(s, p); },
  'trips.map':        function (s) { return Trips.map(s); },
  'fleet.add':        function (s, p) { return Fleet.add(s, p); },
  'fleet.mine':       function (s) { return Fleet.mine(s); },
  'fleet.list':       function (s, p) { return Fleet.list(s, p); },
  'fleet.close':      function (s, p) { return Fleet.close(s, p); },
  'online.cashGiven': function (s, p) { return Online.cashGiven(s, p); },
  'online.cashIn':    function (s, p) { return Online.cashIn(s, p); },
  'online.trays':     function (s) { return Online.trays(s); },
  'online.trayReturn': function (s, p) { return Online.trayReturn(s, p); },
  'online.delivered': function (s, p) { return Online.delivered(s, p); },
  'online.soldOut':   function (s, p) { return Online.soldOut(s, p); },
  'online.settings':  function () { return Online.settings(); },
  'online.saveSettings': function (s, p) { return Online.saveSettings(s, p); },
  'online.setPhoto':  function (s, p) { return Online.setPhoto(s, p); },
  // the item's picture from its own window (Items): the same picture as the online page's
  'items.setPhoto':   function (s, p) { return Online.setPhoto(s, p); },
  'items.feature':    function (s, p) { return Online.feature(s, p); },
  'workers.import':   function (s, p) { return Workers.importRows(s, p); },
  'workers.summary':  function (s, p) { return Workers.summary(); },
  'workers.save':     function (s, p) { return Workers.save(s, p); },
  'workers.remove':   function (s, p) { return Workers.remove(s, p); },
  'trips.depart':     function (s, p) { return Trips.depart(s, p); },
  'kiosk.enable':     function (s, p) { return Kiosk.enable(s, p); },
  'kiosk.reset':      function (s, p) { return Kiosk.reset(s, p); },
  'report.dispatch':  function (s, p) { return Dispatch.report(s, p); },
  'dispatch.review':  function (s, p) { return Dispatch.review(s, p); },
  'shop.hand':        function (s, p) { return Shop.hand(s, p); },
  'shop.unavailable': function (s, p) { return Shop.unavailable(s, p); },
  'shop.purchase':    function (s, p) { return Shop.purchase(s, p); },
  'shortfall.list':   function (s, p) { return Shortfalls.list(s, p); },
  'shortfall.buy':    function (s, p) { return Shortfalls.buy(s, p); },
  'shortfall.fail':   function (s, p) { return Shortfalls.fail(s, p); },
  'shortfall.toStore': function (s, p) { return Shortfalls.toStore(s, p); },
  'shortfall.suggest': function (s, p) { return Shortfalls.suggest(s, p); },
  'shop.return':      function (s, p) { return Shop.returnLine(s, p); },
  'special.list':     function (s, p) { return Shop.listSpecial(s, p); },
  'special.decide':   function (s, p) { return Shop.decideSpecial(s, p); }
};

/** Actions that do not need a session. */
var PUBLIC = {
  'ping':        function () { return { api: API_VERSION, setup_needed: Repo.all('Users').length === 0, today: Util.today(), no_pin: Auth.noPin() }; },
  'auth.login':  function (p) { return Auth.login(p); },
  // the development copy only (signed in without a PIN): the active users, picked on the sign-in screen
  'auth.devUsers': function () {
    Util.require(Auth.noPin(), 'forbidden', 'dev_only');
    return Repo.all('Users').filter(function (u) { return u.active === true; })
      .map(function (u) { return { username: u.username, display_name: u.display_name || u.username, role: u.role }; });
  },
  // opened from MyFiles with a one-time ticket: only the PostgreSQL server (moro-next) reads tickets
  'auth.sso':    function () { throw new AppError('sso_unavailable'); },
  'auth.setup':  function (p) { return withLock(function () { return Auth.setup(p); }); },
  // the shared device in the factory: its people (the device key, no session)
  'kiosk.users': function (p) { return Kiosk.users(p); },
  // a worker on the list opens their own account with their ID card number
  'workers.lookup': function (p) { return Workers.lookup(p); },
  'workers.register': function (p) { return Workers.register(p); },
  // the customers' page (order.html): the catalogue, a photo, the order, following it, cancelling it
  'online.catalog':  function (p) { return Online.catalog(p); },
  'online.photo':    function (p) { return Online.photo(p); },
  'online.photos':   function (p) { return Online.photos(p); },
  'online.push':     function (p) { return Online.subscribe(p); },
  'online.trust':    function (p) { return Online.trust(p); },
  'online.recover':  function (p) { return Online.recover(p); },
  'online.order':    function (p) { return Online.order(p); },
  'online.track':    function (p) { return Online.track(p); },
  'online.cancel':   function (p) { return Online.cancel(p); },
  'online.flush':    function () { return Push.flush(); }
};

function handle(body) {
  Repo.discard();
  PUSH_QUEUE = [];
  IN_REQUEST = true;
  try { return handleRequest(body); } finally { IN_REQUEST = false; }
}

function handleRequest(body) {
  var req;
  try {
    req = JSON.parse(body || '{}');
  } catch (e) {
    return { ok: false, error: { code: 'bad_request' } };
  }
  try {
    ensureSchema();
    var action = String(req.action || '');
    var payload = req.payload || {};
    // a public action's notifications are sent by the page's next call (online.flush), so its answer comes at once
    if (PUBLIC[action]) { var pub = PUBLIC[action](payload); Repo.flush(); return Push.keep() ? { ok: true, data: pub, push: true } : { ok: true, data: pub }; }
    if (LINK_ROUTES[action]) { Link.check(payload.key); var lk = LINK_ROUTES[action](payload); Repo.flush(); return { ok: true, data: lk }; }
    var session = Auth.verify(req.token);
    Orders.autoCloseShifts();                      // the shifts left open when the working day started (once a day)
    Perm.check(action, session);
    var data = ROUTES[action](session, payload);
    Repo.flush();                                  // what was changed outside a lock (rare)
    LpoTrack.remindLate();                         // the approved orders not received in full after three days (once a day)
    // phone messages: kept, and the app asks right after to send them (push: true)
    return Push.keep() ? { ok: true, data: data, push: true } : { ok: true, data: data };
  } catch (e) {
    Repo.discard();
    if (e && e.name === 'AppError') return { ok: false, error: { code: e.code, detail: e.detail } };
    console.error('server_error ' + (req && req.action) + ' ' + (e && e.stack || e));
    return { ok: false, error: { code: 'server_error' } };
  }
}

/** Adds sheets/columns introduced by a newer version once, the first time a request reaches it. */
var SCHEMA_VERSION = '84';
function ensureSchema() {
  if (Settings.get('stores_list', '') !== STORES.join(',')) {
    withLock(function () { Stores.addDropdowns(); Settings.set('stores_list', STORES.join(',')); });
  }
  // a column added without raising SCHEMA_VERSION still reaches the sheets (their count is kept)
  var cols = String(Object.keys(SCHEMA).reduce(function (n, k) { return n + SCHEMA[k].length; }, 0));
  if (Settings.get('schema_version', '') === SCHEMA_VERSION) {
    if (Settings.get('schema_cols', '') !== cols) withLock(function () { setupSheets(); Repo.reset(); Settings.set('schema_cols', cols); });
    return;
  }
  withLock(function () {
    Settings.set('schema_cols', cols);
    setupSheets();
    Repo.reset();
    Masters.seedUnits();
    if (Number(Settings.get('schema_version', '0')) < 5) Stores.seed();
    if (Number(Settings.get('schema_version', '0')) < 26) Perm.addDashView();
    // the dispatching record: food safety officers and distribution with their own ticks get it too
    if (Number(Settings.get('schema_version', '0')) < 56) Perm.addRoleLeaves({ food_safety: ['report.dispatch', 'dispatch.review'], distribution: ['report.dispatch'] });
    // the running costs: an admin with their own ticks gets the new tick too
    if (Number(Settings.get('schema_version', '0')) < 59) Perm.addRoleLeaves({ admin: ['recipes.overhead'] });
    // the company's vehicles (the list given on 2026-11-14), loaded once
    if (Number(Settings.get('schema_version', '0')) < 61) Vehicles.seed();
    // the customers' orders: the admin and the cashiers / branch managers with their own ticks get the new ticks
    if (Number(Settings.get('schema_version', '0')) < 64) Perm.addRoleLeaves({ admin: ['online.decide', 'online.settings'], cashier: ['online.decide'], branch_manager: ['online.decide'] });
    // customers' orders: the drivers see the ones they take (the payment at a shop comes with online.decide)
    if (Number(Settings.get('schema_version', '0')) < 65) Perm.addRoleLeaves({ driver: ['online.drive'] });
    // the vehicles' records: the drivers with their own ticks get the new tick
    if (Number(Settings.get('schema_version', '0')) < 67) Perm.addRoleLeaves({ driver: ['fleet.log'] });
    // the item card report: whoever has their own ticks and sees the stock changes sees it too
    if (Number(Settings.get('schema_version', '0')) < 68) Perm.addLeafWith('report.changes', 'report.ledger');
    // the employees' requests: an admin with their own ticks answers them; the department heads see their departments'
    if (Number(Settings.get('schema_version', '0')) < 70) { Perm.addRoleLeaves({ admin: ['hr.decide'] }); Hr.addHeadLeaf(); }
    // penalties: food safety, production and the department heads with their own ticks may propose one
    if (Number(Settings.get('schema_version', '0')) < 72) { Perm.addRoleLeaves({ food_safety: ['hr.penalty_propose'], production: ['hr.penalty_propose'] }); Hr.addHeadLeaf('hr.penalty_propose'); }
    // the employees list got its own tick: whoever answered HR's requests keeps it
    if (Number(Settings.get('schema_version', '0')) < 75) Perm.addLeafWith('hr.decide', 'hr.employees');
    // maintenance: the reporters, the accountant and the general manager with their own ticks get their tick
    if (Number(Settings.get('schema_version', '0')) < 76) Maint.addLeaves();
    // the admin with their own ticks sees every maintenance report and its figures
    if (Number(Settings.get('schema_version', '0')) < 77) Perm.addRoleLeaves({ admin: ['maint.view'] });
    // the admin with their own ticks may look at a driver's trips as the driver sees them
    if (Number(Settings.get('schema_version', '0')) < 78) Perm.addRoleLeaves({ admin: ['trips.watch'] });
    // the day's orders added up on the dashboard: the admin and distribution with their own ticks get it
    if (Number(Settings.get('schema_version', '0')) < 79) Perm.addRoleLeaves({ admin: ['dash.dayorders'], distribution: ['dash.dayorders'] });
    // movements that shared a number get their own (0.9.367, the user's approval 2026-12-05); three balances
    // that differed from their movements in production are set again from them
    if (Number(Settings.get('schema_version', '0')) < 80) { Recovery.renumberMovements(); Recovery.rebalance(['I0287', 'I0159', 'I0691']); }
    // the department helpers (workers whose job is assistant) that had a department head's account become department assistants
    // (the user's decision 2026-12-06); their ticks stay as they were
    if (Number(Settings.get('schema_version', '0')) < 81) Workers.helpersToSectionAssistant();
    // sending an order became its own tick (the shop's assistant writes drafts only): who writes orders with their own ticks keeps sending
    if (Number(Settings.get('schema_version', '0')) < 82) Perm.addLeafWith('orders.create', 'orders.send');
    // the branch managers review, change and send their shops' drafts (the user's decision 2026-12-06)
    if (Number(Settings.get('schema_version', '0')) < 83) Perm.addRoleLeaves({ branch_manager: ['orders.create', 'orders.send'] });
    // expired stock thrown away: the storekeeper asks, distribution approves (the user's decision 2026-12-17)
    if (Number(Settings.get('schema_version', '0')) < 84) Perm.addRoleLeaves({ admin: ['issue.disposal_approve'], distribution: ['issue.disposal_approve'] });
    // the accounts start the day they are installed: what came before is the opening balance the accountant writes (0 until then)
    if (!Settings.get('accounts_start', '')) Settings.set('accounts_start', Util.today());
    Settings.set('schema_version', SCHEMA_VERSION);
  });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  return json(handle(e && e.postData ? e.postData.contents : ''));
}

function doGet() {
  return json(handle(JSON.stringify({ action: 'ping' })));
}
