import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './src/db.js';
import { parseQuick } from './src/parse.js';
import { aiEnabled, parseQuickAI, parseReceiptAI } from './src/ai.js';
import { FALLBACK_CATEGORY } from './src/categories.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const CURRENCY = process.env.CURRENCY || 'EUR';
const PASSWORD = process.env.FAMILY_PASSWORD || '';
const DB_FILE = process.env.DB_FILE || path.join(here, 'data', 'budget.db');

export function createApp({ store = openDb(DB_FILE), password = PASSWORD } = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(here, 'public')));

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
  const token = password ? crypto.createHash('sha256').update(`family-budget:${password}`).digest('hex') : '';
  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  // --- вход по семейному паролю -------------------------------------------
  const cookieToken = (req) => /(?:^|;\s*)fam=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1];
  const authed = (req) => !password || cookieToken(req) === token;

  app.post('/api/login', (req, res) => {
    if (!password) return res.json({ ok: true });
    const given = String(req.body?.password || '');
    const ok = given.length === password.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(password));
    if (!ok) return res.status(401).json({ error: 'Неверный пароль' });
    res.setHeader('Set-Cookie', `fam=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365 * 5}`);
    res.json({ ok: true });
  });

  app.get('/api/config', (req, res) => {
    res.json({
      currency: CURRENCY,
      ai: aiEnabled(),
      authed: authed(req),
    });
  });

  app.use('/api', (req, res, next) => (authed(req) ? next() : res.status(401).json({ error: 'Нужно войти' })));

  // Автозапись обязательных платежей: проверяем при каждом открытии данных (это быстро)
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET') store.runAuto(today());
    next();
  });

  // --- проверка входных данных ----------------------------------------------
  const MONTH = /^\d{4}-\d{2}$/;
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  function cleanTx(body, partial = false) {
    const out = {};
    if (body.type !== undefined || !partial) {
      if (!['expense', 'income'].includes(body.type)) throw new Error('Тип должен быть expense или income');
      out.type = body.type;
    }
    if (body.amount !== undefined || !partial) {
      const a = Math.round(Number(String(body.amount).replace(',', '.')) * 100) / 100;
      if (!(a > 0) || a > 1e9) throw new Error('Сумма должна быть больше нуля');
      out.amount = a;
    }
    if (body.category !== undefined || !partial) {
      // категория должна существовать у этого типа (расход/доход), иначе — «Другое»
      const names = store.categoryNames()[out.type || body.type] || [];
      out.category = names.includes(body.category) ? body.category : FALLBACK_CATEGORY;
    }
    if (body.note !== undefined) out.note = String(body.note).slice(0, 200);
    if (body.member !== undefined) out.member = String(body.member).slice(0, 40);
    if (body.date !== undefined || !partial) {
      out.date = DATE.test(body.date || '') ? body.date : today();
    }
    return out;
  }
  const monthOf = (req) => (MONTH.test(req.query.month || '') ? req.query.month : '');

  // --- операции ------------------------------------------------------------
  app.get('/api/tx', (req, res) => res.json(store.list(monthOf(req))));

  app.get('/api/summary', (req, res) => {
    const month = monthOf(req);
    const sum = store.summary(month);
    // сколько ещё предстоит заплатить обязательных платежей в этом месяце
    const planned = month
      ? store.recurringForMonth(month, today()).filter((r) => !r.paid).reduce((a, r) => a + r.amount, 0)
      : 0;
    res.json({ ...sum, planned: Math.round(planned * 100) / 100, free: Math.round((sum.balance - planned) * 100) / 100 });
  });

  app.post('/api/tx', (req, res) => {
    try {
      res.status(201).json(store.add({ ...cleanTx(req.body), source: 'manual' }));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.put('/api/tx/:id', (req, res) => {
    try {
      const cur = store.get(Number(req.params.id));
      if (!cur) return res.status(404).json({ error: 'Запись не найдена' });
      const body = { ...req.body };
      // при смене типа или категории проверяем их вместе
      if (body.type !== undefined || body.category !== undefined) {
        body.type ??= cur.type;
        body.category ??= cur.category;
      }
      res.json(store.update(cur.id, cleanTx(body, true)));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.delete('/api/tx/:id', (req, res) => {
    store.remove(Number(req.params.id)) ? res.json({ ok: true }) : res.status(404).json({ error: 'Запись не найдена' });
  });

  // --- категории ----------------------------------------------------------
  app.get('/api/categories', (req, res) => res.json(store.categories()));

  app.post('/api/categories', (req, res) => {
    const type = req.body?.type;
    const name = String(req.body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const icon = String(req.body?.icon || '').trim().slice(0, 8);
    if (!['expense', 'income'].includes(type)) return res.status(400).json({ error: 'Укажите: расход или доход' });
    if (!name) return res.status(400).json({ error: 'Введите название категории' });
    const added = store.addCategory(type, name[0].toUpperCase() + name.slice(1), icon);
    if (!added) return res.status(409).json({ error: `Категория «${name}» уже есть` });
    res.status(201).json(added);
  });

  app.delete('/api/categories', (req, res) => {
    const { type, name } = req.query;
    try {
      const moved = store.deleteCategory(type, String(name || ''));
      if (moved === null) return res.status(404).json({ error: 'Категория не найдена' });
      res.json({ ok: true, moved });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // --- обязательные платежи ---------------------------------------------------
  function cleanRecurring(body, partial = false) {
    const out = {};
    if (body.name !== undefined || !partial) {
      const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!name) throw new Error('Введите название платежа');
      out.name = name[0].toUpperCase() + name.slice(1);
    }
    if (body.amount !== undefined || !partial) {
      const a = Math.round(Number(String(body.amount).replace(',', '.')) * 100) / 100;
      if (!(a > 0) || a > 1e9) throw new Error('Сумма должна быть больше нуля');
      out.amount = a;
    }
    if (body.category !== undefined || !partial) {
      out.category = store.categoryNames().expense.includes(body.category) ? body.category : FALLBACK_CATEGORY;
    }
    if (body.day !== undefined || !partial) {
      const d = Number(body.day);
      if (!Number.isInteger(d) || d < 1 || d > 31) throw new Error('Число месяца — от 1 до 31');
      out.day = d;
    }
    if (body.auto !== undefined || !partial) out.auto = Boolean(body.auto);
    return out;
  }
  const curMonth = () => today().slice(0, 7);

  // ?month=YYYY-MM — платежи месяца со статусами; без month — просто список
  app.get('/api/recurring', (req, res) => {
    const month = monthOf(req);
    res.json(month ? store.recurringForMonth(month, today()) : store.listRecurring());
  });

  app.post('/api/recurring', (req, res) => {
    try {
      const r = store.addRecurring(cleanRecurring(req.body), today());
      store.runAuto(today());
      res.status(201).json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.put('/api/recurring/:id', (req, res) => {
    try {
      const r = store.updateRecurring(Number(req.params.id), cleanRecurring(req.body, true), today());
      if (!r) return res.status(404).json({ error: 'Платёж не найден' });
      store.runAuto(today());
      res.json(r);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.delete('/api/recurring/:id', (req, res) => {
    store.deleteRecurring(Number(req.params.id)) ? res.json({ ok: true }) : res.status(404).json({ error: 'Платёж не найден' });
  });

  // Отметить оплату: { month, amount?, date?, member? }
  app.post('/api/recurring/:id/pay', (req, res) => {
    const id = Number(req.params.id);
    if (!store.getRecurring(id)) return res.status(404).json({ error: 'Платёж не найден' });
    const month = MONTH.test(req.body?.month || '') ? req.body.month : curMonth();
    let amount;
    if (req.body?.amount !== undefined && req.body.amount !== '') {
      amount = Math.round(Number(String(req.body.amount).replace(',', '.')) * 100) / 100;
      if (!(amount > 0)) return res.status(400).json({ error: 'Сумма должна быть больше нуля' });
    }
    const date = DATE.test(req.body?.date || '') ? req.body.date : undefined;
    const tx = store.payRecurring(id, { month, amount, date, member: String(req.body?.member || '').slice(0, 40) });
    if (!tx) return res.status(409).json({ error: 'За этот месяц уже оплачено' });
    res.status(201).json(tx);
  });

  // Быстрая запись фразой: «запиши 2,50 пиво». source: text | voice
  app.post('/api/quick', async (req, res) => {
    const text = String(req.body?.text || '').trim().slice(0, 500);
    const member = String(req.body?.member || '').slice(0, 40);
    const source = req.body?.source === 'voice' ? 'voice' : 'text';
    if (!text) return res.status(400).json({ error: 'Пустая фраза' });

    let entries = [];
    if (aiEnabled()) {
      try {
        entries = await parseQuickAI(text, today(), store.categoryNames());
      } catch (e) {
        console.error('AI parse failed, falling back to local parser:', e.message);
      }
    }
    if (!entries.length) {
      const local = parseQuick(text, new Date(), store.categoryNames());
      if (local) entries = [local];
    }
    if (!entries.length) {
      return res.status(422).json({ error: 'Не нашёл сумму. Скажите, например: «пиво 2,50»', text });
    }
    const saved = entries.map((e) => store.add({ ...cleanTx({ ...e, member }), source }));
    res.status(201).json({ text, saved });
  });

  // Фото чека -> одна запись расхода со списком позиций
  app.post('/api/receipt', upload.single('photo'), async (req, res) => {
    if (!aiEnabled()) {
      return res.status(503).json({ error: 'Распознавание чеков требует ключ ANTHROPIC_API_KEY на сервере' });
    }
    const file = req.file;
    const types = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!file || !types.includes(file.mimetype)) {
      return res.status(400).json({ error: 'Пришлите фото в формате JPEG, PNG или WebP' });
    }
    try {
      const r = await parseReceiptAI(file.buffer.toString('base64'), file.mimetype, today(), store.categoryNames());
      if (!r.is_receipt || !(r.total > 0)) {
        return res.status(422).json({ error: 'Не получилось найти сумму на фото. Попробуйте снять чек ровнее и ближе.' });
      }
      const tx = store.add({
        ...cleanTx({
          type: 'expense',
          amount: r.total,
          category: r.category,
          note: r.store ? `Чек: ${r.store}` : 'Чек',
          date: r.date && r.date <= today() ? r.date : today(),
          member: String(req.body?.member || ''),
        }),
        source: 'photo',
        items: r.items,
      });
      res.status(201).json({ saved: [tx] });
    } catch (e) {
      console.error('Receipt recognition failed:', e);
      res.status(502).json({ error: 'Не удалось распознать чек, попробуйте ещё раз' });
    }
  });

  // Таблица для Excel / Google Таблиц
  app.get('/api/export.csv', (req, res) => {
    const month = monthOf(req);
    const rows = store.list(month).reverse();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      ['Дата', 'Тип', 'Сумма', 'Категория', 'Описание', 'Кто', 'Способ', 'Позиции чека'].map(esc).join(';'),
      ...rows.map((t) => [
        t.date,
        t.type === 'income' ? 'Доход' : 'Расход',
        (t.type === 'income' ? '' : '-') + t.amount.toFixed(2).replace('.', ','),
        t.category,
        t.note,
        t.member,
        { manual: 'вручную', text: 'текст', voice: 'голос', photo: 'фото чека', recurring: 'обязательный платёж', auto: 'обязательный (авто)' }[t.source] || t.source,
        (t.items || []).map((i) => `${i.name} ${i.price}`).join('; '),
      ].map(esc).join(';')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="budget-${month || 'all'}.csv"`);
    res.send('﻿' + lines.join('\r\n'));
  });

  app.use((err, req, res, _next) => {
    console.error(err);
    res.status(err.status || 500).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Файл слишком большой' : 'Ошибка сервера' });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const store = openDb(DB_FILE);
  // автозапись обязательных платежей, даже если приложение никто не открывал
  const tick = () => {
    const d = new Date();
    const n = store.runAuto(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)).length;
    if (n) console.log(`Автоматически записано обязательных платежей: ${n}`);
  };
  tick();
  setInterval(tick, 60 * 60 * 1000);
  createApp({ store }).listen(PORT, () => {
    console.log(`Семейный бюджет: http://localhost:${PORT}`);
    console.log(`ИИ (голос/чеки): ${aiEnabled() ? 'включён' : 'выключен — задайте ANTHROPIC_API_KEY'}`);
    if (!PASSWORD) console.log('Внимание: FAMILY_PASSWORD не задан — вход без пароля');
  });
}
