'use strict';

// ══════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════
let currentUser    = null;
let tempUserId     = null;
let allReports     = [];
let productCatalog = [];
let lastSnapshot   = null;
let lastReportId   = null;
let lastReportData = null;  // полные данные последнего отчёта для копирования

// Русские имена операторов
const RU_NAMES = {
  gulnaz:    'Гульназ',
  anel:      'Анэль',
  beka:      'Бека',
  sharingan: 'Sharingan'
};
function ruName(username) {
  return RU_NAMES[username?.toLowerCase()] || username || '';
}

// ══════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  bindEvents();
});

function bindEvents() {
  // Auth
  $('login-form').addEventListener('submit', handleLogin);
  $('set-password-form').addEventListener('submit', handleSetPassword);
  $('logout-btn').addEventListener('click', handleLogout);
  $('admin-logout-btn').addEventListener('click', handleLogout);

  // Report
  $('report-form').addEventListener('submit', handleReportSubmit);
  $('add-debt-btn').addEventListener('click', addDebtRow);
  $('add-return-btn').addEventListener('click', addReturnRow);
  $('close-result-btn').addEventListener('click', closeResultModal);

  // Live calc
  ['total-cash','qr-payment','cash-payment'].forEach(id =>
    $(id).addEventListener('input', updateLiveCalc)
  );

  // Shift type → auto time
  $('shift-type').addEventListener('change', () => {
    const t = $('shift-type').value;
    $('shift-start').value = t === 'день' ? '08:00' : '20:00';
    $('shift-end').value   = t === 'день' ? '20:00' : '08:00';
  });
  $('shift-date').valueAsDate = new Date();

  // Tabs operator
  document.querySelectorAll('#operator-screen .tab-btn').forEach(btn =>
    btn.addEventListener('click', () => switchTab(btn, '#operator-screen'))
  );

  // Tabs admin
  document.querySelectorAll('#admin-screen .tab-btn').forEach(btn =>
    btn.addEventListener('click', () => switchTab(btn, '#admin-screen'))
  );

  // Goods save
  $('save-goods-btn').addEventListener('click', handleSaveGoods);

  // Admin users
  $('add-user-form').addEventListener('submit', handleAddUser);
  $('filter-operator').addEventListener('input', renderAdminReports);
  $('filter-result').addEventListener('change', renderAdminReports);

  // Admin products
  $('show-add-product-btn').addEventListener('click', () => {
    $('add-product-form-wrap').classList.toggle('hidden');
  });
  $('cancel-product-btn').addEventListener('click', () => {
    $('add-product-form-wrap').classList.add('hidden');
  });
  $('save-product-btn').addEventListener('click', handleAddProduct);

  // Goods modal close
  $('close-goods-modal').addEventListener('click', () =>
    $('goods-modal').classList.add('hidden')
  );
  $('goods-modal').addEventListener('click', e => {
    if (e.target === $('goods-modal')) $('goods-modal').classList.add('hidden');
  });
}

// ══════════════════════════════════════════════
// TABS
// ══════════════════════════════════════════════
function switchTab(btn, screenSelector) {
  const screen = document.querySelector(screenSelector);
  screen.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  screen.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  $(btn.dataset.tab).classList.add('active');

  // Lazy load goods tab
  if (btn.dataset.tab === 'tab-goods') renderGoodsForm();
}

// ══════════════════════════════════════════════
// AUTH
// ══════════════════════════════════════════════
async function checkAuth() {
  try {
    const data = await api('GET', '/api/auth/check');
    if (data.authenticated) { currentUser = data.user; showDashboard(); }
    else showScreen('login-screen');
  } catch { showScreen('login-screen'); }
}

