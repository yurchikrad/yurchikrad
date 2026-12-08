// Хранилище на встроенном в Node.js SQLite — отдельная база данных не нужна.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS transactions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      type        TEXT    NOT NULL CHECK (type IN ('expense', 'income')),
      amount      INTEGER NOT NULL CHECK (amount > 0), -- в копейках/центах
      category    TEXT    NOT NULL,
      note        TEXT    NOT NULL DEFAULT '',
      date        TEXT    NOT NULL,                     -- YYYY-MM-DD
      member      TEXT    NOT NULL DEFAULT '',
      source      TEXT    NOT NULL DEFAULT 'manual',    -- manual | text | voice | photo
      items       TEXT,                                 -- JSON: позиции из чека
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);
  `);
  return new Store(db);
}

const toRow = (r) => r && {
  id: r.id,
  type: r.type,
  amount: r.amount / 100,
  category: r.category,
  note: r.note,
  date: r.date,
  member: r.member,
  source: r.source,
  items: r.items ? JSON.parse(r.items) : null,
  created_at: r.created_at,
};

class Store {
  constructor(db) {
    this.db = db;
  }

  add(tx) {
    const res = this.db.prepare(
      `INSERT INTO transactions (type, amount, category, note, date, member, source, items)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      tx.type, Math.round(tx.amount * 100), tx.category, tx.note || '', tx.date,
      tx.member || '', tx.source || 'manual', tx.items ? JSON.stringify(tx.items) : null,
    );
    return this.get(Number(res.lastInsertRowid));
  }

  get(id) {
    return toRow(this.db.prepare('SELECT * FROM transactions WHERE id = ?').get(id));
  }

  update(id, tx) {
    const cur = this.get(id);
    if (!cur) return null;
    const next = { ...cur, ...tx };
    this.db.prepare(
      `UPDATE transactions SET type = ?, amount = ?, category = ?, note = ?, date = ?, member = ?
       WHERE id = ?`,
    ).run(next.type, Math.round(next.amount * 100), next.category, next.note || '', next.date, next.member || '', id);
    return this.get(id);
  }

  remove(id) {
    return this.db.prepare('DELETE FROM transactions WHERE id = ?').run(id).changes > 0;
  }

  // month: 'YYYY-MM' или пусто (всё время)
  list(month) {
    const rows = month
      ? this.db.prepare(`SELECT * FROM transactions WHERE substr(date, 1, 7) = ? ORDER BY date DESC, id DESC`).all(month)
      : this.db.prepare('SELECT * FROM transactions ORDER BY date DESC, id DESC').all();
    return rows.map(toRow);
  }

  summary(month) {
    const where = month ? 'WHERE substr(date, 1, 7) = ?' : '';
    const args = month ? [month] : [];
    const totals = this.db.prepare(
      `SELECT type, SUM(amount) AS total FROM transactions ${where} GROUP BY type`,
    ).all(...args);
    const byCategory = this.db.prepare(
      `SELECT type, category, SUM(amount) AS total, COUNT(*) AS count
       FROM transactions ${where} GROUP BY type, category ORDER BY total DESC`,
    ).all(...args);
    const byMember = this.db.prepare(
      `SELECT member, SUM(amount) AS total FROM transactions ${where ? where + " AND type = 'expense'" : "WHERE type = 'expense'"}
       GROUP BY member ORDER BY total DESC`,
    ).all(...args);
    const income = (totals.find((t) => t.type === 'income')?.total || 0) / 100;
    const expense = (totals.find((t) => t.type === 'expense')?.total || 0) / 100;
    return {
      income,
      expense,
      balance: Math.round((income - expense) * 100) / 100,
      byCategory: byCategory.map((c) => ({ ...c, total: c.total / 100 })),
      byMember: byMember.map((m) => ({ member: m.member || '—', total: m.total / 100 })),
    };
  }
}
