const state = { user: null, groups: [], groupId: null, members: [] };

const $ = (id) => document.getElementById(id);

// Sends a request to the server and always returns { ok, status, data }.
async function api(url, method = 'GET', body) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }
  try {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return { ok: false, status: 0, data: { error: 'Cannot reach the server. Is it running?' } };
  }
}

function showMessage(text, type = 'error') {
  const box = $('message');
  box.textContent = text;
  box.className = 'message ' + type;
  box.hidden = false;
}

function clearMessage() {
  $('message').hidden = true;
}

function formatMoney(cents) {
  return (cents / 100).toFixed(2) + ' PLN';
}

function todayString() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

// Creates an element with safe text (never inserts user text as HTML).
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/* ---------- Screens ---------- */

function showAuth() {
  state.user = null;
  $('auth-view').hidden = false;
  $('app-view').hidden = true;
  $('user-box').hidden = true;
}

async function showApp(user) {
  state.user = user;
  $('auth-view').hidden = true;
  $('app-view').hidden = false;
  $('user-box').hidden = false;
  $('user-name').textContent = user.name;
  await loadGroups();
}

/* ---------- Groups ---------- */

async function loadGroups() {
  const result = await api('/api/groups');
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not load groups.');
  }
  state.groups = result.data;
  renderGroups();

  const stillExists = state.groups.some((g) => g.id === state.groupId);
  if (!stillExists) {
    state.groupId = state.groups.length > 0 ? state.groups[0].id : null;
  }
  await selectGroup(state.groupId);
}

function renderGroups() {
  const list = $('group-list');
  list.replaceChildren();
  for (const group of state.groups) {
    const item = el('li');
    const button = el('button', group.name, group.id === state.groupId ? 'active' : '');
    button.type = 'button';
    button.addEventListener('click', () => selectGroup(group.id));
    item.appendChild(button);
    list.appendChild(item);
  }
}

async function selectGroup(groupId) {
  state.groupId = groupId;
  renderGroups();

  const hasGroup = groupId !== null;
  $('no-group').hidden = hasGroup;
  $('group-content').hidden = !hasGroup;
  if (!hasGroup) return;

  const group = state.groups.find((g) => g.id === groupId);
  $('group-title').textContent = group.name;

  const membersResult = await api('/api/groups/' + groupId + '/members');
  if (!membersResult.ok) {
    return showMessage(membersResult.data.error || 'Could not load members.');
  }
  state.members = membersResult.data;
  renderMembers();
  renderExpenseForm();
  await loadExpenses();
  await loadBalances();
}

function renderMembers() {
  const list = $('member-list');
  list.replaceChildren();
  for (const member of state.members) {
    list.appendChild(el('li', member.name + (member.is_admin ? ' (admin)' : '')));
  }
}

/* ---------- Expense form ---------- */

function isCurrentUserAdmin() {
  const me = state.members.find((member) => member.id === state.user.id);
  return Boolean(me && me.is_admin);
}

function renderExpenseForm() {
  $('expense-date').value = todayString();

  const admin = isCurrentUserAdmin();
  const hint = $('expense-hint');
  hint.hidden = admin;
  hint.textContent = 'Only the group admin can add expenses paid by other people. You can add your own expenses.';

  const paidBy = $('expense-paid-by');
  paidBy.replaceChildren();
  for (const member of state.members) {
    if (!admin && member.id !== state.user.id) continue;
    const option = el('option', member.name);
    option.value = member.id;
    if (member.id === state.user.id) option.selected = true;
    paidBy.appendChild(option);
  }

  const split = $('expense-split');
  split.replaceChildren();
  for (const member of state.members) {
    const label = el('label');
    const box = el('input');
    box.type = 'checkbox';
    box.value = member.id;
    box.checked = true;
    label.appendChild(box);
    label.appendChild(document.createTextNode(member.name));
    split.appendChild(label);
  }
}

/* ---------- Expense list ---------- */

async function loadExpenses() {
  const result = await api('/api/groups/' + state.groupId + '/expenses');
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not load expenses.');
  }
  renderExpenses(result.data);
}

function renderExpenses(expenses) {
  const body = $('expense-body');
  body.replaceChildren();

  $('no-expenses').hidden = expenses.length > 0;
  $('expense-table').hidden = expenses.length === 0;

  for (const expense of expenses) {
    const row = el('tr');
    row.appendChild(el('td', expense.date));
    row.appendChild(el('td', expense.description || '-', 'wrap'));
    row.appendChild(el('td', expense.paid_by_name));
    row.appendChild(el('td', formatMoney(expense.amount_cents), 'num'));
    row.appendChild(el('td', expense.shared_with || '-', 'wrap'));

    const receiptCell = el('td');
    if (expense.has_receipt) {
      const viewButton = el('button', 'View', 'ghost small');
      viewButton.type = 'button';
      viewButton.addEventListener('click', () => openReceipt(expense.id));
      receiptCell.appendChild(viewButton);
    } else {
      receiptCell.textContent = '-';
    }
    row.appendChild(receiptCell);
    body.appendChild(row);
  }
}

/* ---------- Receipt photos ---------- */

// Shrinks a photo in the browser (max 1600 px, JPEG) before uploading it.
// Phone photos are several MB; after this they are usually 200-500 KB.
async function prepareReceipt(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or WEBP image.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('This image could not be read.'));
      img.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openReceipt(expenseId) {
  $('receipt-img').src = '/api/groups/' + state.groupId + '/expenses/' + expenseId + '/receipt';
  $('receipt-dialog').showModal();
}