async function handleLogin(e) {
  e.preventDefault();
  const username = $('username').value.trim().toLowerCase();
  const password = $('password').value;
  const remember = $('remember-me').checked;
  try {
    const data = await api('POST', '/api/auth/login', { username, password, remember });
    if (data.firstLogin) {
      tempUserId = data.userId;
      currentUser = { id: data.userId, username: data.username, role: data.role };
      showScreen('first-login-screen');
    } else if (data.success) {
      currentUser = data.user; showDashboard();
    } else { setError('login-error', data.error || 'Ошибка входа'); }
  } catch { setError('login-error', 'Ошибка соединения'); }
}

async function handleSetPassword(e) {
  e.preventDefault();
  const password        = $('new-password').value;
  const confirmPassword = $('confirm-password').value;
  const remember        = $('remember-me-first').checked;
  if (password !== confirmPassword) return setError('set-password-error', 'Пароли не совпадают');
  if (password.length < 4)         return setError('set-password-error', 'Минимум 4 символа');
  try {
    const data = await api('POST', '/api/auth/set-password', { userId: tempUserId, password, remember });
    if (data.success) { currentUser = data.user; showDashboard(); }
    else setError('set-password-error', data.error || 'Ошибка');
  } catch { setError('set-password-error', 'Ошибка соединения'); }
}

async function handleLogout() {
  await api('POST', '/api/auth/logout');
  currentUser = null;
  showScreen('login-screen');
  $('username').value = '';
  $('password').value = '';
}

// ══════════════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════════════
async function showDashboard() {
  if (currentUser.role === 'admin') {
    $('admin-name').textContent = currentUser.username;
    showScreen('admin-screen');
    loadAllReports();
    loadUsers();
    loadAdminProducts();
  } else {
    $('user-name').textContent = currentUser.username;
    showScreen('operator-screen');
    // Загружаем каталог товаров и последний снимок
    await Promise.all([loadCatalog(), loadLastSnapshot()]);
    loadReports();
  }
}

// ══════════════════════════════════════════════
// LIVE CALC
// ══════════════════════════════════════════════
function updateLiveCalc() {
  const total   = num($('total-cash').value);
  const qr      = num($('qr-payment').value);
  const cash    = num($('cash-payment').value);
  const debts   = collectDebts().reduce((s, d) => s + d.amount, 0);
  const returns = collectReturns().reduce((s, r) => s + r.amount, 0);

  $('prev-total').textContent = total ? fmt(total) : '—';
  $('prev-qr').textContent    = qr    ? fmt(qr)    : '—';
  $('prev-cash').textContent  = cash  ? fmt(cash)  : '—';

  if (debts > 0)   { $('prev-debts-row').style.display = ''; $('prev-debts').textContent = fmt(debts); }
  else               $('prev-debts-row').style.display = 'none';
  if (returns > 0) { $('prev-returns-row').style.display = ''; $('prev-returns').textContent = fmt(returns); }
  else               $('prev-returns-row').style.display = 'none';

  const result = total - qr - cash - debts - returns;
  const el = $('prev-result');
  if (!total && !qr && !cash) { el.textContent = '—'; el.className = 'calc-result-val'; return; }

  if (result === 0)      { el.textContent = 'Ровно ✓';                          el.className = 'calc-result-val green'; }
  else if (result < 0)   { el.textContent = `+${fmt(Math.abs(result))} (излишек)`;  el.className = 'calc-result-val yellow'; }
  else                   { el.textContent = `-${fmt(result)} (недостача)`;       el.className = 'calc-result-val red'; }
}

// ══════════════════════════════════════════════
// DEBT / RETURN ROWS
// ══════════════════════════════════════════════
function addDebtRow() {
  const row = document.createElement('div');
  row.className = 'inline-row';
  row.innerHTML = `
    <input type="text"   placeholder="Имя должника" class="debt-name">
    <input type="number" placeholder="Сумма" class="debt-amount" min="0">
    <button type="button" class="btn btn-danger btn-xs" onclick="this.closest('.inline-row').remove();updateLiveCalc()">✕</button>
  `;
  row.querySelector('.debt-amount').addEventListener('input', updateLiveCalc);
  $('debts-container').appendChild(row);
}

