import mongoose, { type Types } from 'mongoose';
import { z } from 'zod';
import { AppError, validate } from '../../http/errors.js';
import { ProductModel, VariantModel } from '../catalogue/product.model.js';
import { type Order, OrderModel, type Status, STATUSES } from '../orders/order.model.js';
import { entry, queueEmail } from '../orders/stock.js';
import { StoreModel } from './store.model.js';

const PAGE_SIZE = 20;

const rangeSchema = z.enum(['7d', '30d', '90d', 'all']).default('30d');

function rangeStart(range: z.infer<typeof rangeSchema>): Date | null {
  const now = new Date();
  if (range === '7d') return new Date(now.getTime() - 7 * 86_400_000);
  if (range === '30d') return new Date(now.getTime() - 30 * 86_400_000);
  if (range === '90d') return new Date(now.getTime() - 90 * 86_400_000);
  return null;
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function followingForVendor(order: Pick<Order, 'status' | 'fulfilment' | 'paymentStatus' | 'paymentMethod'>): Status[] {
  const canProgress = order.paymentStatus === 'paid' || order.paymentMethod === 'cod';
  switch (order.status) {
    case 'new':
      return canProgress ? ['packed'] : [];
    case 'packed':
      return canProgress ? ['shipped'] : [];
    case 'shipped':
    case 'out-for-delivery':
      return canProgress ? ['delivered'] : [];
    default:
      return [];
  }
}

export async function vendorDashboard(storeId: Types.ObjectId, rawQuery: unknown) {
  const q = validate(z.object({ range: rangeSchema.optional() }), rawQuery);
  const range = q.range ?? '30d';
  const since = rangeStart(range);

  const products = await ProductModel.find(
    { store: storeId, status: { $ne: 'archived' } },
    'name sku status images',
  ).lean();

  const productIds = products.map((p) => p._id);
  const productIdSet = new Set(productIds.map((id) => id.toHexString()));
  const productMap = new Map(products.map((p) => [p._id.toHexString(), p]));

  const activeProducts = products.filter((p) => p.status === 'active').length;
  const draftProducts = products.filter((p) => p.status === 'draft').length;

  const variants = productIds.length
    ? await VariantModel.find({ product: { $in: productIds } }, 'product sku colour size stock').lean()
    : [];

  const inventoryAlerts = variants
    .filter((v) => v.stock <= 5)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 12)
    .map((v) => {
      const prod = productMap.get(v.product.toHexString());
      return {
        productId: v.product.toHexString(),
        productName: prod?.name ?? 'Product',
        sku: v.sku,
        colour: v.colour?.name ?? '',
        size: v.size ?? '',
        stock: v.stock,
        status: prod?.status ?? 'draft',
      };
    });

  const lowStockCount = variants.filter((v) => v.stock > 0 && v.stock <= 5).length;
  const outOfStockCount = variants.filter((v) => v.stock === 0).length;

  if (productIds.length === 0) {
    return {
      range,
      kpis: {
        totalRevenue: 0,
        totalOrders: 0,
        activeProducts,
        pendingOrders: 0,
        totalProducts: 0,
        draftProducts,
        lowStockCount,
        outOfStockCount,
      },
      series: [],
      recentOrders: [],
      topProducts: [],
      inventoryAlerts,
      orderBreakdown: [],
    };
  }

  const allOrders = await OrderModel.find({
    placedAt: { $ne: null },
    'lines.product': { $in: productIds },
  })
    .sort({ placedAt: -1 })
    .lean();

  const pendingStatuses = new Set<Status | null>(['new', 'packed', 'shipped', 'out-for-delivery']);
  const pendingOrders = allOrders.filter((o) => pendingStatuses.has(o.status)).length;

  const periodOrders = since ? allOrders.filter((o) => o.placedAt && o.placedAt >= since) : allOrders;

  let totalRevenue = 0;
  let totalOrders = 0;
  const byDay = new Map<string, { revenue: number; orders: number }>();
  const productPerf = new Map<string, { unitsSold: number; revenue: number }>();
  const statusCounts = new Map<Status, number>();

  for (const o of periodOrders) {
    if (o.status) statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
    if (o.status === 'cancelled') continue;
    const vendorLines = o.lines.filter((l) => productIdSet.has(l.product.toHexString()));
    if (vendorLines.length === 0) continue;
    const orderRev = vendorLines.reduce((sum, l) => sum + l.lineTotal, 0);
    totalRevenue += orderRev;
    totalOrders += 1;

    if (o.placedAt) {
      const k = dayKey(o.placedAt);
      const cur = byDay.get(k) ?? { revenue: 0, orders: 0 };
      cur.revenue += orderRev;
      cur.orders += 1;
      byDay.set(k, cur);
    }

    for (const l of vendorLines) {
      const pid = l.product.toHexString();
      const cur = productPerf.get(pid) ?? { unitsSold: 0, revenue: 0 };
      cur.unitsSold += l.quantity;
      cur.revenue += l.lineTotal;
      productPerf.set(pid, cur);
    }
  }

  const series = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({ date, revenue: vals.revenue, orders: vals.orders }));

  const recentOrders = allOrders.slice(0, 6).map((o) => {
    const vendorLines = o.lines.filter((l) => productIdSet.has(l.product.toHexString()));
    return {
      number: o.number,
      placedAt: o.placedAt?.toISOString() ?? o.createdAt.toISOString(),
      customerName: o.address.recipient || o.contact.name || 'Customer',
      itemCount: vendorLines.reduce((s, l) => s + l.quantity, 0),
      vendorTotal: vendorLines.reduce((s, l) => s + l.lineTotal, 0),
      currency: o.currency,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod ?? 'online',
    };
  });

  const topProducts = [...productPerf.entries()]
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 5)
    .map(([pid, stats]) => {
      const prod = productMap.get(pid);
      return {
        productId: pid,
        name: prod?.name ?? 'Product',
        sku: prod?.sku ?? '',
        image: prod?.images?.[0]?.url ?? null,
        unitsSold: stats.unitsSold,
        revenue: stats.revenue,
      };
    });

  const orderBreakdown = STATUSES.map((s) => ({ status: s, count: statusCounts.get(s) ?? 0 })).filter((x) => x.count > 0);

  return {
    range,
    kpis: {
      totalRevenue,
      totalOrders,
      activeProducts,
      pendingOrders,
      totalProducts: products.length,
      draftProducts,
      lowStockCount,
      outOfStockCount,
    },
    series,
    recentOrders,
    topProducts,
    inventoryAlerts,
    orderBreakdown,
  };
}

