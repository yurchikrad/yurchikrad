// Семейный бюджет — клиент. Без фреймворков.
const $ = (s) => document.querySelector(s);
const state = {
  config: null,
  month: new Date().toISOString().slice(0, 7),
  tx: [],
  member: localStorage.getItem('member') || '',
  editing: null,
  freshIds: new Set(),
};

// Категории семьи из базы: { expense: [{ name, icon }], income: [...] }
let categories = { expense: [], income: [] };
const iconOf = (type, name) => categories[type]?.find((c) => c.name === name)?.icon || '🏷️';

// ---------- утилиты ----------
let money;
const fmt = (n) => money.format(n);
const signed = (t) => (t.type === 'income' ? '+' : '−') + fmt(t.amount);
const todayIso = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  const res = await fetch(`api/${path}`, {
    ...opts,
    headers: opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
  });
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (res.status === 401 && path !== 'login') {
    showLogin();
    throw new Error('Нужно войти');
  }
  if (!res.ok) throw new Error(data?.error || `Ошибка ${res.status}`);
  return data;
}

let toastTimer;
function toast(text, undo) {
  const el = $('#toast');
  $('#toast-text').textContent = text;
  el.classList.toggle('err', !undo);
  el.hidden = false;
  $('#toast-undo').onclick = async () => {
    el.hidden = true;
    if (undo) await undo();
  };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), undo ? 6000 : 4000);
}
const busy = (on, text = 'Распознаю…') => {
  $('#busy').hidden = !on;
  $('#busy-text').textContent = text;
};

// ---------- вход ----------
function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  const needPassword = !state.config?.authed;
  $('#login-password').closest('label').hidden = !needPassword;
  $('#login-password').required = needPassword;
  $('#login-name').value = state.member;
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  try {
    if (!state.config.authed) {
      await api('login', { method: 'POST', body: { password: $('#login-password').value } });
      state.config.authed = true;
    }
    setMember($('#login-name').value.trim());
    start();
  } catch (err) {
    $('#login-error').textContent = err.message;
  }
});

function setMember(name) {
  state.member = name;
  localStorage.setItem('member', name);
  $('#member-name').value = name;
}
$('#member-name').addEventListener('change', (e) => setMember(e.target.value.trim()));

// ---------- загрузка и отрисовка ----------
async function load() {
  // обязательные платежи запрашиваем первыми: при этом сервер делает автозаписи
  const [recMonth, recAll] = await Promise.all([api(`recurring?month=${state.month}`), api('recurring')]);
  const [tx, sum, cats] = await Promise.all([
    api(`tx?month=${state.month}`), api(`summary?month=${state.month}`), api('categories'),
  ]);
  state.tx = tx;
  categories = cats;
  renderCategories();
  renderRecMonth(recMonth);
  renderRecList(recAll);
  renderList();
  renderSummary(sum);
}

function renderSummary(s) {
  const [y, m] = state.month.split('-').map(Number);
  $('#month-title').textContent = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');
  $('#t-income').textContent = fmt(s.income);
  $('#t-expense').textContent = fmt(s.expense);
  $('#t-balance').textContent = fmt(s.balance);
  $('#t-balance').className = s.balance < 0 ? 'expense' : '';
  $('#t-planned').hidden = !s.planned;
  $('#t-planned').innerHTML = `🔁 Ещё платить: <b>${fmt(s.planned)}</b> · останется: <b class="${s.free < 0 ? 'expense' : ''}">${fmt(s.free)}</b>`;
  $('#export-month').href = `api/export.csv?month=${state.month}`;

  const bars = (list, total) => list.length
    ? list.map((c) => `
      <div class="bar-row">
        <div class="lbl"><span>${c.member ? '👤' : iconOf(c.type, c.category)} ${esc(c.category || c.member)} ${c.count ? `<small class="hint">· ${c.count}</small>` : ''}</span><b>${fmt(c.total)}</b></div>
        <div class="track"><div class="fill" style="width:${total ? Math.max(2, (c.total / total) * 100) : 0}%"></div></div>
      </div>`).join('')
    : '<p class="hint">Нет данных</p>';
  $('#stats-expense').innerHTML = bars(s.byCategory.filter((c) => c.type === 'expense'), s.expense);
  $('#stats-income').innerHTML = bars(s.byCategory.filter((c) => c.type === 'income'), s.income);
  $('#stats-member').innerHTML = bars(s.byMember.map((m) => ({ ...m, category: '' })), s.expense);
}

