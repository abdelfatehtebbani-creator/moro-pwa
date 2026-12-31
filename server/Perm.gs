/**
 * Perm.gs – who may do what, screen by screen and button by button.
 *
 * PERM_TREE is what the admin ticks in the user window: a heading per screen (and per tab), its
 * "access" leaf first, then one leaf per button. Each leaf (CAPS) opens the server actions and
 * permission tokens behind that button. A role is only a template of leaves (ROLE_CAPS); the admin
 * can tick a different set for a user (Users.caps, comma separated; empty = the role's template).
 * Lists saved before the tree (receive, issue, masters…) are read through OLD_CAPS.
 * Every server action is checked once in the router; the finer rules (own records, stores…) in the services.
 */
var ALL_ROLES = ['admin', 'pdg', 'branch_manager', 'food_safety', 'storekeeper', 'purchasing', 'production', 'accountant', 'cashier', 'shop_assistant', 'distribution', 'dist_helper', 'section_head', 'section_assistant', 'driver', 'fleet', 'hr', 'maintenance', 'assistant'];

/** Actions every signed-in user may call. */
var BASE_PERMS = ['push.flush', 'photos.get', 'items.photos', 'items.lastCosts', 'auth.me', 'report.build', 'auth.changePin', 'data.bootstrap', 'data.version', 'movements.query', 'requests.list', 'push.register', 'push.unregister',
  // every employee asks HR for themselves (a leave, a document)
  'nav.hr', 'hr.mine', 'hr.create', 'hr.cancel', 'pen.mine', 'pen.respond', 'pen.seen', 'hr.seenMine', 'hr.myFile'];

var REPORT_IDS = ['fast', 'min', 'sensitive', 'expiry', 'near', 'changes', 'ledger', 'bySection', 'byItem', 'itemOut', 'itemIn', 'multiMonth', 'prices', 'production', 'trace',
                  'slow', 'cover', 'losses', 'orderTimes', 'receiptShort', 'unavailable', 'shopSales', 'valuation', 'margin', 'takings', 'salesChannels', 'dispatch'];
/** Reports built from the shop orders (they read orders.report). */
var ORDER_REPORTS = ['orderTimes', 'receiptShort', 'unavailable', 'shopSales'];

