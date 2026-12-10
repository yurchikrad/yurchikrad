// Разбор фразы вроде «запиши 2,50 пиво» без ИИ.
// Возвращает { type, amount, category, note, date } или null, если сумму найти не удалось.
import { guessCategory, INCOME_MARKERS } from './categories.js';

const UNITS = {
  ноль: 0, один: 1, одна: 1, одну: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6,
  семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13,
  четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18,
  девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60,
  семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300,
  четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
  полтора: 1.5, полторы: 1.5,
};
const THOUSAND = /^тысяч/;

// Слова-команды и «мусор», которые не должны попасть в описание.
const FILLER = new Set([
  'запиши', 'записать', 'запишите', 'добавь', 'добавить', 'внеси', 'внести', 'занеси', 'занести',
  'потратил', 'потратила', 'потратили', 'купил', 'купила', 'купили', 'заплатил', 'заплатила',
  'заплатили', 'отдал', 'отдала', 'расход', 'трата', 'на', 'за', 'в', 'во', 'и', 'это', 'мне',
  'пожалуйста', 'сегодня', 'вчера', 'позавчера', 'доход', 'получил', 'получила', 'получили',
  'пришла', 'пришло', 'пришли', 'пришёл', 'пришел', 'заработал', 'заработала', 'плюс', 'минус',
]);
const CURRENCY = /^(евро|eur|€|руб\S*|р|р\.|₽|доллар\S*|бакс\S*|\$|usd|грн|гривен\S*|гривн\S*|злот\S*|тенге)$/;
const CENTS = /^(цент\S*|коп\S*|копе\S*|евроцент\S*)$/;

function isoDate(d) {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

// Превращает числительные словами в цифры: «две тысячи пятьсот» -> «2500».
function wordsToDigits(tokens) {
  const out = [];
  let acc = null;
  let total = 0;
  const flush = () => {
    if (acc !== null || total) out.push(String(total + (acc || 0)));
    acc = null;
    total = 0;
  };
  for (const tok of tokens) {
    if (tok in UNITS) {
      acc = (acc || 0) + UNITS[tok];
    } else if (THOUSAND.test(tok)) {
      total += (acc || 1) * 1000;
      acc = null;
    } else {
      flush();
      out.push(tok);
    }
  }
  flush();
  return out;
}

// categories: { expense: [...], income: [...] } — текущие категории семьи (необязательно).
export function parseQuick(input, now = new Date(), categories) {
  if (!input || !input.trim()) return null;
  const lower = input.toLowerCase().replace(/ё/g, 'е');

  let type = 'expense';
  if (/^\s*\+/.test(input) || INCOME_MARKERS.some((m) => lower.includes(m.replace(/ё/g, 'е')))) type = 'income';

  let date = isoDate(now);
  if (/\bпозавчера\b/u.test(lower) || lower.includes('позавчера')) {
    date = isoDate(new Date(now.getTime() - 2 * 86400000));
  } else if (lower.includes('вчера')) {
    date = isoDate(new Date(now.getTime() - 86400000));
  }

  // «2,50» / «2.50» -> одно число; знаки валют отделяем пробелами
  const prepared = lower
    .replace(/(\d)\s*[,.]\s*(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(/(\d)\s+(\d{3})(?!\d)/g, '$1$2') // «1 200» -> «1200»
    .replace(/([€$₽+])/g, ' $1 ')
    .replace(/[^a-zа-я0-9.€$₽+]+/g, ' ')
    .trim();

  let tokens = wordsToDigits(prepared.split(/\s+/).filter(Boolean));
  const isNum = (t) => /^\d+(\.\d+)?$/.test(t);

  let amount = null;
  const used = new Set();
  for (let i = 0; i < tokens.length && amount === null; i++) {
    if (!isNum(tokens[i])) continue;
    let value = parseFloat(tokens[i]);
    used.add(i);
    let j = i + 1;
    if (tokens[j] && CURRENCY.test(tokens[j])) used.add(j++);
    // «2 евро 50 центов» или «2 50»
    if (tokens[j] && /^\d{1,2}$/.test(tokens[j]) && !tokens[i].includes('.')) {
      const centsWord = tokens[j + 1] && CENTS.test(tokens[j + 1]);
      const plainPair = used.has(i + 1) || !tokens[j + 1] || !isNum(tokens[j + 1]);
      if (centsWord || (plainPair && tokens[j].length === 2)) {
        value += parseInt(tokens[j], 10) / 100;
        used.add(j);
        if (centsWord) used.add(j + 1);
      }
    }
    amount = Math.round(value * 100) / 100;
  }
  if (amount === null || !(amount > 0)) return null;

  const words = tokens.filter((t, i) => !used.has(i) && !FILLER.has(t) && !CURRENCY.test(t) && !CENTS.test(t) && t !== '+');
  let note = words.join(' ').trim();
  note = note ? note[0].toUpperCase() + note.slice(1) : '';

  const category = guessCategory(lower, type, categories?.[type]);
  if (!note) note = category === 'Другое' ? (type === 'income' ? 'Доход' : 'Расход') : category;

  return { type, amount, category, note, date };
}