function renderList() {
  const byDay = new Map();
  for (const t of state.tx) {
    if (!byDay.has(t.date)) byDay.set(t.date, []);
    byDay.get(t.date).push(t);
  }
  const srcIcon = { voice: '🎤', photo: '📷', text: '⌨️', manual: '', recurring: '🔁', auto: '🔁' };
  $('#empty').hidden = state.tx.length > 0;
  $('#list').innerHTML = [...byDay].map(([day, items]) => {
    const spent = items.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
    const label = new Date(`${day}T12:00`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
    return `<div class="day">
      <div class="day-head"><span>${day === todayIso() ? 'Сегодня' : label}</span><span>${spent ? '−' + fmt(spent) : ''}</span></div>
      ${items.map((t) => `
        <button class="tx ${state.freshIds.has(t.id) ? 'fresh' : ''}" data-id="${t.id}">
          <span class="ico">${iconOf(t.type, t.category)}</span>
          <span class="main">
            <div class="note">${esc(t.note || t.category)}</div>
            <div class="sub">${esc(t.category)}${t.member ? ' · ' + esc(t.member) : ''} ${srcIcon[t.source] || ''}${t.items?.length ? ` · ${t.items.length} поз.` : ''}</div>
          </span>
          <span class="sum ${t.type}">${signed(t)}</span>
        </button>`).join('')}
    </div>`;
  }).join('');
  state.freshIds.clear();
}

$('#list').addEventListener('click', (e) => {
  const id = Number(e.target.closest('.tx')?.dataset.id);
  const t = state.tx.find((x) => x.id === id);
  if (t) openEditor(t);
});

// ---------- вкладки и месяцы ----------
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach((t) => (t.hidden = t.id !== `tab-${b.dataset.tab}`));
}));
function shiftMonth(delta) {
  const [y, m] = state.month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  state.month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  load().catch((e) => toast(e.message));
}
$('#prev-month').onclick = () => shiftMonth(-1);
$('#next-month').onclick = () => shiftMonth(1);

// ---------- сохранение результатов быстрого ввода ----------
async function afterSaved(saved) {
  saved.forEach((t) => state.freshIds.add(t.id));
  const first = saved[0];
  if (first && first.date.slice(0, 7) !== state.month) state.month = first.date.slice(0, 7);
  await load();
  const text = saved.length === 1
    ? `Записано: ${first.note} ${signed(first)}`
    : `Записано ${saved.length}: ${saved.map((t) => `${t.note} ${signed(t)}`).join(', ')}`;
  toast(text, async () => {
    await Promise.all(saved.map((t) => api(`tx/${t.id}`, { method: 'DELETE' })));
    await load();
    toast('Отменено');
  });
}

async function quick(text, source) {
  if (!text.trim()) return;
  busy(true, state.config.ai ? 'Записываю…' : 'Записываю');
  try {
    const r = await api('quick', { method: 'POST', body: { text, source, member: state.member } });
    await afterSaved(r.saved);
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  } finally {
    busy(false);
  }
}

$('#quick-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#quick-text');
  if (await quick(input.value, 'text')) input.value = '';
});

// ---------- голос ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let finalText = '';

