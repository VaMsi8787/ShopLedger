const test = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../lib/orders');
const dates = require('../lib/dates');
const ledger = require('../lib/ledger');

function orderDb() {
  return { orders: [
    { id: 1, date: '15/03/2022', customer: 'March', status: 'completed' },
    { id: 2, date: '30/01/2022', customer: 'January', status: 'pending' },
    { id: 3, date: '28/12/2021', customer: 'December', status: 'completed' }
  ] };
}

function customerDb() {
  return { nextSettlementId: 501, settlements: [], customers: [{
    id: 1, name: 'Meera', openingBalance: 450, totalBilled: 1982.01,
    totalSettled: 1200, balance: 1232.01
  }] };
}

test('REGRESSION: order history sorts by real date', () => {
  const db = orderDb();
  assert.deepEqual(orders.list(db).map(o => o.id), [1, 2, 3]);
  assert.deepEqual(db.orders.map(o => o.id), [1, 2, 3]);
});

for (const [label, filters, expected] of [
  ['from', { from: '2022-03-01' }, [1]],
  ['to', { to: '2022-01-31' }, [2, 3]],
  ['from/to', { from: '2022-01-01', to: '2022-01-31' }, [2]]
]) {
  test('REGRESSION: ISO ' + label + ' filter compares real dates', () => {
    assert.deepEqual(orders.list(orderDb(), filters).map(o => o.id), expected);
  });
}

test('CURRENT BEHAVIOUR: normalizeDateKey returns DD/MM/YYYY', () => {
  assert.equal(dates.normalizeDateKey('2022-03-15'), '15/03/2022');
  assert.equal(dates.normalizeDateKey(' 15/03/2022 '), '15/03/2022');
  assert.equal(dates.normalizeDateKey(''), '');
});

test('CURRENT BEHAVIOUR: numeric settlement reduces Meera balance', () => {
  const db = customerDb();
  const result = ledger.recordSettlement(db, 1, 500, 'upi', 'Test');
  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
  assert.equal(result.settlement.amount, 500);
  assert.equal(result.settlement.id, 501);
  assert.equal(db.nextSettlementId, 502);
  assert.equal(db.settlements[0], result.settlement);
});

test('REGRESSION: string settlement adds numerically', () => {
  const result = ledger.recordSettlement(customerDb(), 1, '500', 'upi');
  assert.equal(result.ok, true);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(result.customer.balance, 732.01);
  assert.equal(result.settlement.amount, 500);
});

for (const amount of [0, -500]) {
  test('CURRENT BEHAVIOUR: settlement rejects ' + amount + ' without mutation', () => {
    const db = customerDb();
    const before = structuredClone(db);
    assert.equal(ledger.recordSettlement(db, 1, amount).ok, false);
    assert.deepEqual(db, before);
  });
}

test('REGRESSION: non-numeric settlement is rejected without mutation', () => {
  const db = customerDb();
  const before = structuredClone(db);
  assert.equal(ledger.recordSettlement(db, 1, 'oops', 'upi').ok, false);
  assert.deepEqual(db, before);
});

test('CORRECT BEHAVIOUR: newest first and inclusive ISO date filters', () => {
  for (const [filters, expected] of [
    [{}, [1, 2, 3]],
    [{ from: '2022-03-01' }, [1]],
    [{ to: '2022-01-31' }, [2, 3]],
    [{ from: '2022-01-01', to: '2022-01-31' }, [2]],
    [{ from: '2022-01-30', to: '2022-01-30' }, [2]],
    [{ from: '30/01/2022', to: '30/01/2022' }, [2]],
    [{ from: '2022-03-15', to: '2022-01-30' }, []]
  ]) {
    const db = orderDb();
    const before = structuredClone(db);
    assert.deepEqual(orders.list(db, filters).map(o => o.id), expected);
    assert.deepEqual(db, before);
  }
});

test('CORRECT BEHAVIOUR: sorting preserves ties, status, search and fiscal year', () => {
  const db = orderDb();
  db.orders.push({ id: 4, date: '15/03/2022', status: 'completed', customer: 'March duplicate' });
  assert.deepEqual(orders.list(db).map(o => o.id), [1, 4, 2, 3]);
  assert.deepEqual(orders.list(db, { status: 'pending', search: 'January' }).map(o => o.id), [2]);
  assert.deepEqual(orders.list(db, { search: 'March' }).map(o => o.id), [1, 4]);
  assert.equal(dates.getFiscalYear('2022-03-15'), 'FY21-22');
  assert.equal(dates.getFiscalYear('01/04/2022'), 'FY22-23');
});

test('CORRECT BEHAVIOUR: number and numeric string settlements both leave 732.01', () => {
  for (const amount of [500, '500']) {
    const db = customerDb();
    const result = ledger.recordSettlement(db, 1, amount, 'upi');
    assert.equal(result.ok, true);
    assert.equal(result.customer.totalSettled, 1700);
    assert.equal(result.customer.balance, 732.01);
    assert.equal(result.settlement.amount, 500);
    assert.equal(db.nextSettlementId, 502);
    assert.equal(db.settlements.length, 1);
  }
});

test('CORRECT BEHAVIOUR: invalid settlements are rejected without mutation', () => {
  for (const amount of [0, -500, 'oops', '', ' ', '0', '-1', NaN, Infinity, -Infinity, 'Infinity', null, undefined, true, [], [500], {}]) {
    const db = customerDb();
    const before = structuredClone(db);
    assert.equal(ledger.recordSettlement(db, 1, amount, 'upi').ok, false, String(amount));
    assert.deepEqual(db, before);
  }
});
