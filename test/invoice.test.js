const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// In-memory route-shaped items: checkout stores HSN, not gstRate.
function item(id, price, qty, hsn) {
  return { id, sku: 'TEST-' + id, name: 'Item ' + id, price, qty, hsn };
}

const cases = [
  {
    name: '#1001-style mixed 5% and 12%, no coupon',
    items: [item(1, 640, 1, '1006'), item(7, 260, 1, '0405')], coupon: '',
    checkout: [900, 0, 63.2, 963.2],
    current: [900, 0, 63.2, 963.2], rates: [5, 12], taxes: [32, 31.2]
  },
  {
    name: '#1002-style SAVE10',
    items: [item(1, 640, 1, '1006'), item(4, 190, 2, '1512')], coupon: 'SAVE10',
    checkout: [1020, 102, 45.9, 963.9],
    current: [1020, 102, 45.9, 963.9], rates: [5, 5], taxes: [28.8, 17.1]
  },
  {
    name: '#1004-style capped SAVE10 on 2240',
    items: [item(5, 1120, 2, '1508')], coupon: 'SAVE10',
    checkout: [2240, 150, 104.5, 2194.5],
    current: [2240, 150, 104.5, 2194.5], rates: [5], taxes: [104.5]
  },
  {
    name: '#1008-style all 18%, no coupon',
    items: [item(8, 140, 1, '0902'), item(12, 180, 2, '2106')], coupon: '',
    checkout: [500, 0, 90, 590],
    current: [500, 0, 90, 590], rates: [18, 18], taxes: [25.2, 64.8]
  }
];

function amounts(result) {
  return [result.subtotal, result.discount, result.tax, result.total];
}

for (const example of cases) {
  const prefix = example.name.startsWith('#1008') ? 'CURRENT BEHAVIOUR: ' : 'REGRESSION: ';
  test(prefix + example.name, () => {
    const billed = pricing.computeTotals(example.items, example.coupon);
    const actual = invoice.computeInvoiceFigures(example);
    assert.deepEqual(amounts(billed), example.checkout);
    assert.deepEqual(amounts(actual), example.current);
    assert.deepEqual(actual.rows.map(row => row.gstPercent), example.rates);
    assert.deepEqual(actual.rows.map(row => row.lineTax), example.taxes);
    assert.deepEqual(actual.rows.map(row => row.line), example.items.map(it => it.price * it.qty));
    assert.equal(actual.cgst, actual.tax / 2);
    assert.equal(actual.sgst, actual.tax / 2);
  });
}

for (const example of cases) {
  test('CORRECT BEHAVIOUR: invoice matches checkout for ' + example.name, () => {
    const billed = pricing.computeTotals(example.items, example.coupon);
    const actual = invoice.computeInvoiceFigures(example);
    assert.deepEqual(amounts(actual), example.checkout);
    assert.deepEqual(amounts(actual), amounts(billed));
    assert.deepEqual(actual.rows.map(row => row.gstPercent), billed.lines.map(row => row.gstPercent));
    assert.deepEqual(actual.rows.map(row => row.lineTax), billed.lines.map(row => row.tax));
    assert.deepEqual([actual.cgst, actual.sgst], [billed.cgst, billed.sgst]);
    const html = invoice.render({ ...example, id: 99, total: billed.total });
    assert.ok(!html.includes('Accountant Reconciliation Notice:'));
    assert.ok(html.includes('₹' + billed.total.toFixed(2)));
  });
}

test('CORRECT BEHAVIOUR: invoice uses checkout line rounding and GST overrides', () => {
  for (const items of [
    [item(1, 0.05, 1, '0405'), item(2, 0.05, 1, '0405')],
    [{ ...item(1, 100, 1, '1006'), gstRate: 0.12 }, { ...item(2, 100, 1, '0902'), gstRate: 0 }]
  ]) {
    const billed = pricing.computeTotals(items, '');
    const actual = invoice.computeInvoiceFigures({ items, coupon: '' });
    assert.deepEqual(amounts(actual), amounts(billed));
    assert.deepEqual(actual.rows.map(row => row.lineTax), billed.lines.map(row => row.tax));
    assert.deepEqual(actual.rows.map(row => row.gstPercent), billed.lines.map(row => row.gstPercent));
    assert.deepEqual([actual.cgst, actual.sgst], [billed.cgst, billed.sgst]);
  }
});