$('#btn-mic').addEventListener('click', () => {
  if (!Recognition) {
    toast('Этот браузер не умеет распознавать речь. Нажмите на строку ввода и используйте микрофон на клавиатуре.');
    $('#quick-text').focus();
    return;
  }
  finalText = '';
  rec = new Recognition();
  rec.lang = 'ru-RU';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  $('#interim').textContent = 'Говорите… например «пиво 2,50»';
  $('#listening').hidden = false;

  rec.onresult = (ev) => {
    let interim = '';
    finalText = '';
    for (const r of ev.results) (r.isFinal ? (finalText += r[0].transcript) : (interim += r[0].transcript));
    $('#interim').textContent = finalText || interim;
    if (!finalText) finalText = interim; // на случай, если остановят вручную до финала
  };
  rec.onerror = (ev) => {
    $('#listening').hidden = true;
    const msg = {
      'not-allowed': 'Нет доступа к микрофону. Разрешите его в настройках браузера (нужен https).',
      'no-speech': 'Ничего не услышал, попробуйте ещё раз',
      network: 'Распознавание речи требует интернет',
    }[ev.error];
    if (ev.error !== 'aborted') toast(msg || `Ошибка микрофона: ${ev.error}`);
    rec = null;
  };
  rec.onend = () => {
    $('#listening').hidden = true;
    if (rec && finalText.trim()) quick(finalText, 'voice');
    rec = null;
  };
  rec.start();
});
$('#stop-listen').onclick = () => rec?.stop();

// ---------- фото чека ----------
$('#btn-photo').addEventListener('click', () => {
  if (!state.config.ai) {
    toast('Фото чеков заработает, когда на сервере будет задан ключ ANTHROPIC_API_KEY');
    return;
  }
  $('#photo-input').click();
});

// Уменьшаем фото до ~1600px: быстрее загрузка и дешевле распознавание.
async function shrink(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  } catch {
    return file; // например, HEIC — отправим как есть
  }
}

$('#photo-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  busy(true, 'Читаю чек…');
  try {
    const form = new FormData();
    form.append('photo', await shrink(file), 'receipt.jpg');
    form.append('member', state.member);
    const r = await api('receipt', { method: 'POST', body: form });
    await afterSaved(r.saved);
  } catch (err) {
    toast(err.message);
  } finally {
    busy(false);
  }
});

// ---------- редактор ----------
const dlg = $('#editor');
const form = $('#edit-form');

function fillCategories(type, selected) {
  const list = categories[type];
  form.category.innerHTML = list
    .map((c) => `<option value="${esc(c.name)}" ${c.name === selected ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`)
    .join('');
  if (!list.some((c) => c.name === selected)) form.category.value = 'Другое';
}
form.querySelectorAll('input[name=type]').forEach((r) => r.addEventListener('change', () => fillCategories(r.value, form.category.value)));

function openEditor(t) {
  state.editing = t || null;
  const v = t || { type: 'expense', amount: '', category: 'Продукты', note: '', date: todayIso() };
  $('#edit-title').textContent = t ? 'Запись' : 'Новая запись';
  form.type.value = v.type;
  fillCategories(v.type, v.category);
  form.amount.value = v.amount ? Number(v.amount).toFixed(2).replace('.', ',') : '';
  form.note.value = v.note;
  form.date.value = v.date;
  $('#edit-delete').hidden = !t;
  $('#edit-items').innerHTML = t?.items?.length
    ? '<b>Позиции чека</b>' + t.items.map((i) => `<div><span>${esc(i.name)}</span><span>${fmt(i.price)}</span></div>`).join('')
    : '';
  $('#edit-meta').textContent = t ? `${t.member ? 'Добавил(а): ' + t.member + ' · ' : ''}${new Date(t.created_at + 'Z').toLocaleString('ru-RU')}` : '';
  dlg.showModal();
  if (!t) form.amount.focus();
}

$('#btn-manual').onclick = () => openEditor(null);
$('#edit-cancel').onclick = () => dlg.close();
$('#edit-delete').onclick = async () => {
  const t = state.editing;
  dlg.close();
  await api(`tx/${t.id}`, { method: 'DELETE' });
  await load();
  toast(`Удалено: ${t.note}`, async () => {
    const r = await api('tx', { method: 'POST', body: t });
    state.freshIds.add(r.id);
    await load();
  });
};
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    type: form.type.value,
    amount: form.amount.value,
    category: form.category.value,
    note: form.note.value.trim(),
    date: form.date.value,
  };
  try {
    const saved = state.editing
      ? await api(`tx/${state.editing.id}`, { method: 'PUT', body })
      : await api('tx', { method: 'POST', body: { ...body, member: state.member } });
    dlg.close();
    state.freshIds.add(saved.id);
    if (saved.date.slice(0, 7) !== state.month) state.month = saved.date.slice(0, 7);
    await load();
  } catch (err) {
    toast(err.message);
  }
});

