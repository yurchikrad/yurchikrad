import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, dueDate } from '../src/db.js';

test('дата платежа: 31-е в коротком месяце', () => {
  assert.equal(dueDate('2027-02', 31), '2027-02-28');
  assert.equal(dueDate('2028-02', 30), '2028-02-29');
  assert.equal(dueDate('2026-12', 5), '2026-12-05');
});

test('ручной платёж: статусы и оплата', () => {
  const s = openDb(':memory:');
  const r = s.addRecurring({ name: 'Коммуналка', amount: 120, category: 'Дом и ЖКХ', day: 15, auto: false }, '2026-12-10');
  // ручной платёж сам не записывается
  assert.equal(s.runAuto('2026-12-20').length, 0);

  assert.equal(s.recurringForMonth('2026-12', '2026-12-10')[0].status, 'upcoming');
  assert.equal(s.recurringForMonth('2026-12', '2026-12-13')[0].status, 'soon');
  assert.equal(s.recurringForMonth('2026-12', '2026-12-16')[0].status, 'overdue');
  // до месяца создания платёж не показывается
  assert.equal(s.recurringForMonth('2026-11', '2026-12-10').length, 0);

  const tx = s.payRecurring(r.id, { month: '2026-12', amount: 134.5, date: '2026-12-16', member: 'Мама' });
  assert.equal(tx.amount, 134.5);
  assert.equal(tx.note, 'Коммуналка');
  assert.equal(tx.category, 'Дом и ЖКХ');
  assert.equal(tx.recurring_id, r.id);
  assert.equal(s.recurringForMonth('2026-12', '2026-12-16')[0].status, 'paid');
  // повторно за тот же месяц — нельзя
  assert.equal(s.payRecurring(r.id, { month: '2026-12' }), null);
  // в следующем месяце снова не оплачен
  assert.equal(s.recurringForMonth('2027-01', '2027-01-02')[0].status, 'upcoming');
});

test('автоматический платёж', () => {
  const s = openDb(':memory:');
  // создан 10-го, платёж 5-го: в этом месяце уже прошло — автозапись начнётся со следующего
  const credit = s.addRecurring({ name: 'Кредит', amount: 300, category: 'Другое', day: 5, auto: true }, '2026-12-10');
  assert.equal(s.runAuto('2026-12-10').length, 0);
  assert.equal(s.recurringForMonth('2026-12', '2026-12-10')[0].status, 'overdue'); // можно отметить вручную

  // создан 10-го, платёж 20-го — запишется 20-го этого месяца
  const net = s.addRecurring({ name: 'Интернет', amount: 25, category: 'Связь и интернет', day: 20, auto: true }, '2026-12-10');
  assert.equal(s.runAuto('2026-12-19').length, 0);
  const made = s.runAuto('2026-12-20');
  assert.equal(made.length, 1);
  assert.equal(made[0].date, '2026-12-20');
  assert.equal(made[0].source, 'auto');
  assert.equal(s.runAuto('2026-12-21').length, 0); // не дублирует

  // сервер был выключен два месяца — догоняет пропущенное
  const later = s.runAuto('2027-02-25');
  const names = later.map((t) => `${t.note} ${t.date}`).sort();
  assert.deepEqual(names, [
    'Интернет 2027-01-20', 'Интернет 2027-02-20', 'Кредит 2027-01-05', 'Кредит 2027-02-05',
  ]);

  // удалили автозапись — она не появляется снова
  const jan = s.paymentFor(credit.id, '2027-01');
  s.remove(jan.id);
  assert.equal(s.runAuto('2027-02-26').length, 0);
  assert.equal(s.paymentFor(credit.id, '2027-01'), null);

  // удаление платежа оставляет историю расходов
  s.deleteRecurring(net.id);
  assert.equal(s.list('2027-02').filter((t) => t.note === 'Интернет').length, 1);
  assert.equal(s.recurringForMonth('2027-03', '2027-03-01').length, 1);
});

test('включили автозапись у существующего платежа — без записей задним числом', () => {
  const s = openDb(':memory:');
  const r = s.addRecurring({ name: 'Садик', amount: 80, category: 'Дети', day: 1, auto: false }, '2026-10-01');
  s.updateRecurring(r.id, { auto: true }, '2026-12-10');
  assert.equal(s.runAuto('2026-12-10').length, 0);
  assert.equal(s.runAuto('2027-01-01').length, 1);
});

test('удаление категории переводит платёж в «Другое»', () => {
  const s = openDb(':memory:');
  s.addCategory('expense', 'Кредиты', '🏦');
  const r = s.addRecurring({ name: 'Ипотека', amount: 500, category: 'Кредиты', day: 3, auto: false }, '2026-12-01');
  s.deleteCategory('expense', 'Кредиты');
  assert.equal(s.getRecurring(r.id).category, 'Другое');
});
