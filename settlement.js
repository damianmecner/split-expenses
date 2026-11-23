// Settlement logic: calculates who owes whom.
// It works on plain data (no database, no server), so it is easy to test.
//
// Input "rows" = unsettled debts, one row per (debtor, creditor):
// { debtor_id, debtor_name, creditor_id, creditor_name, amount_cents }

// Net debt between each pair of people. If A owes B 30 and B owes A 10,
// the result is one debt: A owes B 20.
function netDebts(rows) {
  const pairs = new Map();
  const names = new Map();

  for (const row of rows) {
    if (row.debtor_id === row.creditor_id) continue;
    names.set(row.debtor_id, row.debtor_name);
    names.set(row.creditor_id, row.creditor_name);

    const low = Math.min(row.debtor_id, row.creditor_id);
    const high = Math.max(row.debtor_id, row.creditor_id);
    const key = low + '-' + high;
    const sign = row.debtor_id === low ? 1 : -1; // positive = "low" owes "high"
    const previous = pairs.has(key) ? pairs.get(key).cents : 0;
    pairs.set(key, { low, high, cents: previous + sign * row.amount_cents });
  }

  const debts = [];
  for (const { low, high, cents } of pairs.values()) {
    if (cents === 0) continue;
    const fromId = cents > 0 ? low : high;
    const toId = cents > 0 ? high : low;
    debts.push({
      from_id: fromId,
      from_name: names.get(fromId),
      to_id: toId,
      to_name: names.get(toId),
      amount_cents: Math.abs(cents),
    });
  }

  debts.sort((a, b) => b.amount_cents - a.amount_cents || a.from_name.localeCompare(b.from_name));
  return debts;
}

// Balance of every member: positive = others owe them, negative = they owe others.
function computeBalances(members, rows) {
  const balances = new Map(
    members.map((m) => [m.id, { user_id: m.id, name: m.name, balance_cents: 0 }])
  );
  for (const row of rows) {
    if (balances.has(row.creditor_id)) balances.get(row.creditor_id).balance_cents += row.amount_cents;
    if (balances.has(row.debtor_id)) balances.get(row.debtor_id).balance_cents -= row.amount_cents;
  }
  return [...balances.values()];
}

// Total amount each member has paid so far (for the bar chart), biggest first.
// paidRows: [{ user_id, paid_cents }] - members without expenses count as 0.
function computePaid(members, paidRows) {
  const paid = new Map(paidRows.map((row) => [row.user_id, row.paid_cents]));
  const result = members.map((m) => ({
    user_id: m.id,
    name: m.name,
    paid_cents: paid.get(m.id) || 0,
  }));
  result.sort((a, b) => b.paid_cents - a.paid_cents || a.name.localeCompare(b.name));
  return result;
}

function buildSummary(members, rows, currentUserId, paidRows = []) {
  const debts = netDebts(rows);
  let youOwe = 0;
  let owedToYou = 0;
  for (const debt of debts) {
    if (debt.from_id === currentUserId) youOwe += debt.amount_cents;
    if (debt.to_id === currentUserId) owedToYou += debt.amount_cents;
  }
  return {
    balances: computeBalances(members, rows),
    paid: computePaid(members, paidRows),
    debts,
    totals: { you_owe_cents: youOwe, owed_to_you_cents: owedToYou },
  };
}

module.exports = { netDebts, computeBalances, computePaid, buildSummary };