// ---------- обязательные платежи ----------
const shortDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const dayWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней');

function recStatusText(r) {
  if (r.status === 'paid') return `оплачено ${shortDate(r.paid.date)}${r.paid.source === 'auto' ? ' · автоматически' : ''}`;
  if (r.status === 'overdue') return `просрочено · надо было ${shortDate(r.due_date)}`;
  const left = Math.round((new Date(r.due_date) - new Date(todayIso())) / 86400000);
  const when = left === 0 ? 'сегодня' : left === 1 ? 'завтра' : `через ${left} ${dayWord(left)}`;
  if (r.status === 'soon') return r.auto ? `запишется само ${when}` : `оплатить ${when}`;
  return r.auto ? `запишется само ${shortDate(r.due_date)}` : `до ${shortDate(r.due_date)}`;
}

function renderRecMonth(list) {
  state.recMonth = list;
  $('#rec-card').hidden = !list.length;
  const paid = list.filter((r) => r.paid).length;
  $('#rec-progress').textContent = `оплачено ${paid} из ${list.length}`;
  $('#rec-month').innerHTML = list.map((r) => `
    <button class="rec-row ${r.status}" data-id="${r.id}">
      <span class="ico">${iconOf('expense', r.category)}</span>
      <span class="main">
        <div class="name">${esc(r.name)}</div>
        <div class="sub">${esc(recStatusText(r))}</div>
      </span>
      <span class="sum">${fmt(r.paid ? r.paid.amount : r.amount)}</span>
      ${r.paid ? '<span class="paid-mark">✓</span>' : '<span class="pay-btn">Оплатить</span>'}
    </button>`).join('');
}

function renderRecList(list) {
  state.recAll = list;
  $('#rec-list').innerHTML = list.length
    ? list.map((r) => `
      <button class="rec-row" data-id="${r.id}">
        <span class="ico">${iconOf('expense', r.category)}</span>
        <span class="main">
          <div class="name">${esc(r.name)}</div>
          <div class="sub">каждое ${r.day}-е число${r.auto ? ' · записывается само' : ''}</div>
        </span>
        <span class="sum">${fmt(r.amount)}</span>
      </button>`).join('')
    : '<p class="hint">Пока нет обязательных платежей.</p>';
}

// оплата
const payDlg = $('#pay-dialog');
const payForm = $('#pay-form');
let paying = null;

$('#rec-month').addEventListener('click', (e) => {
  const id = Number(e.target.closest('.rec-row')?.dataset.id);
  const r = state.recMonth.find((x) => x.id === id);
  if (!r) return;
  if (r.paid) return openEditor(r.paid); // уже оплачено — можно поправить или удалить запись
  paying = r;
  $('#pay-title').textContent = `${iconOf('expense', r.category)} ${r.name}`;
  payForm.amount.value = Number(r.amount).toFixed(2).replace('.', ',');
  // в текущем месяце по умолчанию — сегодня, в другом — дата платежа
  payForm.date.value = state.month === todayIso().slice(0, 7) ? todayIso() : r.due_date;
  payDlg.showModal();
});
$('#pay-cancel').onclick = () => payDlg.close();
payForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const tx = await api(`recurring/${paying.id}/pay`, {
      method: 'POST',
      body: { month: state.month, amount: payForm.amount.value, date: payForm.date.value, member: state.member },
    });
    payDlg.close();
    state.freshIds.add(tx.id);
    await load();
    toast(`Оплачено: ${tx.note} ${signed(tx)}`, async () => {
      await api(`tx/${tx.id}`, { method: 'DELETE' });
      await load();
      toast('Отменено');
    });
  } catch (err) {
    toast(err.message);
  }
});

// настройка
const recDlg = $('#rec-editor');
const recForm = $('#rec-form');
let recEditing = null;