/** Screens → tabs → buttons, in the order of the menu. A node with `leaf` is a tick box. */
var PERM_TREE = [
  { key: 'exec', children: [{ leaf: 'exec.view' }] },
  { key: 'branches', children: [{ leaf: 'branches.view' }, { leaf: 'branches.note' }] },
  { key: 'batches', children: [{ leaf: 'batches.view' }, { leaf: 'batches.edit' }, { leaf: 'dispatch.review' }] },
  { key: 'dashboard', children: [{ leaf: 'dash.view' }, { leaf: 'dash.min' }, { leaf: 'dash.takings' }, { leaf: 'dash.dayorders' }] },
  { key: 'receive', children: [{ leaf: 'receive.view' }, { leaf: 'receive.save' }, { leaf: 'receive.return' },
    { leaf: 'receive.edit_own' }, { leaf: 'receive.edit_all' }, { leaf: 'receive.delete' }] },
  { key: 'issue', children: [{ leaf: 'issue.view' }, { leaf: 'issue.post' }, { leaf: 'issue.dept_return' }, { leaf: 'issue.disposal' }, { leaf: 'issue.disposal_approve' },
    { leaf: 'issue.edit_own' }, { leaf: 'issue.edit_all' }, { leaf: 'issue.delete' }] },
  { key: 'production', children: [{ leaf: 'production.view' }, { leaf: 'production.post' }, { leaf: 'production.edit' }] },
  { key: 'requests', children: [{ leaf: 'requests.view' }, { leaf: 'requests.create' }, { leaf: 'requests.fulfil' }] },
  { key: 'orders', children: [{ leaf: 'orders.create' }, { leaf: 'orders.send' }, { leaf: 'orders.receive' }] },
  { key: 'orderapprove', children: [{ leaf: 'orders.approve' }, { leaf: 'orders.route' }] },
  { key: 'trips', children: [{ leaf: 'trips.manage' }] },
  { key: 'mytrips', children: [{ leaf: 'trips.drive' }, { leaf: 'trips.watch' }] },
  { key: 'loading', children: [{ leaf: 'loading.view' }, { leaf: 'loading.note' }, { leaf: 'loading.mark' }, { leaf: 'loading.reply' }] },
  { key: 'fleet', children: [{ leaf: 'fleet.manage' }, { leaf: 'fleet.log' }] },
  { key: 'invoices', children: [{ leaf: 'invoices.manage' }] },
  { key: 'online', children: [{ leaf: 'online.decide' }, { leaf: 'online.settings' }, { leaf: 'online.drive' }] },
  { key: 'accounts', children: [
    { key: 'tab_acc_balances', children: [{ leaf: 'accounts.balances' }] },
    { key: 'tab_acc_statement', children: [{ leaf: 'accounts.statement' }] },
    { key: 'tab_acc_pay', children: [{ leaf: 'accounts.pay' }] },
    { key: 'tab_acc_lpo', children: [{ leaf: 'accounts.lpo' }] },
    { key: 'tab_acc_takings', children: [{ leaf: 'accounts.takings' }] },
    { key: 'tab_acc_sales', children: [{ leaf: 'accounts.sales' }, { leaf: 'accounts.salesApprove' }] },
    { key: 'tab_acc_opening', children: [{ leaf: 'accounts.opening' }, { leaf: 'accounts.start' }] }] },
  { key: 'returns', children: [{ leaf: 'returns.create' }, { leaf: 'returns.decide' }] },
  { key: 'shoporders', children: [{ leaf: 'shop.view' }, { leaf: 'shop.hand' }, { leaf: 'shop.unavailable' }, { leaf: 'shop.return' },
    { leaf: 'shop.shortage' }, { leaf: 'shop.shortage_act' }, { leaf: 'shop.special_req' }, { leaf: 'shop.depts' }] },
  { key: 'reports', children: [{ leaf: 'reports.view' }, { leaf: 'reports.charts' }].concat(REPORT_IDS.map(function (id) { return { leaf: 'report.' + id }; }))
},
  { key: 'lpo', children: [{ leaf: 'lpo.view' }, { leaf: 'lpo.create' }, { leaf: 'lpo.approve' }, { leaf: 'lpo.terms' }, { leaf: 'lpo.track' }, { leaf: 'lpo.track_set' },
    { leaf: 'cash.create' }, { leaf: 'cash.approve' }, { leaf: 'cash.handover' }] },
  { key: 'counts', children: [{ leaf: 'counts.view' }, { leaf: 'counts.open' }, { leaf: 'counts.save' }, { leaf: 'counts.approve' }, { leaf: 'counts.cancel' }] },
  { key: 'masters', children: [
    { key: 'tab_items', children: [{ leaf: 'items.view' }, { leaf: 'items.add' }, { leaf: 'items.rename' }, { leaf: 'items.min' },
      { leaf: 'items.packaging' }, { leaf: 'items.convert' }, { leaf: 'items.final_price' }] },
    { key: 'tab_parties', children: [{ leaf: 'parties.view' }, { leaf: 'parties.add' }, { leaf: 'parties.rename' }] },
    { key: 'tab_locations', children: [{ leaf: 'locations.view' }, { leaf: 'locations.add' }, { leaf: 'locations.rename' }] },
    { key: 'tab_units', children: [{ leaf: 'units.view' }, { leaf: 'units.add' }, { leaf: 'units.rename' }] },
    { key: 'tab_recipes', children: [{ leaf: 'recipes.view' }, { leaf: 'recipes.edit' }, { leaf: 'recipes.overhead' }] }] },
  { key: 'coffee', children: [{ leaf: 'coffee.view' }, { leaf: 'coffee.pack' }] },
  { key: 'hr', children: [{ leaf: 'hr.decide' }, { leaf: 'hr.employees' }, { leaf: 'hr.dept_view' }, { leaf: 'hr.penalty_propose' }] },
  { key: 'maint', children: [{ leaf: 'maint.report' }, { leaf: 'maint.manage' }, { leaf: 'maint.money' }, { leaf: 'maint.view' }] },
  { key: 'users', children: [{ leaf: 'users.manage' }] },
  { key: 'general', children: [{ leaf: 'prices.see' }] }
];

