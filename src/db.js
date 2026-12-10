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
    -- Ежемесячные обязательные платежи (квартплата, кредит, связь...)
    CREATE TABLE IF NOT EXISTS recurring (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      name             TEXT    NOT NULL,
      amount           INTEGER NOT NULL CHECK (amount > 0), -- в копейках/центах
      category         TEXT    NOT NULL,
      day              INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31), -- число месяца
      auto             INTEGER NOT NULL DEFAULT 0,  -- 1: записывать расход автоматически
      start_month      TEXT    NOT NULL,            -- YYYY-MM: с какого месяца показывать
      last_auto_month  TEXT,                        -- последний месяц, за который была автозапись
      created_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `);
  // В базе прошлой версии у операций нет ссылки на обязательный платёж — добавляем.
  if (!db.prepare('PRAGMA table_info(transactions)').all().some((c) => c.name === 'recurring_id')) {
    db.exec('ALTER TABLE transactions ADD COLUMN recurring_id INTEGER');
  }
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
  recurring_id: r.recurring_id ?? null,
  created_at: r.created_at,
};

// --- даты для обязательных платежей ---------------------------------------
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
// Дата платежа в месяце: 31-е в феврале -> 28/29-е
export const dueDate = (month, day) => `${month}-${pad(Math.min(day, daysIn(month)))}`;
export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

const toRecurring = (r) => r && {
  id: r.id,
  name: r.name,
  amount: r.amount / 100,
  category: r.category,
  day: r.day,
  auto: Boolean(r.auto),
  start_month: r.start_month,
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
    if (type === 'expense') {
      this.db.prepare('UPDATE recurring SET category = ? WHERE category = ?').run(FALLBACK_CATEGORY, name);
    }
    return Number(this.db.prepare('UPDATE transactions SET category = ? WHERE type = ? AND category = ?')
      .run(FALLBACK_CATEGORY, type, name).changes);
  }

  // --- обязательные платежи ----------------------------------------------

  listRecurring() {
    return this.db.prepare('SELECT * FROM recurring ORDER BY day, id').all().map(toRecurring);
  }

  getRecurring(id) {
    return toRecurring(this.db.prepare('SELECT * FROM recurring WHERE id = ?').get(id));
  }

  // today: 'YYYY-MM-DD'. Автозапись начинается со следующего наступления даты платежа:
  // если число в этом месяце уже прошло, этот месяц можно отметить вручную.
  addRecurring({ name, amount, category, day, auto }, today) {
    const month = today.slice(0, 7);
    const lastAuto = dueDate(month, day) < today ? month : addMonths(month, -1);
    const res = this.db.prepare(
      `INSERT INTO recurring (name, amount, category, day, auto, start_month, last_auto_month)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(name, Math.round(amount * 100), category, day, auto ? 1 : 0, month, lastAuto);
    return this.getRecurring(Number(res.lastInsertRowid));
  }

  updateRecurring(id, fields, today) {
    const cur = this.db.prepare('SELECT * FROM recurring WHERE id = ?').get(id);
    if (!cur) return null;
    const next = { ...toRecurring(cur), ...fields };
    let lastAuto = cur.last_auto_month;
    // включили автозапись — не записываем задним числом то, что уже прошло
    if (next.auto && !cur.auto) {
      const month = today.slice(0, 7);
      lastAuto = dueDate(month, next.day) < today ? month : addMonths(month, -1);
    }
    this.db.prepare(
      'UPDATE recurring SET name = ?, amount = ?, category = ?, day = ?, auto = ?, last_auto_month = ? WHERE id = ?',
    ).run(next.name, Math.round(next.amount * 100), next.category, next.day, next.auto ? 1 : 0, lastAuto, id);
    return this.getRecurring(id);
  }

  // Удаляет сам платёж из списка; уже записанные расходы остаются.
  deleteRecurring(id) {
    const ok = this.db.prepare('DELETE FROM recurring WHERE id = ?').run(id).changes > 0;
    if (ok) this.db.prepare('UPDATE transactions SET recurring_id = NULL WHERE recurring_id = ?').run(id);
    return ok;
  }

  paymentFor(id, month) {
    return toRow(this.db.prepare(
      'SELECT * FROM transactions WHERE recurring_id = ? AND substr(date, 1, 7) = ? ORDER BY id DESC LIMIT 1',
    ).get(id, month)) || null;
  }

  // Записать оплату за месяц. Возвращает null, если за этот месяц уже оплачено.
  payRecurring(id, { month, amount, date, member, source = 'recurring' }) {
    const r = this.getRecurring(id);
    if (!r || this.paymentFor(id, month)) return null;
    const tx = this.add({
      type: 'expense', amount: amount ?? r.amount, category: r.category, note: r.name,
      date: date || dueDate(month, r.day), member, source,
    });
    this.db.prepare('UPDATE transactions SET recurring_id = ? WHERE id = ?').run(id, tx.id);
    return this.get(tx.id);
  }

  // Платежи месяца со статусом: paid | overdue | soon | upcoming
  recurringForMonth(month, today) {
    const curMonth = today.slice(0, 7);
    return this.db.prepare('SELECT * FROM recurring WHERE start_month <= ? ORDER BY day, id').all(month)
      .map((row) => {
        const r = toRecurring(row);
        const due = dueDate(month, r.day);
        const paid = this.paymentFor(r.id, month);
        const daysLeft = Math.round((new Date(due) - new Date(today)) / 86400000);
        let status = 'upcoming';
        if (paid) status = 'paid';
        else if (month < curMonth || due < today) status = 'overdue';
        else if (daysLeft <= 3) status = 'soon';
        return { ...r, due_date: due, status, paid };
      });
  }

  // Автозапись: для платежей с галочкой записывает расход, когда наступило число.
  // Догоняет пропущенные месяцы (если сервер был выключен). Удалённую автозапись не повторяет.
  runAuto(today) {
    const created = [];
    const curMonth = today.slice(0, 7);
    const rows = this.db.prepare('SELECT * FROM recurring WHERE auto = 1').all();
    for (const row of rows) {
      let month = addMonths(row.last_auto_month || addMonths(row.start_month, -1), 1);
      while (month <= curMonth && dueDate(month, row.day) <= today) {
        const tx = this.payRecurring(row.id, { month, source: 'auto' });
        if (tx) created.push(tx);
        this.db.prepare('UPDATE recurring SET last_auto_month = ? WHERE id = ?').run(month, row.id);
        month = addMonths(month, 1);
      }
    }
    return created;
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