function openRecEditor(r) {
  recEditing = r || null;
  $('#rec-title').textContent = r ? 'Обязательный платёж' : 'Новый обязательный платёж';
  recForm.name.value = r?.name || '';
  recForm.amount.value = r ? Number(r.amount).toFixed(2).replace('.', ',') : '';
  recForm.category.innerHTML = categories.expense
    .map((c) => `<option value="${esc(c.name)}">${c.icon} ${esc(c.name)}</option>`).join('');
  recForm.category.value = r?.category || 'Дом и ЖКХ';
  if (!recForm.category.value) recForm.category.value = 'Другое';
  recForm.day.value = r?.day || new Date().getDate();
  recForm.auto.checked = r?.auto || false;
  $('#rec-delete').hidden = !r;
  recDlg.showModal();
  if (!r) recForm.name.focus();
}
$('#rec-add').onclick = () => openRecEditor(null);
$('#rec-list').addEventListener('click', (e) => {
  const id = Number(e.target.closest('.rec-row')?.dataset.id);
  const r = state.recAll.find((x) => x.id === id);
  if (r) openRecEditor(r);
});
$('#rec-cancel').onclick = () => recDlg.close();
$('#rec-delete').onclick = async () => {
  if (!confirm(`Удалить обязательный платёж «${recEditing.name}»?\nУже записанные оплаты останутся в истории.`)) return;
  recDlg.close();
  await api(`recurring/${recEditing.id}`, { method: 'DELETE' });
  await load();
  toast('Платёж удалён');
};
recForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    name: recForm.name.value,
    amount: recForm.amount.value,
    category: recForm.category.value,
    day: Number(recForm.day.value),
    auto: recForm.auto.checked,
  };
  try {
    recEditing
      ? await api(`recurring/${recEditing.id}`, { method: 'PUT', body })
      : await api('recurring', { method: 'POST', body });
    recDlg.close();
    await load();
    toast(recEditing ? 'Сохранено' : `Добавлен платёж «${body.name.trim()}»`);
  } catch (err) {
    toast(err.message);
  }
});

// ---------- управление категориями ----------
const catType = () => document.querySelector('input[name=cat-type]:checked').value;

function renderCategories() {
  $('#cat-list').innerHTML = categories[catType()].map((c) => c.name === 'Другое'
    ? `<span class="chip locked" title="Эту категорию удалить нельзя">${c.icon} ${esc(c.name)}</span>`
    : `<span class="chip">${c.icon} ${esc(c.name)}<button type="button" data-name="${esc(c.name)}" aria-label="Удалить «${esc(c.name)}»">×</button></span>`,
  ).join('');
}
document.querySelectorAll('input[name=cat-type]').forEach((r) => r.addEventListener('change', renderCategories));

$('#cat-list').addEventListener('click', async (e) => {
  const name = e.target.closest('button[data-name]')?.dataset.name;
  if (!name) return;
  const type = catType();
  if (!confirm(`Удалить категорию «${name}»?\nВсе её записи перейдут в «Другое».`)) return;
  try {
    const r = await api(`categories?type=${type}&name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    await load();
    toast(r.moved ? `Категория удалена, ${r.moved} зап. перенесено в «Другое»` : 'Категория удалена');
  } catch (err) {
    toast(err.message);
  }
});

$('#cat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const c = await api('categories', {
      method: 'POST',
      body: { type: catType(), name: $('#cat-name').value, icon: $('#cat-icon').value },
    });
    $('#cat-name').value = '';
    $('#cat-icon').value = '';
    await load();
    toast(`Добавлена категория ${c.icon} ${c.name}`);
  } catch (err) {
    toast(err.message);
  }
});

// ---------- старт ----------
async function start() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#member-name').value = state.member;
  $('#ai-status').textContent = state.config.ai
    ? '✅ Умное распознавание включено: можно диктовать несколько покупок и фотографировать чеки.'
    : 'ℹ️ Умное распознавание выключено: фразы разбираются по простым правилам, фото чеков недоступно.';
  await load();
}

(async () => {
  state.config = await api('config');
  money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: state.config.currency });
  if (!state.config.authed || !state.member) showLogin();
  else await start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})().catch((e) => toast(e.message));