function addReturnRow() {
  const row = document.createElement('div');
  row.className = 'inline-row';
  row.innerHTML = `
    <input type="text"   placeholder="Описание" class="return-desc">
    <input type="number" placeholder="Сумма" class="return-amount" min="0">
    <button type="button" class="btn btn-danger btn-xs" onclick="this.closest('.inline-row').remove();updateLiveCalc()">✕</button>
  `;
  row.querySelector('.return-amount').addEventListener('input', updateLiveCalc);
  $('returns-container').appendChild(row);
}

function collectDebts() {
  return [...document.querySelectorAll('#debts-container .inline-row')]
    .map(r => ({ debtorName: r.querySelector('.debt-name').value.trim(), amount: num(r.querySelector('.debt-amount').value) }))
    .filter(d => d.debtorName && d.amount > 0);
}
function collectReturns() {
  return [...document.querySelectorAll('#returns-container .inline-row')]
    .map(r => ({ description: r.querySelector('.return-desc').value.trim(), amount: num(r.querySelector('.return-amount').value) }))
    .filter(r => r.description && r.amount > 0);
}

// ══════════════════════════════════════════════
// SUBMIT REPORT
// ══════════════════════════════════════════════
async function handleReportSubmit(e) {
  e.preventDefault();
  const totalCash   = num($('total-cash').value);
  const qrPayment   = num($('qr-payment').value);
  const cashPayment = num($('cash-payment').value);
  if (!totalCash) return alert('Введи общую кассу');

  const payload = {
    operatorId:   currentUser.id,
    operatorName: currentUser.username,
    shiftType:    $('shift-type').value,
    shiftDate:    $('shift-date').value,
    shiftStart:   $('shift-start').value,
    shiftEnd:     $('shift-end').value,
    totalCash, qrPayment, cashPayment,
    debts:   collectDebts(),
    returns: collectReturns()
  };

  try {
    const data = await api('POST', '/api/reports', payload);
    if (data.success) {
      lastReportId   = data.reportId;
      lastReportData = { ...payload, result: data.result, resultText: data.resultText };
      showResultModal(data, payload);
    }
  } catch { alert('Ошибка при отправке отчёта'); }
}

// ══════════════════════════════════════════════
// RESULT MODAL
// ══════════════════════════════════════════════
const MEMES = {
  even:     ['🎯','💎','🏆','✅','🤝'],
  surplus:  ['💰','🤑','😏','👀','🤔'],
  shortage: ['😱','💀','🚨','😰','☠️']
};

function showResultModal(data, payload) {
  const { result, resultText } = data;
  const totalDebts   = payload.debts.reduce((s, d) => s + d.amount, 0);
  const totalReturns = payload.returns.reduce((s, r) => s + r.amount, 0);

  const memeSet   = result === 0 ? MEMES.even : result < 0 ? MEMES.surplus : MEMES.shortage;
  const colorCls  = result === 0 ? 'green'    : result < 0 ? 'yellow'      : 'red';
  const meme      = memeSet[Math.floor(Math.random() * memeSet.length)];

  $('modal-meme').textContent   = meme;
  $('modal-status').textContent = result === 0 ? 'Касса сошлась!' : result < 0 ? 'Излишек' : 'Недостача';
  $('modal-amount').textContent = result === 0 ? '±0 ₸' : `${result < 0 ? '+' : '-'}${fmt(Math.abs(result))} ₸`;
  $('modal-amount').className   = `modal-amount ${colorCls}`;

  let partsStr = `${fmt(payload.totalCash)} − ${fmt(payload.qrPayment)} − ${fmt(payload.cashPayment)}`;
  if (totalDebts   > 0) partsStr += ` − ${fmt(totalDebts)}`;
  if (totalReturns > 0) partsStr += ` − ${fmt(totalReturns)}`;
  partsStr += ` = ${result}`;

  let html = `
    <div class="breakdown-row"><span>Общая касса</span><strong>${fmt(payload.totalCash)} ₸</strong></div>
    <div class="breakdown-row"><span>QR</span><strong>${fmt(payload.qrPayment)} ₸</strong></div>
    <div class="breakdown-row"><span>Наличные</span><strong>${fmt(payload.cashPayment)} ₸</strong></div>
  `;
  if (totalDebts   > 0) html += `<div class="breakdown-row"><span>Долги</span><strong>${fmt(totalDebts)} ₸</strong></div>`;
  if (totalReturns > 0) html += `<div class="breakdown-row"><span>Возвраты</span><strong>${fmt(totalReturns)} ₸</strong></div>`;
  html += `<div class="breakdown-divider"></div><div class="breakdown-formula">${partsStr}</div>`;
  $('modal-breakdown').innerHTML = html;

  $('result-modal').classList.remove('hidden');
}

