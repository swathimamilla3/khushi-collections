// Measures the admin lists with 25,000 customers and 10,000 orders, always in its own in-memory database.
import { type Model, type PipelineStage, Types } from 'mongoose';
import { loadConfig } from '../config/config.js';
import { createDatabase } from '../database/database.js';
import { ensureIndexes } from '../database/indexes.js';
import { startMemoryDatabase } from '../database/memory-server.js';
import { createLogger } from '../logger.js';
import { AuditModel } from '../modules/audit/audit.js';
import { CustomerModel } from '../modules/customers/customer.model.js';
import { auditLog } from '../modules/operations/audit-log.js';
import { dashboard } from '../modules/operations/dashboard.js';
import { adminOrders, missedBookings, orderRows } from '../modules/operations/orders.js';
import { customers } from '../modules/operations/people.js';
import { transactions } from '../modules/operations/transactions.js';
import { OrderModel } from '../modules/orders/order.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';

const CUSTOMERS = 25_000;
const ORDERS = 10_000;
const DAY = 24 * 3_600_000;
const END = new Date('2026-11-30T12:00:00Z').getTime();
const pick = <T>(list: readonly T[], n: number): T => {
  const item = list[n % list.length];
  if (item === undefined) throw new Error('empty list');
  return item;
};

async function seed(): Promise<void> {
  const first = ['Asha', 'Bina', 'Chitra', 'Devi', 'Esha', 'Farah', 'Gita', 'Hema', 'Indu', 'Jaya'];
  const last = ['Rao', 'Reddy', 'Sharma', 'Iyer', 'Khan', 'Patel', 'Das', 'Nair', 'Gupta'];
  const name = (n: number) => `${pick(first, n)} ${pick(last, n * 7)} ${n}`;
  const people = Array.from({ length: CUSTOMERS }, (_, n) => {
    const at = new Date(END - ((n * 7919) % 720) * DAY);
    return { _id: new Types.ObjectId(), phone: `+9198${String(n).padStart(8, '0')}`, name: name(n), email: '', blocked: n % 100 === 0, revision: 0, createdAt: at, updatedAt: at };
  });
  await CustomerModel.collection.insertMany(people);
  const products = Array.from({ length: 200 }, () => new Types.ObjectId());
  const statuses = ['new', 'packed', 'shipped', 'out-for-delivery', 'delivered', 'cancelled'];
  const orders = Array.from({ length: ORDERS }, (_, n) => {
    const who = pick(people, n * 3);
    const at = new Date(END - n * 3_600_000);
    const missed = n % 5 === 4;
    const total = 100_000 + (n % 50) * 1_000;
    return {
      _id: new Types.ObjectId(), number: `${String(n).padStart(4, '0')}-AAAA-${String(n).padStart(4, '0')}`, customer: who._id, key: `k${n}`, quote: 'q',
      lines: [0, 1].map((i) => ({ product: pick(products, n * 3 + i), variant: new Types.ObjectId(), name: `Product ${(n * 3 + i) % 200}`, slug: 'p', sku: `S${i}`, colour: 'Red', size: 'M', image: null, price: total / 2, mrp: total / 2, addOns: [], quantity: 1, lineTotal: total / 2 })),
      quantity: 2, summary: { mrpTotal: total, savings: 0, addOnTotal: 0, subtotal: total, discount: 0, tax: null, shipping: 0, total }, currency: 'INR', coupon: null,
      fulfilment: { type: n % 4 ? 'delivery' : 'rapido', name: 'x', time: '' },
      address: { recipient: who.name, phone: who.phone, address: '1 Road', city: 'Hyderabad', state: 'Telangana', pin: '500001' },
      contact: { name: who.name, phone: who.phone, email: '' },
      status: missed ? null : pick(statuses, n), paymentStatus: missed ? 'failed' : 'paid', stock: missed ? 'released' : 'sold', closed: missed ? 'expired' : null, replacedBy: null,
      expiresAt: at, placedAt: missed ? null : at, tracking: '', gatewayOrder: `order_${n}`, charge: missed ? null : `pay_${n}`, payFailed: n % 10 === 4, revision: 0,
      startLease: new Date(0), starts: 1, nextCheckAt: null, history: [], createdAt: at, updatedAt: at,
    };
  });
  await OrderModel.collection.insertMany(orders);
  const payments = orders.flatMap((o, n) =>
    o.charge
      ? [{
          _id: o.charge, order: o._id, gatewayOrder: o.gatewayOrder, amount: o.summary.total, currency: 'INR', status: 'captured', amountRefunded: n % 20 ? 0 : 1_000,
          refunds: n % 20 ? [] : [{ amount: 1_000, at: o.createdAt, ofSale: true }], settled: true, refundDue: n % 500 ? null : 'second', createdAt: o.createdAt, updatedAt: o.createdAt,
        }]
      : [],
  );
  await PaymentModel.collection.insertMany(payments as never[]);
  const log = Array.from({ length: 20_000 }, (_, n) => ({
    at: new Date(END - n * 60_000), admin: pick(people, n % 5)._id, action: n % 2 ? 'order.status' : 'admin.sign-in', target: `${n % 1000}`, details: {},
  }));
  await AuditModel.collection.insertMany(log);
}

