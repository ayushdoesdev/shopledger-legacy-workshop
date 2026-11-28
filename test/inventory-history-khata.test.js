const assert = require('node:assert/strict');
const test = require('node:test');
const dates = require('../lib/dates');
const inventory = require('../lib/inventory');
const ledger = require('../lib/ledger');
const orders = require('../lib/orders');

test('checkout can sell the exact remaining quantity without using reserved units', () => {
  const products = [{ id: 1, name: 'Chilli powder', stock: 4, reserved: 3 }];
  const items = [{ id: 1, qty: 1 }];

  assert.equal(inventory.check(products, items).ok, true);
  assert.equal(inventory.check(products, [...items, { id: '1', qty: 1 }]).ok, false);
  inventory.reserve(products, items);
  assert.equal(products[0].stock, 3);
  assert.equal(products[0].reserved, 3);
  assert.equal(inventory.check(products, items).ok, false);
});

test('cancelling a pending order restores physical stock only once', () => {
  const db = {
    products: [{ id: 1, stock: 3, reserved: 3 }, { id: 2, stock: 0 }],
    orders: [{
      id: 1007,
      status: 'pending',
      items: [{ id: 1, qty: 1 }, { productId: 2, qty: 2 }]
    }]
  };

  assert.equal(orders.cancel(db, 1007).ok, true);
  assert.equal(db.orders[0].status, 'cancelled');
  assert.equal(orders.cancel(db, 1007).ok, false);
  assert.deepEqual(db.products.map((product) => product.stock), [4, 2]);
  assert.equal(db.products[0].reserved, 3);
});

test('order history sorts across years and filters inclusively in either date format', () => {
  const db = { orders: [
    { id: 1001, date: '28/12/2021' },
    { id: 1004, date: '30/01/2022' },
    { id: 1008, date: '15/03/2022' },
    { id: 1009, date: '2022-03-15' }
  ] };

  assert.deepEqual(orders.list(db).map((order) => order.id), [1009, 1008, 1004, 1001]);
  assert.deepEqual(
    orders.list(db, { from: '2022-01-30', to: '15/03/2022' }).map((order) => order.id),
    [1009, 1008, 1004]
  );
  assert.equal(dates.getFiscalYear('2022-03-15'), 'FY21-22');
});

test('a browser settlement amount updates the ledger numerically', () => {
  const db = {
    customers: [{ id: 1, openingBalance: 0, totalBilled: 2432.01, totalSettled: 1200 }],
    nextSettlementId: 1
  };
  const result = ledger.recordSettlement(db, 1, '500');

  assert.equal(result.ok, true);
  assert.equal(result.settlement.amount, 500);
  assert.equal(result.customer.totalSettled, 1700);
  assert.equal(ledger.listCustomers(db)[0].balance, 732.01);
});

test('invalid settlement amounts leave the ledger untouched', () => {
  const db = { customers: [{ id: 1, totalSettled: 1200 }], nextSettlementId: 1, settlements: [] };

  for (const amount of ['abc', 'Infinity', '', 0, -1, true]) {
    assert.equal(ledger.recordSettlement(db, 1, amount).ok, false);
  }
  assert.equal(db.customers[0].totalSettled, 1200);
  assert.equal(db.nextSettlementId, 1);
  assert.deepEqual(db.settlements, []);
});
