const test = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('../lib/inventory');
const orders = require('../lib/orders');

function product(stock = 1, reserved = 0) {
  return { id: 6, sku: 'TEST-6', name: 'Test product', hsn: '0405', price: 450, stock, reserved };
}

// Same fields as routes/orders.js; notably id, not productId.
function line(p, qty) {
  return { id: p.id, sku: p.sku, name: p.name, hsn: p.hsn, price: p.price, qty };
}

for (const qty of [1, 2, 0]) {
  const prefix = qty === 2 ? 'CURRENT BEHAVIOUR: ' : 'REGRESSION: ';
  test(prefix + 'sellable 1 with quantity ' + qty, () => {
    const p = product();
    const result = inventory.check([p], [line(p, qty)]);
    assert.equal(result.ok, qty === 1);
    assert.equal(p.stock, 1);
    assert.equal(p.reserved, 0);
  });
}

test('REGRESSION: stock 4 reserved 3 allows the last sellable unit', () => {
  const p = product(4, 3);
  assert.equal(inventory.getSellableStock(p), 1);
  assert.equal(inventory.check([p], [line(p, 1)]).ok, true);
});

test('REGRESSION: cancel restores deducted physical stock', () => {
  const p = product(4, 1);
  const items = [line(p, 2)];
  const order = { id: 1007, status: 'pending', paymentMode: 'cash', items, total: 1008 };
  const db = { products: [p], orders: [order] };
  const states = [[p.stock, p.reserved]];
  inventory.reserve(db.products, items);
  states.push([p.stock, p.reserved]);
  assert.equal(orders.cancel(db, 1007, 'Test').ok, true);
  states.push([p.stock, p.reserved]);
  assert.deepEqual(states, [[4, 1], [2, 1], [4, 1]]);
  assert.equal(order.status, 'cancelled');
  assert.equal(order.cancelReason, 'Test');
  assert.equal(orders.cancel(db, 1007, 'Again').ok, false);
  assert.deepEqual([p.stock, p.reserved], [4, 1]);
});

test('CORRECT BEHAVIOUR: sell the last unit while protecting reservations', () => {
  for (const p of [product(), product(4, 3)]) {
    assert.equal(inventory.check([p], [line(p, 1)]).ok, true);
    assert.equal(inventory.check([p], [line(p, 2)]).ok, false);
  }
});

test('CORRECT BEHAVIOUR: reject invalid quantities and combined overselling', () => {
  const p = product(4, 1);
  for (const qty of [0, -1, 0.5, NaN, Infinity, 'oops']) {
    assert.equal(inventory.check([p], [line(p, qty)]).ok, false, String(qty));
  }
  assert.equal(inventory.check([p], [line(p, 2), line(p, 2)]).ok, false);
  assert.equal(inventory.check([p], [line(p, 1), line(p, 2)]).ok, true);
  assert.equal(inventory.check([product(0)], [line(p, 1)]).ok, false);
  assert.equal(inventory.check([p], [{ ...line(p, 1), id: 99 }]).ok, false);
});

test('CORRECT BEHAVIOUR: reserve then cancel restores physical stock exactly once', () => {
  const p = product(4, 1);
  const items = [line(p, 2)];
  const db = { products: [p], orders: [{ id: 1007, status: 'pending', paymentMode: 'cash', items }] };
  assert.deepEqual([p.stock, p.reserved], [4, 1]);
  inventory.reserve(db.products, items);
  assert.deepEqual([p.stock, p.reserved], [2, 1]);
  assert.equal(orders.cancel(db, 1007, 'Return').ok, true);
  assert.deepEqual([p.stock, p.reserved], [4, 1]);
  assert.equal(orders.cancel(db, 1007, 'Again').ok, false);
  assert.deepEqual([p.stock, p.reserved], [4, 1]);
});

test('CORRECT BEHAVIOUR: Khata cancellation reverses debit exactly once', () => {
  const p = product(4, 1);
  const db = { products: [p], customers: [{ id: 1, openingBalance: 100, totalBilled: 1008, totalSettled: 0 }],
    orders: [{ id: 99, status: 'pending', paymentMode: 'khata', customerId: 1, total: 1008, items: [line(p, 2)] }] };
  inventory.reserve(db.products, db.orders[0].items);
  assert.equal(orders.cancel(db, 99).ok, true);
  assert.deepEqual([p.stock, p.reserved], [4, 1]);
  assert.equal(db.customers[0].totalBilled, 0);
  assert.equal(db.customers[0].balance, 100);
  assert.equal(orders.cancel(db, 99).ok, false);
  assert.equal(db.customers[0].balance, 100);
});