/** Leaf → the server actions and tokens it opens. */
var CAPS = (function () {
  var c = {
    // the general manager's screen: the business at a glance, read only
    'exec.view':         ['nav.exec', 'exec.summary', 'see_prices'],
    // the branch manager: their shops' orders, shifts, sales, returns (read), and a note on an order or a sales sheet
    'branches.view':     ['nav.branches', 'branches.summary', 'branches.order', 'trips.map'],
    'branches.note':     ['branches.note'],
    // the production batch records (traceability): read, and the food safety officer's part
    'batches.view':      ['nav.batches', 'batches.list', 'batches.get'],
    'batches.edit':      ['batches.save'],
    // the quality officer's review of the day's dispatching record (the report is read with report.dispatch)
    'dispatch.review':   ['dispatch.review'],
    'dash.view':         ['nav.dashboard'],
    'dash.min':          ['nav.dashboard', 'items.save', 'min_stock'],
    // today's takings of the shops (money: for the admin, not the stores)
    'dash.takings':      ['nav.dashboard', 'dash.takings', 'see_prices'],
    // the day's orders of every shop added up item by item: requested, approved, issued, loaded, received
    'dash.dayorders':    ['nav.dashboard', 'orders.daySum', 'dash.dayorders'],
    'receive.view':      ['nav.receive'],
    // who receives corrects an expiry date typed wrong (the expired stock on the dashboard)
    'receive.save':      ['nav.receive', 'movements.save', 'kind.RECEIPT', 'items.complete', 'lpo.receive', 'lpo.closeReceipt', 'stock.fixExpiry'],
    'receive.return':    ['nav.receive', 'movements.save', 'kind.SUPPLIER_RETURN'],
    'receive.edit_own':  ['movements.update', 'edit_own.receive'],
    'receive.edit_all':  ['movements.update', 'edit_own.receive', 'edit_all.receive'],
    'receive.delete':    ['movements.delete', 'delete.receive'],
    'issue.view':        ['nav.issue'],
    'issue.post':        ['nav.issue', 'movements.save', 'kind.ISSUE', 'items.complete'],
    // who takes returns back into a store also confirms the shops' returns sent back to it
    'issue.dept_return': ['nav.issue', 'movements.save', 'kind.DEPT_RETURN', 'nav.returns', 'returns.list', 'returns.receive'],
    'issue.disposal':    ['nav.issue', 'movements.save', 'kind.DISPOSAL', 'stock.disposeExpired'],
    // distribution approves throwing away the expired stock the storekeeper asked for (on the dashboard)
    'issue.disposal_approve': ['nav.dashboard', 'stock.disposalDecide'],
    'shop.view':         ['nav.shoporders', 'shop.list'],
    // every department's lines (and the stores', to see): records for the departments (the production manager)
    'shop.depts':        ['nav.shoporders', 'shop.list', 'shop.depts', 'shop.hand', 'shop.unavailable', 'kind.ISSUE'],
    'orders.create':     ['nav.orders', 'orders.list', 'orders.save', 'orders.cancel', 'orders.shift', 'orders.shiftEnd'],
    // the distribution manager also sees the loading list and answers the helpers' notes (users saved before it included)
    'orders.approve':    ['nav.orderapprove', 'orders.list', 'orders.follow', 'orders.approve', 'orders.reject', 'orders.merge', 'orders.closeShort', 'orders.acceptDiff',
                          'nav.loading', 'loading.list', 'loading.reply', 'orders.amend'],
    'orders.receive':    ['nav.orders', 'orders.list', 'orders.receive'],
    // sending the shop's order to distribution (writing and saving a draft is orders.create)
    'orders.send':       ['nav.orders', 'orders.list', 'orders.send'],
    // special orders: the production manager reads them and sends each special line to a department (or purchasing)
    'orders.route':      ['nav.orderapprove', 'orders.list', 'orders.route', 'orders.reject'],
    // the loading list of the distribution helpers: read the day's approved orders, note, mark a shop loaded;
    // the distribution manager answers the notes
    'loading.view':      ['nav.loading', 'loading.list'],
    'loading.note':      ['nav.loading', 'loading.list', 'loading.note'],
    'loading.mark':      ['nav.loading', 'loading.list', 'loading.mark'],
    'loading.reply':     ['nav.loading', 'loading.list', 'loading.reply'],
    'trips.manage':      ['nav.trips', 'trips.list', 'trips.drivers', 'trips.save', 'trips.prices', 'trips.cancel', 'orders.list', 'trips.map'],
    // the vehicles: the car park manager follows them (map, list, records, problems); the driver records on theirs
    'fleet.manage':      ['nav.fleet', 'fleet.list', 'fleet.close', 'vehicles.save', 'trips.map'],
    'fleet.log':         ['nav.fleet', 'fleet.mine', 'fleet.add', 'online.where'],
    'trips.drive':       ['nav.trips', 'trips.list', 'trips.load', 'trips.depart', 'trips.deliver', 'online.where'],
    // a driver's trips as the driver sees them, for following only (no step can be done from it)
    'trips.watch':       ['nav.trips', 'trips.list', 'trips.drivers', 'trips.watch'],
    'returns.create':    ['nav.returns', 'returns.list', 'returns.create'],
    'returns.decide':    ['nav.returns', 'returns.list', 'returns.decide'],
    // the accounts of the suppliers and shops: money, so prices are seen
    // one leaf per tab of the accounts screen
    // the opening balances of the suppliers and shops (the accountant), and the day the accounts start (the admin)
    'accounts.opening':  ['nav.accounts', 'accounts.openings', 'accounts.setOpening', 'see_prices', 'accounts.parties'],
    'accounts.start':    ['nav.accounts', 'accounts.openings', 'accounts.setStart', 'see_prices'],
    'accounts.balances': ['nav.accounts', 'accounts.balances', 'see_prices', 'accounts.parties'],
    'accounts.statement': ['nav.accounts', 'accounts.statement', 'see_prices', 'accounts.parties'],
    'accounts.lpo':      ['nav.accounts', 'accounts.lpo', 'see_prices', 'accounts.parties'],
    // the cash each cashier collected in a shift, received by the accountant
    // the daily sales sheet of each shop: the accountant writes and sends it, the admin approves it
    'accounts.sales':    ['nav.accounts', 'sales.list', 'sales.day', 'sales.save', 'see_prices'],
    'accounts.salesApprove': ['nav.accounts', 'sales.list', 'sales.decide', 'see_prices'],
    'accounts.takings':  ['nav.accounts', 'shifts.list', 'shifts.open', 'shifts.receive', 'see_prices'],
    'accounts.pay':      ['nav.accounts', 'accounts.pay', 'accounts.void', 'see_prices', 'accounts.parties', 'hr.advances', 'hr.advancePaid', 'pen.deductions'],
    'invoices.manage':   ['nav.invoices', 'invoices.list', 'invoices.get', 'invoices.create', 'orders.list'],
    'shop.hand':         ['nav.shoporders', 'shop.list', 'shop.hand', 'kind.ISSUE', 'trips.direct', 'trips.drivers'],
    'shop.unavailable':  ['shop.unavailable'],
    'shop.return':       ['shop.return', 'kind.DEPT_RETURN'],
    // each tab of «تجهيز الطلبيات» on its own (the user, 2026-12-24): the shortages tab seen; its buttons; the special requests
    'shop.shortage':     ['nav.shoporders', 'shop.list', 'shop.shortage', 'shortfall.list', 'shortfall.suggest'],
    // what the stores could not supply: bought and brought to the shop, the store receives it, or cannot be found
    'shop.shortage_act': ['nav.shoporders', 'shop.list', 'shop.shortage', 'shortfall.list', 'shortfall.suggest', 'shortfall.buy', 'shortfall.fail', 'shortfall.toStore'],
    // purchasing also prepares the special lines sent to purchasing (bought ready-made)
    'shop.special_req':  ['nav.shoporders', 'shop.list', 'special.list', 'special.decide', 'shop.hand', 'shop.unavailable', 'shop.purchase'],
    'issue.edit_own':    ['movements.update', 'edit_own.issue'],
    'issue.edit_all':    ['movements.update', 'edit_own.issue', 'edit_all.issue'],
    'issue.delete':      ['movements.delete', 'delete.issue'],
    'production.view':   ['nav.production', 'production.preview'],
    'production.post':   ['nav.production', 'production.preview', 'production.post', 'kind.PROD_CONSUME', 'kind.PROD_OUTPUT'],
    'production.edit':   ['movements.update', 'movements.delete', 'edit_own.production', 'edit_all.production', 'delete.production'],
    'requests.view':     ['nav.requests'],
    'requests.create':   ['nav.requests', 'requests.create', 'requests.cancel', 'requests.followup'],
    'requests.fulfil':   ['nav.requests', 'requests.fulfil', 'requests.cancel', 'requests.all', 'requests.reject'],
    'reports.view':      ['nav.reports'],
    'reports.charts':    ['nav.reports', 'charts.view'],
    'lpo.view':          ['nav.lpo', 'lpo.list', 'lpo.get', 'lpo.signatures', 'lpo.sheetSigs'],
    'lpo.create':        ['nav.lpo', 'lpo.list', 'lpo.get', 'lpo.save', 'lpo.delete', 'lpo.comment', 'lpo.history', 'lpo.sent', 'lpo.signatures', 'lpo.sheetSigs'],
    'lpo.approve':       ['nav.lpo', 'lpo.list', 'lpo.get', 'lpo.decide', 'lpo.review', 'lpo.comment', 'lpo.amend', 'lpo.pass', 'lpo.refuse', 'lpo.history', 'lpo.approveMany', 'lpo.signatures', 'lpo.sheetSigs'],
    'lpo.terms':         ['lpo.settings', 'lpo.signatures'],
    // «متابعة الأوامر»: what came of each order; and its state put by hand (the stock never changes)
    'lpo.track':         ['nav.lpo', 'lpo.track', 'lpo.history'],
    'lpo.track_set':     ['nav.lpo', 'lpo.track', 'lpo.history', 'lpo.setTrack'],
    'cash.create':       ['nav.lpo', 'cash.list', 'cash.get', 'cash.save', 'cash.settle', 'cash.delete', 'cash.ledger', 'lpo.signatures'],
    'cash.approve':      ['nav.lpo', 'cash.list', 'cash.get', 'cash.decide', 'cash.ledger', 'lpo.signatures'],
    'cash.handover':     ['nav.lpo', 'cash.list', 'cash.get', 'cash.float', 'cash.ledger', 'lpo.signatures'],
    'counts.view':       ['nav.counts', 'counts.list', 'counts.get', 'lpo.signatures'],
    'counts.open':       ['nav.counts', 'counts.list', 'counts.get', 'counts.open', 'lpo.signatures'],
    'counts.save':       ['nav.counts', 'counts.list', 'counts.get', 'counts.save', 'lpo.signatures'],
    'counts.approve':    ['nav.counts', 'counts.list', 'counts.get', 'counts.approve', 'kind.ADJUST', 'lpo.signatures'],
    'counts.cancel':     ['counts.cancel'],
    'items.view':        ['nav.masters', 'tab.items'],
    'items.add':         ['items.save', 'add_items', 'items.importRaw'],
    'items.rename':      ['items.save', 'rename.items', 'items.namesAr', 'items.setPhoto', 'items.feature'],
    'items.min':         ['items.save', 'min_stock'],
    'items.packaging':   ['items.save', 'packaging'],
    'items.convert':     ['items.convertUnit'],
    'items.final_price': ['items.save', 'final_price', 'items.import', 'recipes.cost', 'overhead.list', 'items.menuApply', 'items.invCodes', 'items.setPhoto'],
    'parties.view':      ['nav.masters', 'tab.parties'],
    'parties.add':       ['parties.save'],
    'parties.rename':    ['parties.save', 'rename.parties'],
    'locations.view':    ['nav.masters', 'tab.locations'],
    'locations.add':     ['locations.save'],
    'locations.rename':  ['locations.save', 'rename.locations'],
    'units.view':        ['nav.masters', 'tab.units'],
    'units.add':         ['units.save'],
    'units.rename':      ['units.save', 'rename.units'],
    'recipes.view':      ['nav.masters', 'tab.recipes'],
    // the customers' orders: the shop that makes them answers, sends and delivers them; the admin sets them up
    'online.decide':     ['nav.online', 'online.list', 'online.called', 'online.accept', 'online.reject', 'online.hand', 'online.soldOut', 'online.payList', 'online.pay', 'online.cashIn', 'online.trays', 'online.trayReturn', 'online.fawranOk', 'online.setTrusted'],
    'online.drive':      ['nav.online', 'online.driverList', 'online.depart', 'online.delivered', 'online.cashGiven', 'online.where'],
    'online.settings':   ['nav.online', 'online.list', 'online.settings', 'online.saveSettings', 'online.setPhoto', 'online.soldOut'],
    'recipes.edit':      ['recipes.save', 'families.save', 'families.import', 'recipes.import'],
    // the running costs of the factory (electricity, salaries…) spread over the products' cost
    'recipes.overhead':  ['overhead.list', 'overhead.save', 'overhead.delete', 'overhead.product'],
    'coffee.view':       ['nav.coffee', 'coffee.list'],
    'coffee.pack':       ['nav.coffee', 'coffee.list', 'coffee.pack', 'coffee.roastStart', 'coffee.roastFinish', 'coffee.packBags', 'kind.PROD_CONSUME', 'kind.PROD_OUTPUT', 'coffee.defaults'],
    // HR answers the employees' requests; a department head sees their departments' requests (information only)
    'hr.decide':         ['nav.hr', 'hr.list', 'hr.decide', 'pen.people', 'pen.add', 'pen.list', 'pen.review', 'pen.decide', 'pen.setCategories', 'pen.categories', 'pen.deductions'],
    'hr.dept_view':      ['nav.hr', 'hr.list', 'hr.seen', 'pen.list'],
    // the employees list (a copy of MyFiles'): uploaded and linked to the accounts
    'hr.employees':      ['nav.hr', 'hr.empList', 'hr.empLink', 'hr.empUsers'],
    // a department head, food safety, production: propose a penalty, HR issues it
    'hr.penalty_propose': ['nav.hr', 'pen.people', 'pen.add', 'pen.list', 'hr.penalty_propose', 'pen.categories'],
    // maintenance: report a fault; the team's work (receive, answer, money, expenses, equipment); the accountant's money; the view of all
    'maint.report':      ['nav.maint', 'maint.places', 'maint.create', 'maint.list', 'maint.confirm'],
    'maint.manage':      ['nav.maint', 'maint.places', 'maint.create', 'maint.list', 'maint.confirm', 'maint.act', 'maint.askMoney', 'maint.expense', 'maint.saveAsset', 'maint.setFaults', 'maint.manage'],
    'maint.money':       ['nav.maint', 'maint.list', 'maint.money', 'maint.places'],
    'maint.view':        ['nav.maint', 'maint.list', 'maint.places', 'maint.view'],
    'users.manage':      ['nav.users', 'users.list', 'users.save', 'audit.list', 'kiosk.enable', 'kiosk.reset', 'kiosk.off', 'vehicles.save', 'workers.import', 'workers.summary', 'workers.save', 'workers.remove', 'settings.idle', 'settings.dayStart', 'settings.recipeStock', 'settings.issueDirect', 'settings.hrLive', 'settings.deptHandAuto', 'settings.myfilesUrl', 'admin.export', 'admin.exportTables', 'admin.fixDiv', 'admin.readOnly', 'settings.close', 'sales.setChannels', 'orders.setFollowHours'],
    'prices.see':        ['see_prices']
  };
  // the fast-moving and sensitive reports each keep a personal list of items: their tick opens editing it
  REPORT_IDS.forEach(function (id) { c['report.' + id] = ['nav.reports', 'report.' + id].concat(id === 'fast' || id === 'sensitive' ? ['lists.save'] : [])
    .concat(ORDER_REPORTS.indexOf(id) >= 0 ? ['orders.report'] : []); });
  return c;
})();

