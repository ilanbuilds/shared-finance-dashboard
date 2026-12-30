-- The database's tables. Safe to run repeatedly.
-- Columns ending in _enc are encrypted and unreadable without DATA_KEY.

CREATE TABLE IF NOT EXISTS categories (
    category TEXT PRIMARY KEY,
    kind     TEXT NOT NULL CHECK (kind IN ('income', 'expense', 'transfer', 'by_sign'))
);

CREATE TABLE IF NOT EXISTS accounts (
    account_id      TEXT PRIMARY KEY,
    owner           TEXT NOT NULL,
    name_enc        TEXT NOT NULL,
    institution_enc TEXT NOT NULL,
    kind            TEXT NOT NULL
                    CHECK (kind IN ('checking', 'savings', 'credit card', 'investment', 'loan')),
    feed_key        TEXT UNIQUE,       -- matches this account to its bank feed
    last_success_at TIMESTAMPTZ,
    last_error      TEXT,              -- short reason only, never bank details
    active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id    TEXT PRIMARY KEY,
    account_id        TEXT NOT NULL REFERENCES accounts,
    posted_on         DATE NOT NULL,
    amount_enc        TEXT NOT NULL,   -- whole cents; negative means money out
    description_enc   TEXT NOT NULL,
    merchant_key      TEXT NOT NULL,   -- same merchant, same key; not readable
    category          TEXT NOT NULL REFERENCES categories,  -- from the built-in rules
    category_override TEXT REFERENCES categories,           -- a fix to this one only
    internal_transfer BOOLEAN NOT NULL DEFAULT FALSE,       -- between your own accounts
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transactions_by_date ON transactions (posted_on);
CREATE INDEX IF NOT EXISTS transactions_by_merchant ON transactions (merchant_key);

-- Added for the weekly update
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS feed_from DATE;            -- ignore feed data before this
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS transfer_unclear BOOLEAN NOT NULL DEFAULT FALSE;

-- Category fixes that apply to a merchant from now on
CREATE TABLE IF NOT EXISTS merchant_fixes (
    merchant_key TEXT PRIMARY KEY,
    category     TEXT NOT NULL REFERENCES categories,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One balance per account per day, which builds the net worth history
CREATE TABLE IF NOT EXISTS balances (
    account_id  TEXT NOT NULL REFERENCES accounts,
    as_of       DATE NOT NULL,
    balance_enc TEXT NOT NULL,
    PRIMARY KEY (account_id, as_of)
);

-- Assets and debts typed in by hand
CREATE TABLE IF NOT EXISTS manual_items (
    item_id     TEXT PRIMARY KEY,
    owner       TEXT,                  -- empty means you own it together
    name_enc    TEXT NOT NULL,
    kind        TEXT NOT NULL
                CHECK (kind IN ('cash', 'investment', 'property', 'vehicle', 'loan', 'other')),
    is_debt     BOOLEAN NOT NULL,
    archived_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS manual_values (
    item_id   TEXT NOT NULL REFERENCES manual_items,
    as_of     DATE NOT NULL,
    value_enc TEXT NOT NULL,
    PRIMARY KEY (item_id, as_of)
);

-- What each weekly update did
CREATE TABLE IF NOT EXISTS sync_runs (
    run_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    status      TEXT NOT NULL DEFAULT 'running'
                CHECK (status IN ('running', 'success', 'partial', 'failed')),
    added       INTEGER NOT NULL DEFAULT 0,
    updated     INTEGER NOT NULL DEFAULT 0
);

-- Why an update failed, as codes from problems.json
ALTER TABLE sync_runs ADD COLUMN IF NOT EXISTS problems TEXT[] NOT NULL DEFAULT '{}';

-- What needs attention right now. Used by the site and by check_services.py.
CREATE OR REPLACE FUNCTION current_problems(limit_mb INTEGER) RETURNS TABLE (code TEXT)
LANGUAGE sql STABLE AS $$
    WITH latest AS (SELECT * FROM sync_runs ORDER BY run_id DESC LIMIT 1),
         size AS (SELECT pg_database_size(current_database()) / 1048576.0 / limit_mb AS used)
    SELECT 'database.storage' FROM size WHERE used >= 1
    UNION SELECT 'database.storage_soon' FROM size WHERE used >= 0.8 AND used < 1
    UNION SELECT unnest(problems) FROM latest
    UNION SELECT 'update.stopped' FROM latest
          WHERE status = 'running' AND started_at < now() - INTERVAL '30 minutes'
    UNION SELECT 'update.missed'
          WHERE EXISTS (SELECT 1 FROM accounts WHERE active AND feed_key IS NOT NULL)
            AND NOT EXISTS (SELECT 1 FROM sync_runs WHERE started_at > now() - INTERVAL '10 days')
$$;

-- Monthly budgets. The ID is made from the owner and category, so there can
-- only be one for each. An empty owner means it's shared.
CREATE TABLE IF NOT EXISTS budgets (
    budget_id  TEXT PRIMARY KEY,
    owner      TEXT,
    category   TEXT NOT NULL REFERENCES categories,
    amount_enc TEXT NOT NULL
);

-- Bills are found in the transactions. This marks a wrong guess.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS not_a_bill BOOLEAN NOT NULL DEFAULT FALSE;

-- Bills typed in by hand, such as ones paid with cash
CREATE TABLE IF NOT EXISTS manual_bills (
    bill_id      TEXT PRIMARY KEY,
    owner        TEXT,
    name_enc     TEXT NOT NULL,
    amount_enc   TEXT NOT NULL,
    due_day      INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    subscription BOOLEAN NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