// ══════════════════════════════════════════════
// GENERATE & COPY TEXT REPORT
// ══════════════════════════════════════════════
async function generateReportText() {
  const d = lastReportData;
  if (!d) return '';

  const dateStr    = d.shiftDate || '';
  const operatorRu = ruName(d.operatorName);
  const shiftRu    = d.shiftType === 'ночь' ? 'ночь' : 'день';
  const timeStr    = `${d.shiftStart || '08:00'}-${d.shiftEnd || '20:00'}`;

  const lines = [];
  lines.push(`${dateStr} ${operatorRu} ${shiftRu}`);
  lines.push('');
  lines.push('——————————————');
  lines.push(timeStr);
  lines.push('');
  lines.push(`Общая касса ${fmt(d.totalCash)}`);
  lines.push('');
  lines.push(`Оплата безнал ${fmt(d.qrPayment)}`);
  lines.push('');
  lines.push(`Оплата нал ${fmt(d.cashPayment)}`);

  // Товары из сохранённого снимка
  if (lastReportId) {
    try {
      const items = await api('GET', `/api/products/snapshot/${lastReportId}`);
      if (items.length) {
        const cats = {};
        items.forEach(it => {
          if (!cats[it.category]) cats[it.category] = [];
          cats[it.category].push(it);
        });
        for (const [cat, prods] of Object.entries(cats)) {
          lines.push('');
          lines.push(cat === 'БАР' ? 'Наличие бара:' : `${cat}:`);
          lines.push('');
          prods.forEach(p => {
            lines.push(`${p.name}${p.unit ? ' ' + p.unit : ''}-${p.quantity}`);
          });
        }
      }
    } catch { /* нет товаров */ }
  }

  // Долги
  if (d.debts && d.debts.length) {
    lines.push('');
    lines.push('——————————————');
    lines.push('Долг:');
    d.debts.forEach(debt => lines.push(`${debt.debtorName} ${fmt(debt.amount)}`));
  }

  // Возвраты/компенсации
  if (d.returns && d.returns.length) {
    if (!d.debts || !d.debts.length) {
      lines.push('');
      lines.push('——————————————');
    }
    lines.push('Компенсации:');
    d.returns.forEach(r => lines.push(`${r.description} ${fmt(r.amount)}`));
  }

  lines.push('');
  lines.push('——————————————');
  lines.push(`Итог: ${d.resultText}`);

  return lines.join('\n');
}

async function copyReportText() {
  const btn = $('copy-report-btn');
  btn.textContent = '⏳';
  btn.disabled    = true;

  try {
    const text = await generateReportText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // fallback для мобильных
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
    }
    btn.textContent = '✅ Скопировано!';
    setTimeout(() => { btn.textContent = '📋 Скопировать отчёт'; btn.disabled = false; }, 2500);
  } catch (e) {
    btn.textContent = '❌ Ошибка'; btn.disabled = false;
  }
}