/** Leaves split in several (lists saved before keep what they opened). */
var SPLIT_CAPS = { 'accounts.view': ['accounts.balances', 'accounts.statement', 'accounts.lpo'],
  // 0.9.441: «طلبات الشراء الخاصة» held the shortages' buttons too; who had it keeps both
  'shop.special': ['shop.special_req', 'shop.shortage_act'] };

/** The bundles used before the tree, read as leaves (lists saved in Users.caps stay valid). */
var OLD_CAPS = {
  receive: ['receive.view', 'receive.save', 'receive.return'],
  issue: ['issue.view', 'issue.post', 'issue.dept_return', 'issue.disposal'],
  shop_orders: ['shop.view', 'shop.hand', 'shop.unavailable', 'shop.return'],
  special: ['shop.special_req', 'shop.shortage', 'shop.shortage_act'],
  production: ['production.view', 'production.post'],
  request_create: ['requests.view', 'requests.create'],
  request_fulfil: ['requests.view', 'requests.fulfil'],
  edit_own: ['receive.edit_own', 'issue.edit_own'],
  edit_all: ['receive.edit_all', 'issue.edit_all', 'production.edit'],
  delete: ['receive.delete', 'issue.delete'],
  masters: ['items.view', 'items.add', 'parties.view', 'parties.add', 'locations.view', 'locations.add', 'units.view', 'units.add'],
  min_stock: ['dash.view', 'dash.min', 'items.view', 'items.min'],
  rename: ['items.rename', 'parties.rename', 'locations.rename', 'units.rename'],
  convert_unit: ['items.view', 'items.convert'],
  packaging: ['items.view', 'items.packaging'],
  final_price: ['items.view', 'items.final_price'],
  count: ['counts.view', 'counts.open', 'counts.save'],
  count_approve: ['counts.view', 'counts.approve', 'counts.cancel'],
  lists: [],
  recipes: ['recipes.view', 'recipes.edit'],
  see_prices: ['prices.see'],
  users: ['users.manage']
};

