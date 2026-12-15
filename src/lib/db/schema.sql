-- =====================================================================
-- Metro Shoes e-commerce platform – SQLite schema
--
-- Conventions
--   * All money is stored as INTEGER minor units (paisa for PKR, pence for
--     GBP) so that rounding is explicit and never hidden by floating point.
--   * Catalogue prices are always PKR (the base currency, Annexe A4).
--   * Percentages are stored as basis points (1% = 100 bp).
--   * Exchange rates are stored as PKR per £1 multiplied by 10,000 (rate4).
--   * Timestamps are ISO-8601 UTC strings.
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- Configuration (Annexe A: "for assessment purposes" values are settings)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,              -- JSON encoded
  description TEXT,
  updated_at  TEXT NOT NULL,
  updated_by  TEXT
);

CREATE TABLE IF NOT EXISTS size_guide (
  id         INTEGER PRIMARY KEY,
  uk_size    REAL NOT NULL UNIQUE CHECK (uk_size BETWEEN 1 AND 12),
  eu_size    REAL NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- People: staff and customers (A2, A14)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS staff (
  id              INTEGER PRIMARY KEY,
  full_name       TEXT NOT NULL,
  email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('ORDER_HANDLER','WAREHOUSE','ADMIN')),
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,
  created_at      TEXT NOT NULL,
  last_login_at   TEXT
);

CREATE TABLE IF NOT EXISTS customers (
  id                INTEGER PRIMARY KEY,
  full_name         TEXT NOT NULL,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  mobile            TEXT NOT NULL,
  password_hash     TEXT NOT NULL,
  region            TEXT NOT NULL CHECK (region IN ('PK','UK')),
  email_verified_at TEXT,
  failed_attempts   INTEGER NOT NULL DEFAULT 0,
  locked_until      TEXT,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  marketing_opt_in  INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL,
  last_login_at     TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,           -- SHA-256 of the cookie token
  user_type  TEXT NOT NULL CHECK (user_type IN ('customer','staff')),
  user_id    INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_type, user_id);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash  TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('VERIFY_EMAIL','RESET_PASSWORD')),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

CREATE TABLE IF NOT EXISTS addresses (
  id             INTEGER PRIMARY KEY,
  customer_id    INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label          TEXT NOT NULL DEFAULT 'Home',
  recipient_name TEXT NOT NULL,
  mobile         TEXT NOT NULL,
  line1          TEXT NOT NULL,
  line2          TEXT,
  city           TEXT NOT NULL,
  province       TEXT,                    -- required for PK (enforced in validation)
  postcode       TEXT,                    -- required for UK (enforced in validation)
  country        TEXT NOT NULL CHECK (country IN ('PK','UK')),
  is_default     INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  created_at     TEXT NOT NULL,
  CHECK (country <> 'PK' OR (province IS NOT NULL AND length(province) > 0)),
  CHECK (country <> 'UK' OR (postcode IS NOT NULL AND length(postcode) > 0))
);
CREATE INDEX IF NOT EXISTS idx_addresses_customer ON addresses(customer_id);

-- ---------------------------------------------------------------------
-- Catalogue (A1)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY,
  parent_id   INTEGER REFERENCES categories(id) ON DELETE RESTRICT,
  slug        TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  image       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  UNIQUE (parent_id, slug)
);

CREATE TABLE IF NOT EXISTS products (
  id                   INTEGER PRIMARY KEY,
  code                 TEXT NOT NULL UNIQUE,
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL,
  category_id          INTEGER NOT NULL REFERENCES categories(id),
  subcategory_id       INTEGER NOT NULL REFERENCES categories(id),
  description          TEXT NOT NULL,
  details              TEXT,                 -- newline separated bullet points
  colour_family        TEXT,                 -- used by recommendations (A15)
  price_pkr_minor      INTEGER NOT NULL CHECK (price_pkr_minor > 0),
  sale_price_pkr_minor INTEGER CHECK (sale_price_pkr_minor IS NULL OR
                                      (sale_price_pkr_minor > 0 AND sale_price_pkr_minor < price_pkr_minor)),
  status               TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','HIDDEN','DISCONTINUED')),
  size_type            TEXT NOT NULL DEFAULT 'NONE' CHECK (size_type IN ('SHOE','BELT','NONE')),
  is_new_arrival       INTEGER NOT NULL DEFAULT 0,
  is_featured          INTEGER NOT NULL DEFAULT 0,
  collection           TEXT,                 -- e.g. 'Winter Edit', 'Bridal Atelier'
  is_pierced_jewellery INTEGER NOT NULL DEFAULT 0, -- hygiene rule (A13)
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id, subcategory_id, status);

