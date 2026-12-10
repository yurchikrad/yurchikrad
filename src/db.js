// Хранилище на встроенном в Node.js SQLite — отдельная база данных не нужна.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, DEFAULT_ICONS, DEFAULT_ICON, FALLBACK_CATEGORY,
} from './categories.js';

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
    CREATE TABLE IF NOT EXISTS categories (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      type  TEXT NOT NULL CHECK (type IN ('expense', 'income')),
      name  TEXT NOT NULL,
      icon  TEXT NOT NULL DEFAULT '',
      UNIQUE (type, name)
    );
  `);
  // Новая база (или база старой версии без таблицы категорий) — заполняем стандартными.
  if (!db.prepare('SELECT COUNT(*) AS n FROM categories').get().n) {
    const ins = db.prepare('INSERT INTO categories (type, name, icon) VALUES (?, ?, ?)');
    for (const name of EXPENSE_CATEGORIES) ins.run('expense', name, DEFAULT_ICONS[name] || DEFAULT_ICON);
    for (const name of INCOME_CATEGORIES) ins.run('income', name, DEFAULT_ICONS[name] || DEFAULT_ICON);
  }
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

  // --- категории ---------------------------------------------------------

  // { expense: [{ name, icon }], income: [...] }; «Другое» всегда последней
  categories() {
    const rows = this.db.prepare(
      `SELECT type, name, icon FROM categories ORDER BY name = ?, id`,
    ).all(FALLBACK_CATEGORY);
    const out = { expense: [], income: [] };
    for (const r of rows) out[r.type].push({ name: r.name, icon: r.icon || DEFAULT_ICON });
    return out;
  }

  categoryNames() {
    const c = this.categories();
    return { expense: c.expense.map((x) => x.name), income: c.income.map((x) => x.name) };
  }

  addCategory(type, name, icon) {
    const exists = this.db.prepare(
      'SELECT 1 FROM categories WHERE type = ? AND lower(name) = lower(?)',
    ).get(type, name);
    if (exists) return null;
    this.db.prepare('INSERT INTO categories (type, name, icon) VALUES (?, ?, ?)').run(type, name, icon || DEFAULT_ICON);
    return { type, name, icon: icon || DEFAULT_ICON };
  }

  // Удаляет категорию; её записи переносятся в «Другое». Возвращает число перенесённых записей
  // или null, если такой категории нет.
  deleteCategory(type, name) {
    if (name === FALLBACK_CATEGORY) throw new Error('Категорию «Другое» удалить нельзя');
    const res = this.db.prepare('DELETE FROM categories WHERE type = ? AND name = ?').run(type, name);
    if (!res.changes) return null;
    // «Другое» могли удалить в старых версиях — вернём на место
    this.db.prepare('INSERT OR IGNORE INTO categories (type, name, icon) VALUES (?, ?, ?)')
      .run(type, FALLBACK_CATEGORY, DEFAULT_ICONS[FALLBACK_CATEGORY]);
    return Number(this.db.prepare('UPDATE transactions SET category = ? WHERE type = ? AND category = ?')
      .run(FALLBACK_CATEGORY, type, name).changes);
  }

  // --- операции ----------------------------------------------------------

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