async function time(label: string, work: () => Promise<unknown>): Promise<void> {
  const times: number[] = [];
  for (let n = 0; n < 15; n++) {
    const start = performance.now();
    await work();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(`${label.padEnd(44)} median ${times[7]?.toFixed(1).padStart(6)} ms   slowest ${times[14]?.toFixed(1).padStart(6)} ms`);
}

interface Plan {
  stage?: string;
  indexName?: string;
  inputStage?: Plan;
  inputStages?: Plan[];
  queryPlan?: Plan;
}
const steps = (plan: Plan | undefined): string[] => {
  if (!plan) return [];
  if (plan.queryPlan) return steps(plan.queryPlan);
  return [
    `${plan.stage ?? '?'}${plan.indexName ? `(${plan.indexName})` : ''}`,
    ...steps(plan.inputStage),
    ...(plan.inputStages ?? []).flatMap(steps),
  ];
};

interface Explained {
  queryPlanner: { winningPlan: Plan };
  executionStats: { nReturned: number; totalKeysExamined: number; totalDocsExamined: number };
}
async function explain(label: string, model: Model<Record<string, unknown>>, filter: object, sort: Record<string, 1 | -1>): Promise<void> {
  const plan = (await model.find(filter).sort(sort).limit(20).explain('executionStats')) as unknown as Explained;
  const { nReturned, totalKeysExamined, totalDocsExamined } = plan.executionStats;
  console.log(`${label.padEnd(30)} ${steps(plan.queryPlanner.winningPlan).join(' < ')}  returned ${nReturned} keys ${totalKeysExamined} documents ${totalDocsExamined}`);
}

const config = loadConfig({ NODE_ENV: 'test' });
const logger = createLogger('silent');
const memory = await startMemoryDatabase(logger);
const database = createDatabase(memory.uri, logger);
try {
  await database.connect();
  await ensureIndexes();
  await seed();
  console.log(`${await CustomerModel.countDocuments()} customers, ${await OrderModel.countDocuments()} orders, ${await PaymentModel.countDocuments()} payments\n`);

  const now = new Date(END);
  await time('dashboard, 30 days', () => dashboard(config, {}, now));
  await time('dashboard, 366 days', () => dashboard(config, { from: '2025-11-30', to: '2026-11-30' }, now));
  await time('orders, first page', () => adminOrders({}));
  await time('orders, last page (400)', () => adminOrders({ page: '400' }));
  await time('orders by status', () => adminOrders({ status: 'packed' }));
  await time('orders by payment', () => adminOrders({ payment: 'paid' }));
  await time('orders of Rapido', () => adminOrders({ type: 'rapido' }));
  await time('orders by date', () => adminOrders({ from: '2026-11-01', to: '2026-11-30' }));
  await time('orders by number', () => adminOrders({ q: '0007-AAAA-0007' }));
  await time('orders by phone', () => adminOrders({ q: '9800000021' }));
  await time('orders by part of a name', () => adminOrders({ q: 'reddy' }));
  await time('orders by a name that is not there', () => adminOrders({ q: 'zzz' }));
  await time('missed bookings', () => missedBookings({}, now));
  await time('transactions, first page', () => transactions({}));
  await time('transactions, refunds due', () => transactions({ due: 'yes' }));
  await time('customers, first page', () => customers({}));
  await time('customers, last page (1250)', () => customers({ page: '1250' }));
  await time('customers by phone', () => customers({ q: '9800000021' }));
  await time('customers by part of a name', () => customers({ q: 'reddy' }));
  await time('customers by a name that is not there', () => customers({ q: 'zzz' }));
  await time('audit log of 20,000', () => auditLog({}));
  const start = performance.now();
  let rows = 0;
  for await (const row of orderRows({})) rows += row.length > 0 ? 1 : 0;
  console.log(`export of ${rows} orders: ${(performance.now() - start).toFixed(0)} ms\n`);

  const newest = { placedAt: -1, _id: -1 } as const;
  const placed = { placedAt: { $type: 'date' } };
  const orders = OrderModel as never;
  await explain('orders', orders, placed, newest);
  await explain('orders by date', orders, { placedAt: { $gte: new Date('2026-10-31T18:30:00Z'), $lt: now } }, newest);
  await explain('orders by status', orders, { ...placed, status: 'packed' }, newest);
  await explain('orders by payment', orders, { ...placed, paymentStatus: 'paid' }, newest);
  await explain('orders of Rapido', orders, { ...placed, 'fulfilment.type': 'rapido' }, newest);
  await explain('orders by number', orders, { ...placed, number: '0007-AAAA-0007' }, newest);
  await explain('orders by phone', orders, { ...placed, $or: [{ 'contact.phone': '+919800000021' }, { 'address.phone': '+919800000021' }] }, newest);
  await explain('orders by name, none', orders, { ...placed, $or: [{ 'contact.name': /zzz/i }, { 'address.recipient': /zzz/i }] }, newest);
  await explain('missed bookings', orders, { placedAt: null, charge: null, closed: { $in: [null, 'expired'] } }, { createdAt: -1, _id: -1 });
  await explain('transactions', PaymentModel as never, {}, { createdAt: -1, _id: -1 });
  await explain('transactions, flagged', PaymentModel as never, { $or: [{ refundDue: { $ne: null } }, { _id: { $in: [] } }] }, { createdAt: -1, _id: -1 });
  await explain('customers', CustomerModel as never, {}, { createdAt: -1, _id: -1 });
  await explain('customers, blocked', CustomerModel as never, { blocked: true }, { createdAt: -1, _id: -1 });
  await explain('customers by phone', CustomerModel as never, { phone: '+919800000021' }, { createdAt: -1, _id: -1 });
  await explain('customers by name, none', CustomerModel as never, { name: /zzz/i }, { createdAt: -1, _id: -1 });
  await explain('audit log', AuditModel as never, {}, { at: -1, _id: -1 });
  const pipeline: PipelineStage[] = [
    { $match: { placedAt: { $gte: new Date('2026-10-31T18:30:00Z') } } },
    { $group: { _id: null, total: { $sum: '$summary.total' } } },
  ];
  const sums = JSON.stringify(await OrderModel.aggregate(pipeline).explain('queryPlanner'));
  console.log('dashboard sums'.padEnd(30), /"indexName":"(\w[\w.-]*)"/.exec(sums)?.[1] ?? 'no index');
} finally {
  await database.close();
  await memory.stop();
}