CREATE TABLE IF NOT EXISTS product_images (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  alt        TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_variants (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku        TEXT NOT NULL UNIQUE,
  colour     TEXT NOT NULL,
  colour_hex TEXT,
  size_label TEXT,                 -- 'UK 5', 'UK 5.5', 'M' or NULL
  uk_size    REAL,                 -- shoes only
  material   TEXT,                 -- handbags (A1 variant attribute)
  status     TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISCONTINUED')),
  UNIQUE (product_id, colour, size_label, material)
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);

-- ---------------------------------------------------------------------
-- Live stock (A12): exactly ONE stock record per variant, shared by the
-- website and the store POS. available = on_hand - reserved.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory (
  variant_id     INTEGER PRIMARY KEY REFERENCES product_variants(id) ON DELETE CASCADE,
  stock_on_hand  INTEGER NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  updated_at     TEXT NOT NULL,
  CHECK (stock_reserved <= stock_on_hand)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id              INTEGER PRIMARY KEY,
  variant_id      INTEGER NOT NULL REFERENCES product_variants(id),
  movement_type   TEXT NOT NULL CHECK (movement_type IN (
                    'ORDER_PLACED','ORDER_CONFIRMED','ORDER_AMENDED','CANCELLED_BEFORE_CONFIRMATION',
                    'CANCELLED_AFTER_CONFIRMATION','RETURNED_TO_SENDER','RETURN_RESTOCKED',
                    'POS_SALE','SUPPLIER_DELIVERY','MANUAL_ADJUSTMENT','INITIAL_STOCK')),
  on_hand_change  INTEGER NOT NULL,
  reserved_change INTEGER NOT NULL,
  on_hand_after   INTEGER NOT NULL,
  reserved_after  INTEGER NOT NULL,
  reason          TEXT NOT NULL,
  order_id        INTEGER REFERENCES orders(id),
  order_number    TEXT,
  actor_type      TEXT NOT NULL CHECK (actor_type IN ('STAFF','CUSTOMER','SYSTEM')),
  actor_id        INTEGER,
  actor_label     TEXT NOT NULL,
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_movements_variant ON stock_movements(variant_id, created_at);

-- ---------------------------------------------------------------------
-- Cart and wishlist (A3)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS carts (
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  guest_token TEXT UNIQUE,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  CHECK (customer_id IS NOT NULL OR guest_token IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS cart_items (
  id                    INTEGER PRIMARY KEY,
  cart_id               INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id            INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity              INTEGER NOT NULL CHECK (quantity >= 1),
  price_seen_pkr_minor  INTEGER NOT NULL,     -- to detect price changes (A3)
  added_at              TEXT NOT NULL,
  UNIQUE (cart_id, variant_id)
);

CREATE TABLE IF NOT EXISTS cart_snapshots (     -- failure cache (general requirements)
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER,
  guest_token TEXT,
  payload     TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  restored_at TEXT
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  added_at    TEXT NOT NULL,
  PRIMARY KEY (customer_id, product_id)
);

-- ---------------------------------------------------------------------
-- Currency (A4)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS exchange_rates (
  id         INTEGER PRIMARY KEY,
  rate4      INTEGER NOT NULL CHECK (rate4 > 0),     -- PKR per £1 × 10,000
  source     TEXT NOT NULL,                          -- e.g. 'LIVE: open.er-api.com'
  kind       TEXT NOT NULL CHECK (kind IN ('LIVE','MANUAL','DEMO')),
  fetched_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS checkout_locks (
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  rate_id     INTEGER NOT NULL REFERENCES exchange_rates(id),
  rate4       INTEGER NOT NULL,
  locked_at   TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

-- ---------------------------------------------------------------------
-- Promotions (A6)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS promo_codes (
  id                  INTEGER PRIMARY KEY,
  code                TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description         TEXT,
  discount_type       TEXT NOT NULL CHECK (discount_type IN ('PERCENT','FIXED')),
  value               INTEGER NOT NULL CHECK (value > 0),   -- bp for PERCENT, PKR minor for FIXED
  starts_at           TEXT NOT NULL,
  ends_at             TEXT NOT NULL,
  min_spend_pkr_minor INTEGER,
  total_usage_limit   INTEGER,
  per_customer_limit  INTEGER,
  is_active           INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT NOT NULL,
  CHECK (discount_type <> 'PERCENT' OR value <= 10000),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS promo_redemptions (
  id          INTEGER PRIMARY KEY,
  promo_id    INTEGER NOT NULL REFERENCES promo_codes(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_id    INTEGER NOT NULL REFERENCES orders(id),
  created_at  TEXT NOT NULL,
  voided_at   TEXT,              -- set when the order is cancelled
  UNIQUE (order_id)
);

-- ---------------------------------------------------------------------
-- Orders (A5, A7–A11)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_number_sequence (
  order_date TEXT PRIMARY KEY,   -- YYYYMMDD
  last_value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id                    INTEGER PRIMARY KEY,
  order_number          TEXT NOT NULL UNIQUE CHECK (order_number GLOB 'MS-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
  customer_id           INTEGER NOT NULL REFERENCES customers(id),
  status                TEXT NOT NULL CHECK (status IN (
                          'AWAITING_CONFIRMATION','CONFIRMED','PICKING_PACKING','DISPATCHED',
                          'OUT_FOR_DELIVERY','DELIVERED','NOT_DELIVERED','RETURNED_TO_SENDER',
                          'CANCELLED','RETURN_REQUESTED','RETURN_RECEIVED','REFUNDED')),
  country               TEXT NOT NULL CHECK (country IN ('PK','UK')),
  currency              TEXT NOT NULL CHECK (currency IN ('PKR','GBP')),
  exchange_rate4        INTEGER,               -- locked rate (GBP orders)
  exchange_rate_id      INTEGER REFERENCES exchange_rates(id),
  margin_bp             INTEGER,
  -- delivery address snapshot
  recipient_name        TEXT NOT NULL,
  mobile                TEXT NOT NULL,
  line1                 TEXT NOT NULL,
  line2                 TEXT,
  city                  TEXT NOT NULL,
  province              TEXT,
  postcode              TEXT,
  -- payment
  payment_method        TEXT NOT NULL CHECK (payment_method IN ('CARD','COD','BANK_TRANSFER')),
  payment_status        TEXT NOT NULL CHECK (payment_status IN (
                          'PENDING','PAID','REFUNDED','PARTIALLY_REFUNDED','FAILED','VOID')),
  -- money (order currency, minor units)
  full_price_total      INTEGER NOT NULL,
  sale_total            INTEGER NOT NULL,
  bundle_discount       INTEGER NOT NULL DEFAULT 0,
  loyalty_tier          TEXT NOT NULL,
  loyalty_bp            INTEGER NOT NULL DEFAULT 0,
  loyalty_discount      INTEGER NOT NULL DEFAULT 0,
  promo_code_id         INTEGER REFERENCES promo_codes(id),
  promo_code            TEXT,
  promo_discount        INTEGER NOT NULL DEFAULT 0,
  discount_cap_applied  INTEGER NOT NULL DEFAULT 0,
  goods_total           INTEGER NOT NULL,
  delivery_fee          INTEGER NOT NULL,
  cod_fee               INTEGER NOT NULL DEFAULT 0,
  order_total           INTEGER NOT NULL,
  tax_label             TEXT NOT NULL,
  tax_rate_bp           INTEGER NOT NULL,
  tax_included          INTEGER NOT NULL,
  goods_total_pkr_equiv INTEGER NOT NULL,       -- loyalty spend in PKR (A6)
  refunded_total        INTEGER NOT NULL DEFAULT 0,
  -- workflow
  confirmation_deadline TEXT NOT NULL,
  payment_deadline      TEXT,
  contact_attempts      INTEGER NOT NULL DEFAULT 0,
  courier               TEXT,
  tracking_number       TEXT,
  failed_deliveries     INTEGER NOT NULL DEFAULT 0,
  delivered_at          TEXT,
  cash_collected        INTEGER,
  cancel_reason         TEXT,
  customer_note         TEXT,
  placed_at             TEXT NOT NULL,
  confirmed_at          TEXT,
  status_changed_at     TEXT NOT NULL,
  CHECK (goods_total >= 0 AND order_total >= goods_total)
);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, placed_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, placed_at);

CREATE TABLE IF NOT EXISTS order_items (
  id              INTEGER PRIMARY KEY,
  order_id        INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id      INTEGER NOT NULL REFERENCES product_variants(id),
  product_id      INTEGER NOT NULL REFERENCES products(id),
  product_name    TEXT NOT NULL,
  sku             TEXT NOT NULL,
  colour          TEXT NOT NULL,
  size_label      TEXT,
  category_slug   TEXT NOT NULL,
  image           TEXT,
  quantity        INTEGER NOT NULL CHECK (quantity BETWEEN 0 AND 5),
  unit_price      INTEGER NOT NULL,       -- order currency
  unit_price_pkr  INTEGER NOT NULL,       -- price used, base currency
  regular_price_pkr INTEGER NOT NULL,     -- catalogue price at the time (sale detection on re-pricing)
  is_sale         INTEGER NOT NULL CHECK (is_sale IN (0,1)),
  line_total      INTEGER NOT NULL,
  line_discount   INTEGER NOT NULL DEFAULT 0, -- share of bundle/loyalty/promo
  picked          INTEGER NOT NULL DEFAULT 0 CHECK (picked IN (0,1)),
  returned_qty    INTEGER NOT NULL DEFAULT 0,
  is_returnable   INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_status_history (
  id          INTEGER PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  actor_type  TEXT NOT NULL CHECK (actor_type IN ('STAFF','CUSTOMER','SYSTEM')),
  actor_id    INTEGER,
  actor_label TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id, created_at);

CREATE TABLE IF NOT EXISTS contact_attempts (
  id         INTEGER PRIMARY KEY,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  staff_id   INTEGER NOT NULL REFERENCES staff(id),
  method     TEXT NOT NULL CHECK (method IN ('PHONE','EMAIL','SMS')),
  outcome    TEXT NOT NULL CHECK (outcome IN ('CONFIRMED','AMENDED','CANCELLED_BY_CUSTOMER','NO_RESPONSE')),
  notes      TEXT,
  contacted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('CHARGE','REFUND','COD_COLLECTION','BANK_TRANSFER_RECEIVED','STORE_CREDIT')),
  method        TEXT NOT NULL,
  gateway       TEXT,
  gateway_token TEXT,                       -- never a card number (A9)
  card_brand    TEXT,
  card_last4    TEXT CHECK (card_last4 IS NULL OR length(card_last4) = 4),
  amount        INTEGER NOT NULL,
  currency      TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('SUCCEEDED','FAILED','PENDING')),
  is_simulated  INTEGER NOT NULL DEFAULT 1,
  reference     TEXT,
  recorded_by   TEXT,
  created_at    TEXT NOT NULL
);

-- ---------------------------------------------------------------------
-- Returns and refunds (A13)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS returns (
  id              INTEGER PRIMARY KEY,
  order_id        INTEGER NOT NULL REFERENCES orders(id),
  customer_id     INTEGER NOT NULL REFERENCES customers(id),
  status          TEXT NOT NULL CHECK (status IN ('REQUESTED','REJECTED','RECEIVED','REFUNDED')),
  reason_code     TEXT NOT NULL CHECK (reason_code IN ('CHANGED_MIND','WRONG_SIZE','NOT_AS_DESCRIBED','FAULTY','INCORRECT_ITEM')),
  reason_text     TEXT NOT NULL,
  sale_item_preference TEXT CHECK (sale_item_preference IS NULL OR sale_item_preference IN ('EXCHANGE','STORE_CREDIT')),
  requested_at    TEXT NOT NULL,
  received_at     TEXT,
  received_by     TEXT,
  refund_original INTEGER NOT NULL DEFAULT 0,
  refund_store_credit INTEGER NOT NULL DEFAULT 0,
  refund_delivery INTEGER NOT NULL DEFAULT 0,
  refunded_at     TEXT,
  staff_notes     TEXT
);

CREATE TABLE IF NOT EXISTS return_items (
  id            INTEGER PRIMARY KEY,
  return_id     INTEGER NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  quantity      INTEGER NOT NULL CHECK (quantity >= 1),
  condition     TEXT CHECK (condition IS NULL OR condition IN ('RESELLABLE','DAMAGED','WORN','FAULTY')),
  restocked     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS store_credit_ledger (
  id          INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  currency    TEXT NOT NULL CHECK (currency IN ('PKR','GBP')),
  amount      INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  return_id   INTEGER REFERENCES returns(id),
  created_at  TEXT NOT NULL
);

-- ---------------------------------------------------------------------
-- Suppliers and store POS (A12 stock events)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS suppliers (
  id      INTEGER PRIMARY KEY,
  name    TEXT NOT NULL UNIQUE,
  contact TEXT
);

CREATE TABLE IF NOT EXISTS supplier_deliveries (
  id          INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  reference   TEXT NOT NULL,
  received_by TEXT NOT NULL,
  received_at TEXT NOT NULL,
  notes       TEXT
);

CREATE TABLE IF NOT EXISTS supplier_delivery_items (
  id          INTEGER PRIMARY KEY,
  delivery_id INTEGER NOT NULL REFERENCES supplier_deliveries(id) ON DELETE CASCADE,
  variant_id  INTEGER NOT NULL REFERENCES product_variants(id),
  quantity    INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS pos_sales (
  id         INTEGER PRIMARY KEY,
  store_name TEXT NOT NULL,
  staff_label TEXT NOT NULL,
  total_pkr  INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pos_sale_items (
  id          INTEGER PRIMARY KEY,
  pos_sale_id INTEGER NOT NULL REFERENCES pos_sales(id) ON DELETE CASCADE,
  variant_id  INTEGER NOT NULL REFERENCES product_variants(id),
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_pkr INTEGER NOT NULL
);

-- ---------------------------------------------------------------------
-- Notifications, alerts, logs
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id             INTEGER PRIMARY KEY,
  customer_id    INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  channel        TEXT NOT NULL CHECK (channel IN ('EMAIL','SMS')),
  recipient      TEXT NOT NULL,
  subject        TEXT NOT NULL,
  body           TEXT NOT NULL,
  order_id       INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  delivery_mode  TEXT NOT NULL DEFAULT 'SIMULATED',
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_customer ON notifications(customer_id, created_at);

CREATE TABLE IF NOT EXISTS staff_alerts (
  id         INTEGER PRIMARY KEY,
  type       TEXT NOT NULL CHECK (type IN ('NEW_ORDER','LOW_STOCK','AUTO_CANCELLED','PAYMENT','RETURN','SYSTEM_ERROR')),
  message    TEXT NOT NULL,
  order_id   INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  variant_id INTEGER REFERENCES product_variants(id) ON DELETE CASCADE,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS diagnostic_logs (
  id         INTEGER PRIMARY KEY,
  reference  TEXT NOT NULL UNIQUE,
  level      TEXT NOT NULL CHECK (level IN ('ERROR','WARN','INFO')),
  source     TEXT NOT NULL,           -- 'server-action', 'route', 'client', 'job' …
  message    TEXT NOT NULL,
  stack      TEXT,
  context    TEXT,                    -- JSON
  user_type  TEXT,
  user_id    INTEGER,
  path       TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  details    TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_runs (
  name        TEXT PRIMARY KEY,
  last_run_at TEXT NOT NULL,
  last_result TEXT
);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  email      TEXT PRIMARY KEY COLLATE NOCASE,
  region     TEXT,
  created_at TEXT NOT NULL
);
