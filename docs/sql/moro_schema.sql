-- ============================================================================================
-- MORO on PostgreSQL (Neon) – draft schema, phase 1 (design only; nothing runs this yet).
--
-- Every MORO table lives in its own schema "moro", next to MyFiles' tables in "public", in the
-- same Neon database. MyFiles' daily sync from upstream never touches "moro".
-- Rules kept from MORO:
--   * The IDs stay the same text keys (I0001, P001, M000001, HR00001…): the migration copies them
--     as they are and every reference stays right. New rows keep the same numbering (sequences).
--   * Nothing is deleted: status / deleted_at / voided_at as today; the audit log is append-only.
--   * Money numeric(14,2), quantities numeric(14,3) (6 decimals where MORO rounds to 1e-6),
--     dates "date", moments "timestamptz" (MORO writes Qatar time without zone: read as +03:00).
--   * Comma lists become arrays (text[]), JSON cells become jsonb.
-- Links with MyFiles (public.*), all nullable until matched:
--   moro.users.employee_id     → public.employees(id)    (by the ID card number, QID)
--   moro.users.auth_user_id    → public."user"(id)       (admin staff who also use MyFiles)
--   moro.parties.branch_id     → public.branches(id)     (a shop is a branch)
--   moro.parties.sales_branch_id → public.sales_branches(id)
--   moro.hr_requests / hr_penalties.employee_id → public.employees(id)
-- ============================================================================================

CREATE SCHEMA IF NOT EXISTS moro;
SET search_path = moro, public;

-- ---------- reference data -------------------------------------------------------------------

CREATE TABLE parties (                       -- suppliers, departments (sections), shops, the owner's own parties,
                                             -- and MORO's own parties of the opening balance, the stock counts and production
  party_id         text PRIMARY KEY,         -- P001…
  name             text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('supplier', 'section', 'shop', 'affiliate', 'opening', 'stocktake', 'production')),
  active           boolean NOT NULL DEFAULT true,
  ext_id           text,                     -- Masar's id of the shop
  tel text, fax text, email text, contact text, contact_phone text,
  producing        boolean NOT NULL DEFAULT false,
  at_shop          text REFERENCES parties(party_id),     -- a department working inside a shop (Salwa)
  branch_id        uuid REFERENCES public.branches(id),   -- MyFiles: the shop as a branch
  sales_branch_id  uuid REFERENCES public.sales_branches(id)
);
CREATE UNIQUE INDEX parties_name_kind_uq ON parties (lower(name), kind);

