import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick } from '../src/parse.js';

const now = new Date('2026-12-08T12:00:00');
const p = (s) => parseQuick(s, now);

test('«запиши 2,50 пива» — расход 2.50, алкоголь', () => {
  assert.deepEqual(p('запиши 2,50 пива'), { type: 'expense', amount: 2.5, category: 'Алкоголь', note: 'Пива', date: '2026-12-08' });
});

test('разные способы назвать сумму', () => {
  assert.equal(p('пиво 2.50').amount, 2.5);
  assert.equal(p('пиво 2 евро 50 центов').amount, 2.5);
  assert.equal(p('хлеб 1 20').amount, 1.2);
  assert.equal(p('бензин 1 200 рублей').amount, 1200);
  assert.equal(p('две тысячи пятьсот на продукты').amount, 2500);
  assert.equal(p('кофе 3 рубля 40 копеек').amount, 3.4);
});

test('доходы', () => {
  assert.equal(p('зарплата 1500').type, 'income');
  assert.equal(p('зарплата 1500').category, 'Зарплата');
  assert.equal(p('+50 кэшбэк').category, 'Возвраты');
  assert.equal(p('такси 12').type, 'expense');
});

test('категории и даты', () => {
  assert.equal(p('такси 12').category, 'Транспорт');
  assert.equal(p('купил молоко за 0.99').note, 'Молоко');
  assert.equal(p('вчера кафе 23,40').date, '2026-12-07');
  assert.equal(p('позавчера аптека 8').date, '2026-12-06');
  assert.equal(p('аптека 8').category, 'Здоровье');
});

test('без суммы — null', () => {
  assert.equal(p('привет'), null);
  assert.equal(p(''), null);
});

test('свои категории семьи', () => {
  const cats = { expense: ['Продукты', 'Алкоголь', 'Рыбалка', 'Пиво', 'Другое'], income: ['Зарплата', 'Другое'] };
  assert.equal(parseQuick('рыбалка 20', now, cats).category, 'Рыбалка');
  assert.equal(parseQuick('на рыбалку 15', now, cats).category, 'Рыбалка');
  // своя категория «Пиво» важнее стандартной «Алкоголь»
  assert.equal(parseQuick('запиши 2,50 пива', now, cats).category, 'Пиво');
  assert.equal(parseQuick('хлеб 1,20', now, cats).category, 'Продукты');
});

test('удалённая стандартная категория не подставляется', () => {
  const cats = { expense: ['Продукты', 'Другое'], income: ['Другое'] };
  assert.equal(parseQuick('такси 12', now, cats).category, 'Другое');
  assert.equal(parseQuick('зарплата 1500', now, cats).category, 'Другое');
});