/** Old bundles → leaves; everyone could open the reports before, so they keep them (prices only with prices.see). */
function leavesFromOld(list) {
  var set = {};
  list.forEach(function (c) { (OLD_CAPS[c] || []).forEach(function (l) { set[l] = true; }); });
  set['reports.view'] = true;
  REPORT_IDS.forEach(function (id) { if (id !== 'prices' || set['prices.see']) set['report.' + id] = true; });
  return Object.keys(CAPS).filter(function (l) { return set[l]; });
}

var ROLE_CAPS = {
  // the accountant hands over the cash, not the admin (the admin can still be given it by hand)
  admin:       Object.keys(CAPS).filter(function (l) { return l !== 'cash.handover'; }),
  storekeeper: ['dash.view', 'maint.report'].concat(leavesFromOld(['receive', 'issue', 'shop_orders', 'production', 'request_create', 'request_fulfil', 'edit_own', 'masters', 'see_prices', 'packaging', 'count'])).concat(['coffee.view', 'coffee.pack']),
  purchasing:  leavesFromOld(['receive', 'edit_own', 'masters', 'min_stock', 'lists', 'see_prices', 'special', 'packaging']).concat(['lpo.view', 'lpo.create', 'lpo.track', 'lpo.track_set', 'cash.create', 'coffee.view']),
  production:  ['dash.view', 'hr.penalty_propose', 'maint.report'].concat(leavesFromOld(['request_create'])).concat(['shop.depts', 'production.view', 'production.post', 'returns.decide', 'orders.route']),
  // the shop's cashier writes and sends its orders; distribution approves them; a department head prepares
  // the lines of their department (Users.depts) and records what they make
  cashier:     ['orders.create', 'orders.send', 'orders.receive', 'returns.create', 'online.decide', 'maint.report'],
  // a shop's assistant (moves between shops: chooses the one they work in, Users.shop; no cash, no shift): sees and receives the shop's orders, writes drafts;
  // sending needs the orders.send tick
  shop_assistant: ['orders.create', 'orders.receive'],
  distribution: ['dash.dayorders', 'orders.approve', 'shop.view', 'loading.view', 'loading.reply', 'trips.manage', 'invoices.manage', 'reports.view', 'report.orderTimes', 'report.receiptShort',
                 'report.unavailable', 'report.shopSales', 'report.dispatch', 'prices.see', 'issue.disposal_approve'],
  // the distribution manager's helpers: they load the shops' orders for the drivers
  dist_helper: ['loading.view', 'loading.note', 'loading.mark'],
  driver:      ['trips.drive', 'online.drive', 'fleet.log'],
  // the car park manager: the company's vehicles
  fleet:       ['fleet.manage'],
  // human resources: the employees' requests, the penalties and the employees list (My file)
  hr:          ['hr.decide', 'hr.employees'],
  // the maintenance team (one shared account to begin with)
  maintenance: ['maint.manage'],
  // a department's helper: asks the store for the department (a worker who opened their own account as a helper)
  assistant:   ['requests.view', 'requests.create'],
  // a department's helper: asks the stores for their department (its departments, like a department head's)
  section_assistant: ['requests.view', 'requests.create'],
  section_head: ['shop.view', 'shop.hand', 'shop.unavailable', 'production.view', 'production.post', 'hr.dept_view', 'hr.penalty_propose', 'maint.report'],
  // the general manager: their screen only, nothing to change
  pdg:         ['exec.view', 'maint.view'],
  // a manager of one or more branches (Users.branches): follows them, approves nothing
  // …and reviews, changes and sends the drafts of their shops (written by an assistant), or writes one
  branch_manager: ['branches.view', 'branches.note', 'online.decide', 'maint.report', 'orders.create', 'orders.send'],
  // the food safety officer: follows production and the expiry of the materials, changes nothing in the stock
  food_safety: ['hr.penalty_propose', 'batches.view', 'batches.edit', 'dash.view', 'production.view', 'receive.view', 'issue.view', 'reports.view',
                'report.expiry', 'report.near', 'report.trace', 'report.production', 'report.changes', 'report.ledger', 'report.losses', 'report.dispatch', 'dispatch.review'],
  accountant:  ['maint.money', 'lpo.view', 'cash.handover', 'accounts.balances', 'accounts.statement', 'accounts.lpo', 'accounts.pay', 'accounts.takings', 'accounts.sales', 'accounts.opening', 'reports.view', 'report.salesChannels', 'report.valuation', 'report.margin', 'report.losses', 'report.takings']
};