function closeResultModal() {
  $('result-modal').classList.add('hidden');
  $('report-form').reset();
  $('debts-container').innerHTML = '';
  $('returns-container').innerHTML = '';
  $('shift-date').valueAsDate = new Date();
  updateLiveCalc();
  loadReports();
  // Переключаем на вкладку товаров чтобы оператор сразу заполнил
  if (lastReportId) {
    const btn = document.querySelector('#operator-screen .tab-btn[data-tab="tab-goods"]');
    if (btn) switchTab(btn, '#operator-screen');
  }
}

// ══════════════════════════════════════════════
// GOODS — CATALOG LOAD
// ══════════════════════════════════════════════
async function loadCatalog() {
  try {
    productCatalog = await api('GET', '/api/products/catalog');
  } catch { productCatalog = []; }
}

async function loadLastSnapshot() {
  try {
    const data = await api('GET', '/api/products/last-snapshot');
    lastSnapshot = data.snapshot; // null если нет
    if (lastSnapshot) {
      $('goods-prev-info').textContent =
        `Предыдущие остатки: ${lastSnapshot.operatorName} ${lastSnapshot.shiftDate}`;
    } else {
      $('goods-prev-info').textContent = 'Первая смена — прошлых данных нет';
    }
  } catch { lastSnapshot = null; }
}

// ══════════════════════════════════════════════
// GOODS — RENDER FORM
// ══════════════════════════════════════════════
function renderGoodsForm() {
  const wrap = $('goods-form-wrap');
  if (!productCatalog.length) {
    wrap.innerHTML = '<p style="color:var(--text3);text-align:center;padding:2rem">Каталог товаров пуст. Попроси администратора добавить товары.</p>';
    return;
  }

  // Строим карту предыдущих остатков
  const prevMap = {};
  if (lastSnapshot) {
    lastSnapshot.items.forEach(it => { prevMap[it.product_id] = it.quantity; });
  }

  // Группируем по категориям
  const categories = {};
  productCatalog.forEach(p => {
    if (!categories[p.category]) categories[p.category] = [];
    categories[p.category].push(p);
  });

  let html = '';
  for (const [cat, products] of Object.entries(categories)) {
    html += `<div class="goods-category-block">
      <div class="goods-category-title">${cat}</div>
      <div class="goods-grid">`;

    products.forEach(p => {
      const prevQty   = prevMap[p.id] ?? null;
      const prevBadge = prevQty !== null
        ? `<span class="diff-badge same">было: ${prevQty}</span>`
        : '';

      html += `
        <div class="goods-item" id="gi-${p.id}">
          <span class="goods-item-name">${p.name}</span>
          ${p.unit ? `<span class="goods-item-unit">${p.unit}</span>` : ''}
          <input type="number" id="qty-${p.id}" value="" placeholder="0" min="0"
            data-product="${p.id}" data-prev="${prevQty ?? ''}">
          ${prevBadge}
        </div>`;
    });

    html += `</div></div>`;
  }

  wrap.innerHTML = html;

  // Навешиваем live diff coloring
  wrap.querySelectorAll('input[data-product]').forEach(inp => {
    inp.addEventListener('input', () => updateGoodsDiff(inp));
  });
}

function updateGoodsDiff(inp) {
  const item    = inp.closest('.goods-item');
  const prev    = inp.dataset.prev !== '' ? parseInt(inp.dataset.prev) : null;
  const current = inp.value !== '' ? parseInt(inp.value) : null;

  item.classList.remove('diff-ok','diff-warn','diff-bad');
  const badge = item.querySelector('.diff-badge');

  if (prev === null || current === null) return;

  const diff = current - prev;
  if (diff === 0) {
    item.classList.add('diff-ok');
    if (badge) { badge.textContent = `= ${prev}`; badge.className = 'diff-badge same'; }
  } else if (diff > 0) {
    item.classList.add('diff-warn');
    if (badge) { badge.textContent = `+${diff}`; badge.className = 'diff-badge up'; }
  } else {
    item.classList.add('diff-bad');
    if (badge) { badge.textContent = `${diff}`; badge.className = 'diff-badge down'; }
  }
}