/* ---------- Dashboard (debts) ---------- */

async function loadBalances() {
  const result = await api('/api/groups/' + state.groupId + '/balances');
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not load debts.');
  }
  renderDashboard(result.data);
}

// "You owe Anna" / "Bartek owes you" / "Bartek owes Czarek"
function debtSentence(debt) {
  const me = state.user.id;
  const who = debt.from_id === me ? 'You' : debt.from_name;
  const verb = debt.from_id === me ? ' owe ' : ' owes ';
  const toWhom = debt.to_id === me ? 'you' : debt.to_name;
  return who + verb + toWhom;
}

function renderDashboard(summary) {
  $('total-owe').textContent = formatMoney(summary.totals.you_owe_cents);
  $('total-owed').textContent = formatMoney(summary.totals.owed_to_you_cents);

  // Who owes whom (net, per pair of people)
  const debtList = $('debt-list');
  debtList.replaceChildren();
  $('no-debts').hidden = summary.debts.length > 0;
  for (const debt of summary.debts) {
    const item = el('li', undefined, 'debt-row');
    item.appendChild(el('span', debtSentence(debt)));
    item.appendChild(el('strong', formatMoney(debt.amount_cents), 'num'));
    debtList.appendChild(item);
  }

  // Balance per person (+ means others owe them)
  const balanceList = $('balance-list');
  balanceList.replaceChildren();
  for (const person of summary.balances) {
    const sign = person.balance_cents > 0 ? '+' : '';
    balanceList.appendChild(el('li', person.name + ': ' + sign + formatMoney(person.balance_cents)));
  }

  renderPaidChart(summary.paid);
}

// Bar chart: one column per person, height = share of the biggest total.
function renderPaidChart(paid) {
  const chart = $('paid-chart');
  chart.replaceChildren();
  const max = Math.max(1, ...paid.map((person) => person.paid_cents));

  for (const person of paid) {
    const column = el('div', undefined, 'chart-col');
    column.appendChild(el('span', formatMoney(person.paid_cents), 'chart-value'));

    const track = el('div', undefined, 'chart-track');
    const bar = el('div', undefined, 'chart-bar');
    bar.style.height = (person.paid_cents / max) * 100 + '%';
    track.appendChild(bar);
    column.appendChild(track);

    column.appendChild(el('span', person.name, 'chart-name'));
    chart.appendChild(column);
  }
}

/* ---------- Event handlers ---------- */

function setAuthTab(tab) {
  const isLogin = tab === 'login';
  $('login-form').hidden = !isLogin;
  $('register-form').hidden = isLogin;
  $('tab-login').classList.toggle('active', isLogin);
  $('tab-register').classList.toggle('active', !isLogin);
  clearMessage();
}

$('tab-login').addEventListener('click', () => setAuthTab('login'));
$('tab-register').addEventListener('click', () => setAuthTab('register'));

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const result = await api('/api/login', 'POST', {
    email: $('login-email').value,
    password: $('login-password').value,
  });
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not log in.');
  }
  $('login-form').reset();
  await showApp(result.data);
});

$('register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const result = await api('/api/register', 'POST', {
    name: $('register-name').value,
    email: $('register-email').value,
    password: $('register-password').value,
  });
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not register.');
  }
  $('register-form').reset();
  await showApp(result.data);
});

$('logout-btn').addEventListener('click', async () => {
  await api('/api/logout', 'POST', {});
  state.groups = [];
  state.groupId = null;
  state.members = [];
  clearMessage();
  showAuth();
});

$('group-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const result = await api('/api/groups', 'POST', { name: $('group-name').value });
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not create the group.');
  }
  $('group-form').reset();
  state.groupId = result.data.id;
  await loadGroups();
});

$('member-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const result = await api('/api/groups/' + state.groupId + '/members', 'POST', {
    email: $('member-email').value,
  });
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not add the roommate.');
  }
  $('member-form').reset();
  showMessage(result.data.name + ' was added to the group.', 'ok');
  await selectGroup(state.groupId);
});

$('expense-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();

  const splitBetween = Array.from($('expense-split').querySelectorAll('input:checked')).map((box) =>
    Number(box.value)
  );

  const saveButton = event.submitter;
  if (saveButton) saveButton.disabled = true;

  let receipt;
  const file = $('expense-receipt').files[0];
  if (file) {
    try {
      receipt = await prepareReceipt(file);
    } catch (error) {
      if (saveButton) saveButton.disabled = false;
      return showMessage(error.message);
    }
  }

  const result = await api('/api/groups/' + state.groupId + '/expenses', 'POST', {
    description: $('expense-description').value,
    amount: $('expense-amount').value,
    date: $('expense-date').value,
    paidBy: Number($('expense-paid-by').value),
    splitBetween: splitBetween,
    receipt: receipt,
  });
  if (saveButton) saveButton.disabled = false;
  if (!result.ok) {
    return showMessage(result.data.error || 'Could not save the expense.');
  }

  $('expense-description').value = '';
  $('expense-amount').value = '';
  $('expense-receipt').value = '';
  showMessage('Expense saved.', 'ok');
  await loadExpenses();
  await loadBalances();
});

/* ---------- Theme ---------- */

$('theme-select').value = getSavedTheme();
$('theme-select').addEventListener('change', (event) => {
  applyTheme(event.target.value, true);
});

/* ---------- Start ---------- */

(async function init() {
  setAuthTab('login');
  const result = await api('/api/me');
  if (result.ok) {
    await showApp(result.data);
  } else {
    showAuth();
  }
})();