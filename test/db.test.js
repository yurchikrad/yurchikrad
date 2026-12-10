import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.js';

test('база прошлой версии (без таблицы категорий) открывается и получает категории', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-'));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, amount INTEGER NOT NULL,
    category TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, member TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual', items TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO transactions (type, amount, category, date) VALUES ('expense', 250, 'Алкоголь', '2026-12-08');`);
  old.close();

  const store = openDb(file);
  assert.equal(store.list().length, 1);
  assert.ok(store.categoryNames().expense.includes('Алкоголь'));
  // повторное открытие не дублирует категории
  const again = openDb(file);
  assert.equal(again.categories().expense.filter((c) => c.name === 'Продукты').length, 1);
  fs.rmSync(dir, { recursive: true });
});
