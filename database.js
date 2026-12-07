const Database = require('better-sqlite3');

const db = new Database('split-expenses.db');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "groups" (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS group_members (
    group_id INTEGER NOT NULL REFERENCES "groups"(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    PRIMARY KEY (group_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL REFERENCES "groups"(id),
    paid_by INTEGER NOT NULL REFERENCES users(id),
    amount_cents INTEGER NOT NULL,
    description TEXT,
    date TEXT NOT NULL,
    receipt_image BLOB,
    receipt_type TEXT
  );

  CREATE TABLE IF NOT EXISTS expense_shares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_id INTEGER NOT NULL REFERENCES expenses(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    amount_cents INTEGER NOT NULL,
    is_settled INTEGER NOT NULL DEFAULT 0
  );
`);

// Migration: older databases still have the removed "category" column in
// the expenses table. Drop it once, so saving expenses keeps working.
const expenseColumns = db.prepare('PRAGMA table_info(expenses)').all();
if (expenseColumns.some((column) => column.name === 'category')) {
  db.exec('ALTER TABLE expenses DROP COLUMN category');
}

// Migration: older databases have no receipt photo columns in expenses.
const expenseColumnsNow = db.prepare('PRAGMA table_info(expenses)').all();
if (!expenseColumnsNow.some((column) => column.name === 'receipt_image')) {
  db.exec('ALTER TABLE expenses ADD COLUMN receipt_image BLOB');
  db.exec('ALTER TABLE expenses ADD COLUMN receipt_type TEXT');
}

// Migration: older databases have no "created_by" column in groups.
// Add it and make the first member of each existing group its admin.
const groupColumns = db.prepare('PRAGMA table_info("groups")').all();
if (!groupColumns.some((column) => column.name === 'created_by')) {
  db.exec('ALTER TABLE "groups" ADD COLUMN created_by INTEGER REFERENCES users(id)');
  db.exec(`
    UPDATE "groups"
       SET created_by = (SELECT user_id FROM group_members
                          WHERE group_id = "groups".id
                          ORDER BY rowid LIMIT 1)
     WHERE created_by IS NULL
  `);
}

module.exports = db;