export async function vendorListOrders(storeId: Types.ObjectId, rawQuery: unknown) {
  const q = validate(
    z.object({
      status: z.enum(STATUSES).optional(),
      paymentStatus: z.enum(['pending', 'paid', 'failed', 'refund-pending', 'refunded']).optional(),
      search: z.string().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
    }),
    rawQuery,
  );

  const products = await ProductModel.find({ store: storeId }, '_id').lean();
  const productIds = products.map((p) => p._id);
  const productIdSet = new Set(productIds.map((id) => id.toHexString()));

  if (productIds.length === 0) {
    return { items: [], page: 1, pageSize: PAGE_SIZE, total: 0, pageCount: 1 };
  }

  const filter: Record<string, unknown> = {
    placedAt: { $ne: null },
    'lines.product': { $in: productIds },
  };
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.search?.trim()) {
    const escaped = q.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ number: rx }, { 'address.recipient': rx }, { 'contact.name': rx }, { 'lines.name': rx }];
  }

  const total = await OrderModel.countDocuments(filter);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(q.page, pageCount);

  const orders = await OrderModel.find(filter)
    .sort({ placedAt: -1 })
    .skip((page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .lean();

  const items = orders.map((o) => {
    const vendorLines = o.lines.filter((l) => productIdSet.has(l.product.toHexString()));
    return {
      number: o.number,
      placedAt: o.placedAt?.toISOString() ?? o.createdAt.toISOString(),
      customerName: o.address.recipient || o.contact.name || 'Customer',
      customerPhone: o.address.phone || o.contact.phone || '',
      city: o.address.city,
      state: o.address.state,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod ?? 'online',
      currency: o.currency,
      vendorQuantity: vendorLines.reduce((s, l) => s + l.quantity, 0),
      vendorTotal: vendorLines.reduce((s, l) => s + l.lineTotal, 0),
      lines: vendorLines.map((l) => ({
        name: l.name,
        sku: l.sku,
        colour: l.colour,
        size: l.size,
        image: l.image,
        quantity: l.quantity,
        lineTotal: l.lineTotal,
      })),
    };
  });

  return { items, page, pageSize: PAGE_SIZE, total, pageCount };
}

function vendorSlice(order: { status: Status | null; tracking: string; vendorFulfilments?: { store: Types.ObjectId; status: Status; tracking: string }[] }, storeId: Types.ObjectId) {
  const sid = storeId.toHexString();
  const slice = order.vendorFulfilments?.find((vf) => vf.store.toHexString() === sid);
  return {
    status: slice?.status ?? order.status,
    tracking: slice ? slice.tracking : order.tracking,
  };
}

const STATUS_RANK: Record<Status, number> = {
  new: 0,
  packed: 1,
  shipped: 2,
  'out-for-delivery': 3,
  delivered: 4,
  cancelled: 5,
};

function deriveAggregateStatus(fulfilments: { status: Status }[]): Status {
  const active = fulfilments.filter((f) => f.status !== 'cancelled');
  if (active.length === 0) return 'cancelled';
  let minStatus: Status = active[0]!.status;
  for (const f of active) {
    if (STATUS_RANK[f.status] < STATUS_RANK[minStatus]) minStatus = f.status;
  }
  return minStatus;
}

export async function vendorGetOrder(storeId: Types.ObjectId, number: string) {
  const [store, products] = await Promise.all([
    StoreModel.findById(storeId, 'commissionBps').lean(),
    ProductModel.find({ store: storeId }, '_id').lean(),
  ]);
  const productIds = products.map((p) => p._id);
  const productIdSet = new Set(productIds.map((id) => id.toHexString()));

  const order = await OrderModel.findOne({ number, placedAt: { $ne: null }, 'lines.product': { $in: productIds } }).lean();
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

  const vendorLines = order.lines.filter((l) => productIdSet.has(l.product.toHexString()));
  const vendorTotal = vendorLines.reduce((s, l) => s + l.lineTotal, 0);
  const fallbackBps = store?.commissionBps ?? 0;
  const commissionAmount = vendorLines.reduce(
    (s, l) => s + Math.round((l.lineTotal * (l.commissionBps ?? fallbackBps)) / 10_000),
    0,
  );
  const commissionBps = vendorTotal > 0 ? Math.round((commissionAmount * 10_000) / vendorTotal) : fallbackBps;
  const netPayout = Math.max(0, vendorTotal - commissionAmount);
  const slice = vendorSlice(order, storeId);

  return {
    number: order.number,
    placedAt: order.placedAt?.toISOString() ?? order.createdAt.toISOString(),
    status: slice.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod ?? 'online',
    currency: order.currency,
    fulfilment: order.fulfilment,
    tracking: slice.tracking,
    address: order.address,
    contact: order.contact,
    vendorTotal,
    commissionBps,
    commissionAmount,
    netPayout,
    lines: vendorLines.map((l) => ({
      name: l.name,
      slug: l.slug,
      sku: l.sku,
      colour: l.colour,
      size: l.size,
      image: l.image,
      price: l.price,
      quantity: l.quantity,
      lineTotal: l.lineTotal,
    })),
    history: order.history.map((h) => ({ at: h.at.toISOString(), status: h.status, payment: h.payment })),
    version: `${order.history.length}.${order.revision}`,
    nextStatuses: followingForVendor({ ...order, status: slice.status }),
  };
}

export async function vendorUpdateOrderStatus(storeId: Types.ObjectId, number: string, input: unknown) {
  const data = validate(
    z.object({
      status: z.enum(STATUSES),
      tracking: z.string().trim().max(80).optional(),
      version: z.string().max(40),
    }),
    input,
  );

  const products = await ProductModel.find({ store: storeId }, '_id').lean();
  const productIds = products.map((p) => p._id);

  await mongoose.connection.transaction(async (session) => {
    const order = await OrderModel.findOne({ number, placedAt: { $ne: null }, 'lines.product': { $in: productIds } })
      .session(session)
      .lean();
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found');

    const slice = vendorSlice(order, storeId);
    const retrack = data.tracking !== undefined && data.tracking !== slice.tracking;
    if (slice.status === data.status && !retrack) return;

    const currentVersion = `${order.history.length}.${order.revision}`;
    if (data.version !== currentVersion) {
      throw new AppError(409, 'ORDER_CHANGED', 'This order changed meanwhile. Please refresh and try again');
    }
    if (slice.status !== data.status && !followingForVendor({ ...order, status: slice.status }).includes(data.status)) {
      throw new AppError(409, 'STATUS_NOT_ALLOWED', `Order cannot move from ${slice.status ?? 'unpaid'} to ${data.status}`);
    }

    const sid = storeId.toHexString();
    const existingFulfilments = (order.vendorFulfilments ?? []).map((vf) => ({ ...vf }));
    const isMultiVendor = existingFulfilments.length > 1;
    const now = new Date();
    const nextTracking = data.tracking ?? slice.tracking;

    if (existingFulfilments.length > 0) {
      const idx = existingFulfilments.findIndex((vf) => vf.store.toHexString() === sid);
      if (idx >= 0) {
        existingFulfilments[idx] = {
          store: storeId,
          status: data.status,
          tracking: nextTracking,
          updatedAt: now,
        };
      } else {
        existingFulfilments.push({ store: storeId, status: data.status, tracking: nextTracking, updatedAt: now });
      }
      const nextAggregate = isMultiVendor ? deriveAggregateStatus(existingFulfilments) : data.status;
      const statusChanged = nextAggregate !== order.status;
      const setFields: Record<string, unknown> = {
        vendorFulfilments: existingFulfilments,
        ...(isMultiVendor ? {} : { tracking: nextTracking }),
        ...(statusChanged ? { status: nextAggregate } : {}),
      };
      const updateOp: Record<string, unknown> = {
        $set: setFields,
        $inc: { revision: 1 },
        ...(statusChanged ? { $push: { history: entry(nextAggregate, order.paymentStatus) } } : {}),
      };
      await OrderModel.updateOne({ _id: order._id }, updateOp, { session });
      if (statusChanged && (nextAggregate === 'packed' || nextAggregate === 'shipped' || nextAggregate === 'out-for-delivery' || nextAggregate === 'delivered' || nextAggregate === 'cancelled')) {
        await queueEmail(session, order._id, nextAggregate);
      }
      return;
    }

    const set: Record<string, unknown> = retrack ? { tracking: data.tracking } : {};
    if (order.status === data.status) {
      await OrderModel.updateOne({ _id: order._id }, { $set: set, $inc: { revision: 1 } }, { session });
      return;
    }
    await OrderModel.updateOne(
      { _id: order._id },
      {
        $set: { ...set, status: data.status },
        $push: { history: entry(data.status, order.paymentStatus) },
        $inc: { revision: 1 },
      },
      { session },
    );
    if (data.status === 'packed' || data.status === 'shipped' || data.status === 'out-for-delivery' || data.status === 'delivered' || data.status === 'cancelled') {
      await queueEmail(session, order._id, data.status);
    }
  });

  return vendorGetOrder(storeId, number);
}

export async function vendorWallet(storeId: Types.ObjectId) {
  const [store, products] = await Promise.all([
    StoreModel.findById(storeId, 'commissionBps').lean(),
    ProductModel.find({ store: storeId }, '_id').lean(),
  ]);
  const fallbackBps = store?.commissionBps ?? 0;
  const productIds = products.map((p) => p._id);
  const productIdSet = new Set(productIds.map((id) => id.toHexString()));

  if (productIds.length === 0) {
    return {
      commissionBps: fallbackBps,
      grossSales: 0,
      totalCommission: 0,
      netEarnings: 0,
      availableBalance: 0,
      pendingBalance: 0,
      orderCount: 0,
      transactions: [],
    };
  }

  const orders = await OrderModel.find({
    placedAt: { $ne: null },
    status: { $ne: 'cancelled' },
    'lines.product': { $in: productIds },
  })
    .sort({ placedAt: -1, _id: -1 })
    .lean();

  let grossSales = 0;
  let totalCommission = 0;
  let netEarnings = 0;
  let availableBalance = 0;
  let pendingBalance = 0;

  const allTransactions = orders.map((o) => {
    const vendorLines = o.lines.filter((l) => productIdSet.has(l.product.toHexString()));
    const grossAmount = vendorLines.reduce((s, l) => s + l.lineTotal, 0);
    const commissionAmount = vendorLines.reduce(
      (s, l) => s + Math.round((l.lineTotal * (l.commissionBps ?? fallbackBps)) / 10_000),
      0,
    );
    const netPayout = Math.max(0, grossAmount - commissionAmount);
    const slice = vendorSlice(o, storeId);
    const settled = o.paymentStatus === 'paid' && slice.status === 'delivered';

    grossSales += grossAmount;
    totalCommission += commissionAmount;
    netEarnings += netPayout;
    if (settled) availableBalance += netPayout;
    else pendingBalance += netPayout;

    return {
      number: o.number,
      placedAt: o.placedAt?.toISOString() ?? o.createdAt.toISOString(),
      customerName: o.address.recipient || o.contact.name || 'Customer',
      paymentMethod: o.paymentMethod ?? 'online',
      paymentStatus: o.paymentStatus,
      status: slice.status,
      grossAmount,
      commissionAmount,
      netPayout,
      settlementStatus: settled ? ('settled' as const) : ('pending' as const),
    };
  });

  return {
    commissionBps: fallbackBps,
    grossSales,
    totalCommission,
    netEarnings,
    availableBalance,
    pendingBalance,
    orderCount: allTransactions.length,
    transactions: allTransactions.slice(0, 100),
  };
}
