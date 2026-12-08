import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.ANTHROPIC_API_KEY; // тестируем без ИИ
const { createApp } = await import('../server.js');
const { openDb } = await import('../src/db.js');

let server, base, cookie = '';
const call = async (path, opts = {}) => {
  const res = await fetch(base + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', cookie, ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
};

before(async () => {
  const app = createApp({ store: openDb(':memory:'), password: 'secret' });
  await new Promise((ok) => { server = app.listen(0, ok); });
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server.close());

test('без пароля данные закрыты', async () => {
  assert.equal((await call('api/tx')).status, 401);
  assert.equal((await call('api/config')).body.authed, false);
  assert.equal((await call('api/login', { method: 'POST', body: { password: 'nope' } })).status, 401);
});

test('вход, быстрая запись, итоги, правка, удаление, CSV', async () => {
  assert.equal((await call('api/login', { method: 'POST', body: { password: 'secret' } })).status, 200);
  assert.equal((await call('api/config')).body.authed, true);

  const q = await call('api/quick', { method: 'POST', body: { text: 'запиши 2,50 пива', member: 'Папа', source: 'voice' } });
  assert.equal(q.status, 201);
  const beer = q.body.saved[0];
  assert.equal(beer.amount, 2.5);
  assert.equal(beer.member, 'Папа');
  assert.equal(beer.source, 'voice');

  const inc = await call('api/quick', { method: 'POST', body: { text: 'зарплата 1500', member: 'Мама' } });
  const month = inc.body.saved[0].date.slice(0, 7);

  const s = (await call(`api/summary?month=${month}`)).body;
  assert.equal(s.income, 1500);
  assert.equal(s.expense, 2.5);
  assert.equal(s.balance, 1497.5);

  const upd = await call(`api/tx/${beer.id}`, { method: 'PUT', body: { amount: '3,10', note: 'Пиво' } });
  assert.equal(upd.body.amount, 3.1);
  assert.equal(upd.body.note, 'Пиво');

  const csv = await call(`api/export.csv?month=${month}`);
  assert.match(csv.body, /Пиво/);
  assert.match(csv.body, /-3,10/);

  assert.equal((await call(`api/tx/${beer.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call(`api/tx?month=${month}`)).body.length, 1);
});

test('ошибки ввода', async () => {
  assert.equal((await call('api/quick', { method: 'POST', body: { text: 'привет' } })).status, 422);
  assert.equal((await call('api/tx', { method: 'POST', body: { type: 'expense', amount: -5 } })).status, 400);
  assert.equal((await call('api/receipt', { method: 'POST' })).status, 503); // без ключа ИИ
});