CREATE TABLE families (                      -- a generic material (Vegetable ghee in KG) between recipes and brands
  family_id   text PRIMARY KEY,              -- F001…
  name        text NOT NULL,
  name_ar     text,
  unit        text NOT NULL DEFAULT 'KG',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX families_name_uq ON families (lower(name));

CREATE TABLE items (
  item_id         text PRIMARY KEY,          -- I0001…
  name            text NOT NULL,
  name_ar         text,
  aliases         text[] NOT NULL DEFAULT '{}',
  category        text,                      -- Food / Packaging / … (follows the store)
  store           text NOT NULL CHECK (store IN ('CHILLED', 'DRY', 'PACK', 'FINAL', 'CLEAN', 'EQUIP')),
  unit            text,                      -- a few old items have none
  store_unit      text, report_unit text,
  pack_units      jsonb,                     -- other units and their factor
  min_stock       numeric(14,3),
  image           text,
  active          boolean NOT NULL DEFAULT true,
  sale_price      numeric(14,2), final_price numeric(14,2),
  shop_orderable  boolean NOT NULL DEFAULT false,
  dept            text REFERENCES parties(party_id),     -- the department that makes a final product
  shelf_days      integer,
  family_id       text REFERENCES families(family_id),
  family_factor   numeric(14,6),
  online boolean NOT NULL DEFAULT false, online_req text, online_photo text, online_out boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX items_name_uq ON items (lower(name));
CREATE INDEX items_family_idx ON items (family_id);
CREATE INDEX items_store_idx ON items (store) WHERE active;

CREATE TABLE locations (location_id text PRIMARY KEY, name text NOT NULL, category text, store text, active boolean NOT NULL DEFAULT true);
CREATE TABLE units     (unit text PRIMARY KEY, active boolean NOT NULL DEFAULT true);
CREATE TABLE purposes  (purpose_id text PRIMARY KEY, name text NOT NULL, active boolean NOT NULL DEFAULT true);
CREATE TABLE settings  (key text PRIMARY KEY, value text, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE contacts  (name text NOT NULL, phone text NOT NULL, PRIMARY KEY (name, phone));
CREATE TABLE reminders (date date NOT NULL, message text NOT NULL);

-- ---------- people ---------------------------------------------------------------------------

CREATE TABLE users (                         -- the app's accounts (username + PIN), every role
  user_id         text PRIMARY KEY,          -- U001…
  username        text NOT NULL,
  display_name    text NOT NULL,
  role            text NOT NULL,             -- admin, pdg, branch_manager, food_safety, storekeeper, purchasing,
                                             -- production, accountant, cashier, distribution, section_head, driver, fleet
  pin_hash        text, pin_salt text, pin_changed_ms bigint,
  active          boolean NOT NULL DEFAULT true,
  developer       boolean NOT NULL DEFAULT false,
  caps            text[],                    -- own ticks (null = the role's template)
  stores          text[] NOT NULL DEFAULT '{}',
  store_ops       jsonb,
  shop            text REFERENCES parties(party_id),     -- a cashier's shop
  depts           text[] NOT NULL DEFAULT '{}',          -- party ids of their departments
  branches        text[] NOT NULL DEFAULT '{}',          -- a branch manager's shops
  vehicle         text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_login      timestamptz,
  employee_id     uuid REFERENCES public.employees(id),  -- MyFiles: the employee (by QID)
  auth_user_id    text REFERENCES public."user"(id)      -- MyFiles: the same person's MyFiles account, if any
);
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));

-- The workers' list (name, QID, job) is MyFiles' employees after the merge; kept for the move,
-- then read from public.employees.
CREATE TABLE workers (
  qid_hash      text PRIMARY KEY,
  qid           text,
  name          text NOT NULL,
  job           text,
  kind          text CHECK (kind IN ('chef', 'assistant')),
  active        boolean NOT NULL DEFAULT true,
  user_id       text REFERENCES users(user_id),
  employee_id   uuid REFERENCES public.employees(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  registered_at timestamptz, deleted_at timestamptz, deleted_by text REFERENCES users(user_id)
);

CREATE TABLE push_devices (
  device_id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(user_id), token text NOT NULL, device text, lang text,
  created_at timestamptz NOT NULL DEFAULT now(), seen_at timestamptz, revoked_at timestamptz, last_sent_at timestamptz, last_error text
);

CREATE TABLE lists (list text NOT NULL, item_id text NOT NULL REFERENCES items(item_id), user_id text REFERENCES users(user_id));
CREATE UNIQUE INDEX lists_uq ON lists (list, item_id, coalesce(user_id, ''));

-- ---------- stock ----------------------------------------------------------------------------

CREATE TABLE movements (                     -- every stock movement (receipts, issues, production, counts…)
  movement_id    text PRIMARY KEY,           -- M000001…
  date           date NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('RECEIPT', 'SUPPLIER_RETURN', 'ISSUE', 'DEPT_RETURN', 'PROD_CONSUME', 'PROD_OUTPUT',
                                               'ADJUST', 'DISPOSAL', 'OPENING')),
  party_id       text REFERENCES parties(party_id),
  item_id        text NOT NULL REFERENCES items(item_id),
  qty            numeric(16,6) NOT NULL,     -- signed: in > 0, out < 0
  unit           text NOT NULL,
  entry_qty      numeric(16,6), entry_unit text,           -- what was typed
  price          numeric(14,4), per text, amount numeric(14,2), discount numeric(14,2), discount_kind text, final_amount numeric(14,2),
  doc_no         text,                       -- invoice no. / slip D-MMDD-NNN / count C…
  lpo_no         text, supplier_lot text,
  category text, location text, expiry date, expiry_text text, image text, purpose text,
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
  archived       boolean NOT NULL DEFAULT false,           -- the old Archive sheet joins here (not in the balances:
                                             -- an opening movement already carries what was archived)
  legacy_ref     text,
  client_id      text UNIQUE,                -- the phone's id of the save (no duplicate on a retry)
  -- who entered it: a user id, or "migration" for what came from MORO v13 (kept as it is: no link)
  created_by     text, created_at timestamptz NOT NULL DEFAULT now(),
  updated_by     text, updated_at timestamptz
);
CREATE INDEX movements_item_date_idx ON movements (item_id, date) WHERE status = 'active';
CREATE INDEX movements_party_date_idx ON movements (party_id, date) WHERE status = 'active';
CREATE INDEX movements_kind_date_idx ON movements (kind, date);
CREATE INDEX movements_doc_idx ON movements (doc_no);

CREATE TABLE balances (                      -- kept by the stock service with each movement (= the active, not archived movements)
  item_id          text PRIMARY KEY REFERENCES items(item_id),
  qty              numeric(16,6) NOT NULL DEFAULT 0,
  unit             text,
  last_expiry      date,
  expiry_reset     date, expiry_reset_on date, expiry_reset_qty numeric(16,6),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE batch_records (
  batch_no text PRIMARY KEY, movement_id text REFERENCES movements(movement_id), date date NOT NULL,
  item_id text NOT NULL REFERENCES items(item_id), qty numeric(16,6), unit text, dept text REFERENCES parties(party_id),
  shift text, start_time text, end_time text, checks jsonb, notes text, status text,
  prepared_by text REFERENCES users(user_id), prepared_at timestamptz,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz
);

CREATE TABLE recipes (
  product       text NOT NULL,               -- the final product's name (as in MORO)
  item_id       text NOT NULL,               -- an item (I…) or a generic material (F…)
  qty_per_unit  numeric(16,6) NOT NULL,
  cost_only     boolean NOT NULL DEFAULT false,
  off           boolean NOT NULL DEFAULT false,
  PRIMARY KEY (product, item_id)
);

CREATE TABLE counts (
  count_id text PRIMARY KEY, store text NOT NULL, date date NOT NULL, period text, status text NOT NULL, note text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(),
  approved_by text REFERENCES users(user_id), approved_at timestamptz
);
CREATE TABLE count_lines (
  count_id text NOT NULL REFERENCES counts(count_id), item_id text NOT NULL REFERENCES items(item_id),
  theory_qty numeric(16,6), counted_qty numeric(16,6), price numeric(14,4), theory_expiry date, counted_expiry date,
  counted_by text REFERENCES users(user_id), counted_at timestamptz, adjust_movement_id text REFERENCES movements(movement_id),
  PRIMARY KEY (count_id, item_id)
);

CREATE TABLE requests (                      -- department requests to the store
  request_id text PRIMARY KEY, date date NOT NULL, party_id text NOT NULL REFERENCES parties(party_id),
  requested_by text REFERENCES users(user_id), status text NOT NULL, note text, client_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), fulfilled_by text REFERENCES users(user_id), fulfilled_at timestamptz
);
CREATE TABLE request_lines (
  request_id text NOT NULL REFERENCES requests(request_id), line_no integer NOT NULL,
  item_id text NOT NULL REFERENCES items(item_id), qty numeric(16,6) NOT NULL, unit text, issued_qty numeric(16,6) NOT NULL DEFAULT 0,
  movement_id text,                          -- the movements that gave it, separated by spaces
  wait text, reason text,
  PRIMARY KEY (request_id, line_no)
);

CREATE TABLE coffee_batches (
  batch_id text PRIMARY KEY, date date NOT NULL, mode text, green text, green_kg numeric(14,3), roasted_kg numeric(14,3), ground_kg numeric(14,3),
  bags integer, bag_g numeric(10,2), bag_item text REFERENCES items(item_id), packed_kg numeric(14,3), pouch text, note text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE coffee_roasts (
  roast_id text PRIMARY KEY, date_out date, green text, green_kg numeric(14,3), status text, date_in date, ground_kg numeric(14,3), note text,
  by_out text REFERENCES users(user_id), at_out timestamptz, by_in text REFERENCES users(user_id), at_in timestamptz
);

CREATE TABLE overheads (                     -- the factory's running costs by period (a share of the materials)
  period_id text PRIMARY KEY, "from" date NOT NULL, "to" date NOT NULL, lines jsonb, total numeric(14,2), material numeric(14,2),
  rate numeric(10,6), missing integer, status text, by text REFERENCES users(user_id), at timestamptz
);
CREATE TABLE product_overheads (
  item_id text PRIMARY KEY REFERENCES items(item_id), lines jsonb, qty numeric(14,3), per_unit numeric(14,4),
  by text REFERENCES users(user_id), at timestamptz
);

-- ---------- purchasing and cash ----------------------------------------------------------------

CREATE TABLE lpos (
  lpo_id text PRIMARY KEY, lpo_no text UNIQUE, date date NOT NULL, delivery_date date, party_id text REFERENCES parties(party_id),
  requisitioner text, tender boolean, non_tender_reason text, pr_no text, note text, total numeric(14,2), status text NOT NULL,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz,
  decided_by text REFERENCES users(user_id), decided_at timestamptz, decision_note text, updated_at timestamptz
);
CREATE TABLE lpo_lines (
  lpo_id text NOT NULL REFERENCES lpos(lpo_id), line integer NOT NULL, item_id text REFERENCES items(item_id), description text,
  qty numeric(16,6), unit text, price numeric(14,4), total numeric(14,2), PRIMARY KEY (lpo_id, line)
);

CREATE TABLE cash_sheets (
  sheet_id text PRIMARY KEY, date date NOT NULL, note text, total numeric(14,2), opening numeric(14,2), approved_total numeric(14,2), status text NOT NULL,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz,
  decided_by text REFERENCES users(user_id), decided_at timestamptz, decision_note text, updated_at timestamptz
);
CREATE TABLE cash_lines (
  sheet_id text NOT NULL REFERENCES cash_sheets(sheet_id), line integer NOT NULL, kind text, party_id text REFERENCES parties(party_id), payee text,
  item_id text REFERENCES items(item_id), description text, amount numeric(14,2), paid_by text, requested_by text, status text, reject_note text,
  PRIMARY KEY (sheet_id, line)
);
CREATE TABLE cash_float (
  entry_id text PRIMARY KEY, date date NOT NULL, amount numeric(14,2) NOT NULL, note text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE openings (                      -- opening balance of a party's account
  party_id text PRIMARY KEY REFERENCES parties(party_id), amount numeric(14,2) NOT NULL, note text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE payments (
  payment_id text PRIMARY KEY, date date NOT NULL, party_id text NOT NULL REFERENCES parties(party_id), amount numeric(14,2) NOT NULL,
  method text, ref text, note text, status text NOT NULL, client_id text UNIQUE,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(),
  voided_by text REFERENCES users(user_id), voided_at timestamptz
);

-- ---------- shop orders, distribution, invoices ---------------------------------------------------

CREATE TABLE orders (
  order_id text PRIMARY KEY, order_no text UNIQUE, client_id text UNIQUE, kind text, parent_id text REFERENCES orders(order_id),
  shop_party_id text NOT NULL REFERENCES parties(party_id), status text NOT NULL, order_date date, delivery_date date, delivery_time text,
  note text, reason text, customer_name text, customer_phone text, place text, address text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
  decided_by text REFERENCES users(user_id), decided_at timestamptz, made_at timestamptz,
  trip_id text, loaded_at timestamptz, delivered_at timestamptz, arrival_temp numeric(5,1),
  received_at timestamptz, received_by text REFERENCES users(user_id),
  diff_status text, diff_by text REFERENCES users(user_id), diff_at timestamptz,
  mgr_note text, mgr_note_by text REFERENCES users(user_id), mgr_note_at timestamptz, updated_at timestamptz
);
CREATE INDEX orders_shop_date_idx ON orders (shop_party_id, order_date);
CREATE INDEX orders_status_idx ON orders (status);

CREATE TABLE order_items (
  order_id text NOT NULL REFERENCES orders(order_id), line_no integer NOT NULL, item_id text REFERENCES items(item_id), description text,
  qty numeric(16,6), unit text, approved_qty numeric(16,6), status text, received_qty numeric(16,6),
  short_reason text, short_note text, short_decision text, price numeric(14,4),
  dept text,                                 -- a department (P…) or PURCHASE (bought by purchasing): no link
  photos text[] NOT NULL DEFAULT '{}', purchase text,
  PRIMARY KEY (order_id, line_no)
);

CREATE TABLE shop_order_lines (              -- what each store / department prepares for the orders
  line_id text PRIMARY KEY,
  order_id text NOT NULL,                    -- a MORO order (O…) or a Masar order (ORD…): no link
  order_no text, order_item_id text,
  shop_party_id text REFERENCES parties(party_id), item_id text REFERENCES items(item_id), description text, dept text,
  qty numeric(16,6), unit text, reserved_qty numeric(16,6) NOT NULL DEFAULT 0, handed_qty numeric(16,6) NOT NULL DEFAULT 0,
  returned_qty numeric(16,6) NOT NULL DEFAULT 0, status text, reason text, note text, approved boolean, deadline text, direct boolean,
  movement_ids text[] NOT NULL DEFAULT '{}', handed_by text REFERENCES users(user_id), handed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz
);
CREATE INDEX shop_order_lines_order_idx ON shop_order_lines (order_id);

CREATE TABLE special_requests (
  request_id text PRIMARY KEY, ext_id text, order_id text REFERENCES orders(order_id), order_no text, shop_party_id text REFERENCES parties(party_id),
  description text, qty numeric(16,6), unit text, image text, status text, comment text, item_id text REFERENCES items(item_id),
  decided_by text REFERENCES users(user_id), decided_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz
);

CREATE TABLE vehicles (
  plate text PRIMARY KEY, model text, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  last_lat numeric(9,6), last_lng numeric(9,6), last_at timestamptz, last_by text REFERENCES users(user_id)
);
CREATE TABLE vehicle_logs (
  log_id text PRIMARY KEY, plate text NOT NULL REFERENCES vehicles(plate), kind text NOT NULL, at timestamptz NOT NULL,
  by text REFERENCES users(user_id), odometer numeric(10,0), data jsonb, photos text[] NOT NULL DEFAULT '{}',
  status text, closed_at timestamptz, closed_by text REFERENCES users(user_id), note text, client_id text UNIQUE
);

CREATE TABLE trips (
  trip_id text PRIMARY KEY, driver_id text REFERENCES users(user_id), status text NOT NULL, note text, vehicle text, temp numeric(5,1),
  client_id text UNIQUE, created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(),
  departed_at timestamptz, departed_by text REFERENCES users(user_id), updated_at timestamptz
);
CREATE TABLE trip_stops (
  trip_id text NOT NULL REFERENCES trips(trip_id), order_id text NOT NULL REFERENCES orders(order_id), seq integer,
  loaded_at timestamptz, loaded_by text REFERENCES users(user_id), delivered_at timestamptz, delivered_by text REFERENCES users(user_id),
  PRIMARY KEY (trip_id, order_id)
);
CREATE TABLE dispatch_reviews (date date PRIMARY KEY, ok boolean, note text, by text REFERENCES users(user_id), at timestamptz);

CREATE TABLE invoices (
  invoice_id text PRIMARY KEY, invoice_no text UNIQUE, order_id text REFERENCES orders(order_id), order_no text,
  shop_party_id text REFERENCES parties(party_id), date date NOT NULL, total_final numeric(14,2), total_store numeric(14,2), total numeric(14,2),
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE invoice_items (
  invoice_id text NOT NULL REFERENCES invoices(invoice_id), line_no integer NOT NULL, item_id text REFERENCES items(item_id), section text,
  qty numeric(16,6), unit text, price numeric(14,4), amount numeric(14,2), description text, PRIMARY KEY (invoice_id, line_no)
);

CREATE TABLE returns (                       -- goods back from the shops, in quarantine until decided
  return_id text PRIMARY KEY, date date NOT NULL, shop_party_id text REFERENCES parties(party_id), order_id text, order_no text, line_no integer,
  item_id text REFERENCES items(item_id), qty numeric(16,6), unit text, reason text, note text, source text, dest text, status text NOT NULL,
  decision text, decision_note text, decided_by text REFERENCES users(user_id), decided_at timestamptz,
  movement_id text REFERENCES movements(movement_id), received_qty numeric(16,6), received_by text REFERENCES users(user_id),
  received_at timestamptz, store_note text, client_id text UNIQUE,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE disposals (                     -- expired stock the storekeeper asks to throw away; distribution approves
  disposal_id text PRIMARY KEY, item_id text REFERENCES items(item_id), expiry date, qty numeric(16,6), unit text, note text,
  status text NOT NULL DEFAULT 'pending', requested_by text REFERENCES users(user_id), requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by text REFERENCES users(user_id), decided_at timestamptz, decision_note text,
  movement_id text REFERENCES movements(movement_id), client_id text UNIQUE
);

-- ---------- the shops' cash and sales ---------------------------------------------------------------

CREATE TABLE shifts (
  shift_id text PRIMARY KEY, user_id text REFERENCES users(user_id), shop_party_id text REFERENCES parties(party_id),
  opened_at timestamptz NOT NULL, closed_at timestamptz, amount numeric(14,2), note text, closed_by text REFERENCES users(user_id),
  received_amount numeric(14,2), received_by text REFERENCES users(user_id), received_at timestamptz, received_note text, received_action text,
  client_id text UNIQUE
);
CREATE TABLE daily_sales (                   -- the shop's daily sales sheet (cash from the shifts + the channels)
  day_id text PRIMARY KEY, date date NOT NULL, shop_party_id text NOT NULL REFERENCES parties(party_id),
  cash numeric(14,2), channels jsonb, total numeric(14,2), note text, status text NOT NULL, return_note text, client_id text UNIQUE,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), submitted_at timestamptz,
  decided_by text REFERENCES users(user_id), decided_at timestamptz, updated_at timestamptz,
  mgr_note text, mgr_note_by text REFERENCES users(user_id), mgr_note_at timestamptz,
  UNIQUE (shop_party_id, date)
);

-- ---------- customers' orders from their phones ------------------------------------------------------

CREATE TABLE online_orders (
  no text PRIMARY KEY, token_hash text NOT NULL, alt_hashes text[] NOT NULL DEFAULT '{}', client_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), from_shop text, shop text REFERENCES parties(party_id),
  name text, phone text, address text, map text, date date, time text, note text,
  lines jsonb NOT NULL, fees jsonb, goods numeric(14,2), fee_total numeric(14,2), deposit numeric(14,2), trays integer, total numeric(14,2),
  pay text, status text NOT NULL, reason text, terms_at timestamptz, called_at timestamptz, called_by text REFERENCES users(user_id),
  decided_at timestamptz, decided_by text REFERENCES users(user_id), handed_at timestamptz, handed_by text REFERENCES users(user_id),
  out_at timestamptz, driver text REFERENCES users(user_id), delivered_at timestamptz, cancelled_at timestamptz, alert_at timestamptz,
  pay_shop text, paid_at timestamptz, paid_by text REFERENCES users(user_id), paid_shop text, paid_shift text,
  cash_given_at timestamptz, cash_received_at timestamptz, cash_received_by text REFERENCES users(user_id), cash_shift text,
  trays_back integer, deposit_back numeric(14,2), tray_log jsonb, trays_kept_at timestamptz,
  push_token text, push_lang text
);
CREATE INDEX online_orders_status_idx ON online_orders (status, date);

-- ---------- human resources (requests and penalties) ---------------------------------------------------

CREATE TABLE hr_requests (
  request_id text PRIMARY KEY,               -- HR00001…
  kind text NOT NULL CHECK (kind IN ('leave', 'doc', 'advance')), type text NOT NULL,
  user_id text NOT NULL REFERENCES users(user_id),
  employee_id uuid REFERENCES public.employees(id),      -- MyFiles (by the QID kept on the request)
  emp_qid text, dept_id text REFERENCES parties(party_id),
  date_from date, date_to date, days integer, amount numeric(14,2), reason text, addressed_to text,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'ready', 'rejected', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(), head_seen_at timestamptz, head_seen_by text REFERENCES users(user_id),
  decided_at timestamptz, decided_by text REFERENCES users(user_id), decision_note text, user_seen_at timestamptz, client_id text UNIQUE
);
CREATE INDEX hr_requests_user_idx ON hr_requests (user_id, created_at);
CREATE INDEX hr_requests_status_idx ON hr_requests (status);

CREATE TABLE hr_penalties (
  penalty_id text PRIMARY KEY,               -- PN00001…
  user_id text NOT NULL REFERENCES users(user_id),
  employee_id uuid REFERENCES public.employees(id),
  emp_qid text, dept_id text REFERENCES parties(party_id),
  date date NOT NULL, category text, reason text NOT NULL, amount numeric(14,2) NOT NULL CHECK (amount > 0), photos text[] NOT NULL DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('proposed', 'issued', 'objected', 'kept', 'cancelled', 'dismissed')),
  proposed_by text REFERENCES users(user_id), proposed_at timestamptz, issued_by text REFERENCES users(user_id), issued_at timestamptz,
  ack_at timestamptz, objection text, objected_at timestamptz,
  decided_by text REFERENCES users(user_id), decided_at timestamptz, decision_note text, client_id text UNIQUE
);
CREATE INDEX hr_penalties_user_idx ON hr_penalties (user_id, issued_at);

-- ---------- maintenance -------------------------------------------------------------------------------
-- A place is a party (a shop or a department) or a store ('ST:DRY'), so it stays text.
CREATE TABLE maint_assets (
  asset_id text PRIMARY KEY, place text NOT NULL, name text NOT NULL, active boolean NOT NULL DEFAULT true,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE maint_tickets (
  ticket_id text PRIMARY KEY, place text NOT NULL, asset_id text REFERENCES maint_assets(asset_id), asset_text text,
  fault text NOT NULL, description text NOT NULL, photos text, stops_work boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('new','open','done','closed')), urgency text CHECK (urgency IN ('','urgent','important','normal')),
  reply_kind text, reply_text text, visit_date date, result text, result_note text,
  reporter text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), received_at timestamptz, replied_at timestamptz,
  done_at timestamptz, confirmed text, confirmed_at timestamptz, confirm_note text, closed_at timestamptz, closed_reason text,
  reopened integer NOT NULL DEFAULT 0, updated_at timestamptz, client_id text UNIQUE
);
CREATE INDEX maint_tickets_place_idx ON maint_tickets (place, created_at);
CREATE TABLE maint_money (
  req_id text PRIMARY KEY, ticket_id text NOT NULL REFERENCES maint_tickets(ticket_id), amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL, status text NOT NULL CHECK (status IN ('pending','approved','rejected','paid')),
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(),
  decided_by text REFERENCES users(user_id), decided_at timestamptz, paid_at timestamptz, note text
);
CREATE TABLE maint_expenses (
  exp_id text PRIMARY KEY, ticket_id text NOT NULL REFERENCES maint_tickets(ticket_id), item text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0), supplier text, photos text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now(), client_id text UNIQUE
);

-- ---------- files and the audit ---------------------------------------------------------------------

-- Photos: today cut in parts inside a sheet; on PostgreSQL they move to Google Drive like MyFiles' files
-- (public.app_files), and only the reference stays here. Until then, the bytes in one row.
CREATE TABLE photos (
  photo_id text PRIMARY KEY, owner_id text, data text, drive_file_id text,
  created_by text REFERENCES users(user_id), created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit (                         -- append-only
  audit_id text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), user_id text, action text NOT NULL,
  entity text, entity_id text, before jsonb, after jsonb
);
CREATE INDEX audit_entity_idx ON audit (entity, entity_id);
CREATE INDEX audit_at_idx ON audit (at);
-- no update or delete on the audit
CREATE OR REPLACE FUNCTION audit_no_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit is append-only'; END $$;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION audit_no_change();

-- ---------- the numbers (same formats as today) -----------------------------------------------------
-- MORO's counters (Settings.seq_*) become sequences, started after the highest number migrated.
CREATE SEQUENCE seq_movement; CREATE SEQUENCE seq_request; CREATE SEQUENCE seq_hr; CREATE SEQUENCE seq_penalty;
CREATE SEQUENCE seq_order; CREATE SEQUENCE seq_trip; CREATE SEQUENCE seq_invoice; CREATE SEQUENCE seq_return;
CREATE SEQUENCE seq_photo; CREATE SEQUENCE seq_vlog; CREATE SEQUENCE seq_payment; CREATE SEQUENCE seq_audit;
CREATE SEQUENCE seq_maint; CREATE SEQUENCE seq_maint_money; CREATE SEQUENCE seq_maint_exp; CREATE SEQUENCE seq_maint_asset;