// ══════════════════════════════════════════════
// GOODS — SAVE
// ══════════════════════════════════════════════
async function handleSaveGoods() {
  if (!lastReportId) {
    // Пробуем взять последний отчёт этого оператора
    const reports = await api('GET', '/api/reports').catch(() => []);
    const mine    = reports.filter(r => r.operator_id === currentUser.id);
    if (!mine.length) {
      alert('Сначала заполни и отправь кассовый отчёт!');
      return;
    }
    lastReportId = mine[0].id;
  }

  const items = [];
  document.querySelectorAll('input[data-product]').forEach(inp => {
    const qty = inp.value !== '' ? parseInt(inp.value) : 0;
    items.push({ productId: parseInt(inp.dataset.product), quantity: qty });
  });

  if (!items.length) { alert('Нет товаров для сохранения'); return; }

  try {
    // Сохраняем через report_items — сначала удаляем старые по reportId
    await api('POST', '/api/products/save-snapshot', {
      reportId: lastReportId,
      items
    });

    // Обновляем snapshot
    await loadLastSnapshot();
    renderGoodsForm();

    // Показываем уведомление
    showToast('✅ Остатки сохранены');
  } catch (e) { alert('Ошибка сохранения: ' + e.message); }
}

// ══════════════════════════════════════════════
// REPORTS — OPERATOR
// ══════════════════════════════════════════════
async function loadReports() {
  try {
    const reports = await api('GET', '/api/reports');
    const mine    = reports.filter(r => r.operator_id === currentUser.id);
    $('history-count').textContent = mine.length ? `${mine.length} отчётов` : '';
    $('reports-list').innerHTML    = mine.length
      ? mine.map(r => reportCard(r, false)).join('')
      : emptyState('📋', 'Отчётов пока нет');
  } catch { $('reports-list').innerHTML = emptyState('⚠️', 'Ошибка загрузки'); }
}

// ══════════════════════════════════════════════
// REPORTS — ADMIN
// ══════════════════════════════════════════════
async function loadAllReports() {
  try {
    allReports = await api('GET', '/api/reports');
    renderAdminReports();
  } catch { $('admin-reports-list').innerHTML = emptyState('⚠️', 'Ошибка'); }
}

function renderAdminReports() {
  const opFilter  = $('filter-operator').value.toLowerCase();
  const resFilter = $('filter-result').value;

  let filtered = allReports;
  if (opFilter)  filtered = filtered.filter(r => r.operator_name.toLowerCase().includes(opFilter));
  if (resFilter) filtered = filtered.filter(r => r.result_text.startsWith(resFilter));

  $('admin-reports-list').innerHTML = filtered.length
    ? filtered.map(r => reportCard(r, true)).join('')
    : emptyState('🔍', 'Нет отчётов по фильтру');
}