var Perm = {
  /** Leaves of a user row: its own list (old bundles read as leaves), or its role's template. */
  capsOf: function (u) {
    var own = String(u.caps || '').split(',').map(function (c) { return c.trim(); }).filter(String);
    // a leaf split in several since it was saved: read as all of them
    own = own.reduce(function (a, c) { return a.concat(SPLIT_CAPS[c] || [c]); }, []);
    if (!own.length) return (ROLE_CAPS[u.role] || []).slice();
    var leaves = own.filter(function (c) { return CAPS[c]; });
    var old = own.filter(function (c) { return OLD_CAPS[c]; });
    if (old.length && !leaves.length) return leavesFromOld(old);
    return leaves;
  },

  /** Effective permissions for a user row (array, no duplicates). */
  permsOf: function (u) {
    var set = {};
    BASE_PERMS.forEach(function (p) { set[p] = true; });
    Perm.capsOf(u).forEach(function (c) { CAPS[c].forEach(function (p) { set[p] = true; }); });
    // the cashier of a shop where a department works (Salwa): hands that department's lines to the driver
    if (u.role === 'cashier' && Shop.hostsDept(u.shop)) CAPS['shop.hand'].forEach(function (p) { set[p] = true; });
    // the manager of a branch where a department works (Salwa) decides the returns sent to that branch
    if (u.role === 'branch_manager' && Branches.ofUser(u).some(Shop.hostsDept)) CAPS['returns.decide'].forEach(function (p) { set[p] = true; });
    return Object.keys(set);
  },

  has: function (session, perm) {
    return session.perms.indexOf(perm) >= 0;
  },

  check: function (action, session) {
    if (!ROUTES[action]) throw new AppError('unknown_action', action);
    if (!Perm.has(session, action)) throw new AppError('forbidden', action);
  },

  canKind: function (session, kind) {
    Util.require(SIGN[kind] !== undefined || kind === 'ADJUST', 'kind_invalid', kind);
    Util.require(Perm.has(session, 'kind.' + kind), 'forbidden', kind);
  },

  require: function (session, perm) {
    Util.require(Perm.has(session, perm), 'forbidden', perm);
  },

  /**
   * Schema 26: the dashboard got its own tick (dash.view). Users with their own list of ticks who saw it
   * before (they worked with stock) get the tick, so nobody loses it; the others never had it.
   */
  /** New leaves for a role's users with their own ticks (the role template gets them anyway). leaves: {role: [leaf]}. */
  addRoleLeaves: function (leaves) {
    Repo.setColumn('Users', 'caps', function (u) {
      var own = String(u.caps || '').trim();
      if (!own || !leaves[u.role]) return own;
      var caps = Perm.capsOf(u);
      leaves[u.role].forEach(function (l) { if (caps.indexOf(l) < 0) caps.push(l); });
      return caps.join(',');
    });
  },

  /** A new leaf for the users with their own ticks who have another one (a new report next to a similar one). */
  addLeafWith: function (has, leaf) {
    Repo.setColumn('Users', 'caps', function (u) {
      var own = String(u.caps || '').trim();
      if (!own) return own;
      var caps = Perm.capsOf(u);
      if (caps.indexOf(has) < 0 || caps.indexOf(leaf) >= 0) return own;
      return caps.concat([leaf]).join(',');
    });
  },

  addDashView: function () {
    var before = ['nav.receive', 'nav.issue', 'nav.production', 'nav.requests', 'nav.shoporders', 'nav.reports', 'nav.counts', 'nav.masters', 'min_stock'];
    Repo.setColumn('Users', 'caps', function (u) {
      var own = String(u.caps || '').trim();
      if (!own) return own;
      var caps = Perm.capsOf(u);
      if (caps.indexOf('dash.view') >= 0) return caps.join(',');
      var perms = Perm.permsOf(u);
      return before.some(function (p) { return perms.indexOf(p) >= 0; }) ? caps.concat(['dash.view']).join(',') : own;
    });
  }
};