function reportCard(r, isAdmin = false) {
  const badgeClass = r.result === 0 ? 'badge-green' : r.result < 0 ? 'badge-yellow' : 'badge-red';
  const debts   = safeJson(r.debts);
  const returns = safeJson(r.returns);
  const items   = safeJson(r.items);

  const timeStr = (r.shift_start && r.shift_end)
    ? `${r.shift_start} – ${r.shift_end}`
    : r.shift_type === 'день' ? '08:00 – 20:00' : '20:00 – 08:00';

  let extrasHtml = '';
  if (debts.length > 0)
    extrasHtml += `<div>Долги: ${debts.map(d => `${d.debtor_name} ${fmt(d.amount)}₸`).join(', ')}</div>`;
  if (returns.length > 0)
    extrasHtml += `<div>Возвраты: ${returns.map(ret => `${ret.description} ${fmt(ret.amount)}₸`).join(', ')}</div>`;

  const goodsBadge = items.length > 0
    ? `<button class="btn btn-ghost btn-xs" onclick="showGoodsModal(${r.id},'${r.operator_name} ${r.shift_date}')">📦 ${items.length} поз.</button>`
    : `<span style="font-size:0.75rem;color:var(--text3)">📦 нет товаров</span>`;

  return `
    <div class="report-item">
      <div class="report-item-top">
        <div class="report-item-meta">
          ${isAdmin ? `<span class="report-item-operator">${r.operator_name}</span>` : ''}
          <span class="report-item-date">${r.shift_date}</span>
          <span class="report-item-time">${timeStr}</span>
          <span class="report-item-time" style="color:var(--text2)">${r.shift_type}</span>
        </div>
        <span class="badge ${badgeClass}">${r.result_text}</span>
      </div>
      <div class="report-item-numbers">
        <span>Касса <strong>${fmt(r.total_cash)}₸</strong></span>
        <span>QR <strong>${fmt(r.qr_payment)}₸</strong></span>
        <span>Нал <strong>${fmt(r.cash_payment)}₸</strong></span>
      </div>
      ${extrasHtml ? `<div class="report-item-extra">${extrasHtml}</div>` : ''}
      <div style="margin-top:0.6rem;display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap">
        ${goodsBadge}
        ${isAdmin ? `<button class="btn btn-danger btn-xs" onclick="deleteReport(${r.id})">Удалить</button>` : ''}
      </div>
    </div>`;
}

// ══════════════════════════════════════════════
// GOODS MODAL — просмотр остатков отчёта
// ══════════════════════════════════════════════
async function showGoodsModal(reportId, title) {
  $('goods-modal-title').textContent = `📦 ${title}`;
  $('goods-modal-body').innerHTML = '<div style="text-align:center;padding:2rem;color:var(--text3)">Загрузка...</div>';
  $('goods-modal').classList.remove('hidden');

  try {
    const items = await api('GET', `/api/products/snapshot/${reportId}`);
    if (!items.length) {
      $('goods-modal-body').innerHTML = emptyState('📦', 'Товары не заполнены');
      return;
    }

    // Группируем по категориям
    const cats = {};
    items.forEach(it => {
      if (!cats[it.category]) cats[it.category] = [];
      cats[it.category].push(it);
    });

    let html = '';
    for (const [cat, prods] of Object.entries(cats)) {
      html += `<div class="goods-compare-block">
        <div class="goods-compare-title">${cat}</div>`;
      prods.forEach(p => {
        const qtyColor = p.quantity === 0 ? 'var(--text3)' : 'var(--text)';
        html += `
          <div class="goods-compare-row">
            <span class="goods-compare-name">${p.name}${p.unit ? ` <span style="color:var(--text3);font-size:0.75rem">${p.unit}</span>` : ''}</span>
            <span class="goods-compare-qty" style="color:${qtyColor}">${p.quantity}</span>
          </div>`;
      });
      html += `</div>`;
    }

    $('goods-modal-body').innerHTML = html;
  } catch {
    $('goods-modal-body').innerHTML = emptyState('⚠️', 'Ошибка загрузки');
  }
}

// ══════════════════════════════════════════════
// ADMIN — USERS
// ══════════════════════════════════════════════
async function loadUsers() {
  try {
    const users = await api('GET', '/api/users');
    $('users-list').innerHTML = users.map(u => `
      <div class="user-item">
        <div class="user-item-info">
          <span class="user-item-name">${u.username}</span>
          <span class="user-role-badge">${u.role}</span>
        </div>
        ${u.role !== 'admin'
          ? `<button class="btn btn-danger btn-xs" onclick="deleteUser(${u.id},'${u.username}')">Удалить</button>`
          : ''}
      </div>`).join('');
  } catch { $('users-list').innerHTML = '<p style="color:var(--text3)">Ошибка</p>'; }
}

async function handleAddUser(e) {
  e.preventDefault();
  const username = $('new-username').value.trim().toLowerCase();
  if (!username) return;
  try {
    const data = await api('POST', '/api/users', { username, role: 'operator' });
    if (data.success) { $('new-username').value = ''; loadUsers(); }
    else alert(data.error || 'Ошибка');
  } catch { alert('Ошибка соединения'); }
}

async function deleteUser(id, username) {
  if (!confirm(`Удалить ${username}?`)) return;
  try { await api('DELETE', `/api/users/${id}`); loadUsers(); }
  catch { alert('Ошибка'); }
}

async function deleteReport(id) {
  if (!confirm('Удалить отчёт?')) return;
  try {
    await api('DELETE', `/api/reports/${id}`);
    allReports = allReports.filter(r => r.id !== id);
    renderAdminReports();
  } catch { alert('Ошибка'); }
}

// ══════════════════════════════════════════════
// ADMIN — PRODUCTS
// ══════════════════════════════════════════════
async function loadAdminProducts() {
  try {
    const products = await api('GET', '/api/products/catalog/all');
    renderAdminProductsList(products);
  } catch { $('admin-products-list').innerHTML = emptyState('⚠️', 'Ошибка'); }
}

function renderAdminProductsList(products) {
  const cats = {};
  products.forEach(p => {
    if (!cats[p.category]) cats[p.category] = [];
    cats[p.category].push(p);
  });

  let html = '';
  for (const [cat, prods] of Object.entries(cats)) {
    html += `<div class="product-category-group">
      <div class="product-category-label">${cat}</div>`;
    prods.forEach(p => {
      html += `
        <div class="product-item ${p.active ? '' : 'inactive'}">
          <span class="product-item-name">${p.name}</span>
          <span class="product-item-unit">${p.unit}</span>
          <span class="product-item-cat">${p.category}</span>
          <div style="display:flex;gap:0.4rem">
            ${p.active
              ? `<button class="btn btn-danger btn-xs" onclick="toggleProduct(${p.id},0)">Скрыть</button>`
              : `<button class="btn btn-ghost btn-xs" onclick="toggleProduct(${p.id},1)">Вернуть</button>`}
          </div>
        </div>`;
    });
    html += `</div>`;
  }

  $('admin-products-list').innerHTML = html || emptyState('📦', 'Нет товаров');
}

async function handleAddProduct() {
  const name     = $('new-product-name').value.trim();
  const unit     = $('new-product-unit').value.trim();
  const category = $('new-product-category').value;
  if (!name) return alert('Введи название');

  try {
    const data = await api('POST', '/api/products/catalog', { name, unit, category });
    if (data.success) {
      $('new-product-name').value = '';
      $('new-product-unit').value = '';
      $('add-product-form-wrap').classList.add('hidden');
      loadAdminProducts();
    } else alert(data.error);
  } catch { alert('Ошибка'); }
}

async function toggleProduct(id, active) {
  try {
    await api('PATCH', `/api/products/catalog/${id}`, { active });
    loadAdminProducts();
  } catch { alert('Ошибка'); }
}

// ══════════════════════════════════════════════
// TOAST
// ══════════════════════════════════════════════
function showToast(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = `
    position:fixed; bottom:1.5rem; left:50%; transform:translateX(-50%);
    background:var(--bg2); border:1px solid var(--border2); border-radius:50px;
    padding:0.6rem 1.5rem; font-size:0.88rem; color:var(--text);
    box-shadow:0 8px 24px rgba(0,0,0,.4); z-index:9999;
    animation: fadeInUp .3s ease both;
  `;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// ══════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════
function $(id)         { return document.getElementById(id); }
function num(v)        { return parseInt(v) || 0; }
function fmt(n)        { return Number(n).toLocaleString('ru-RU'); }
function safeJson(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try { return JSON.parse(val); } catch { return []; }
}
function emptyState(icon, text) {
  return `<div class="empty-state"><span>${icon}</span>${text}</div>`;
}
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}
function setError(id, msg) {
  const el = $(id);
  el.textContent = msg;
  setTimeout(() => { el.textContent = ''; }, 4000);
}
async function api(method, url, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' }, credentials: 'include' };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  return res.json();
}
