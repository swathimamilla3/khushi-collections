import { apiRequest } from '@shared/api/client';
import { asString, Reader, unexpected } from '@shared/api/parse';

export type DateRange = '7d' | '30d' | '90d' | 'all';

export const ORDER_STATUS_LABELS = {
  new: 'New Order',
  packed: 'Accepted',
  shipped: 'Dispatched',
  'out-for-delivery': 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS_LABELS;

export const PAYMENT_STATUS_LABELS = {
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  'refund-pending': 'Refund Pending',
  refunded: 'Refunded',
} as const;
export type PaymentStatus = keyof typeof PAYMENT_STATUS_LABELS;

const asOrderStatus = (v: unknown): OrderStatus => {
  const s = asString(v);
  if (!Object.hasOwn(ORDER_STATUS_LABELS, s)) throw unexpected();
  return s as OrderStatus;
};

const asPaymentStatus = (v: unknown): PaymentStatus => {
  const s = asString(v);
  if (!Object.hasOwn(PAYMENT_STATUS_LABELS, s)) throw unexpected();
  return s as PaymentStatus;
};

export interface DashboardData {
  range: DateRange;
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    activeProducts: number;
    pendingOrders: number;
    totalProducts: number;
    draftProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  series: { date: string; revenue: number; orders: number }[];
  recentOrders: {
    number: string;
    placedAt: string;
    customerName: string;
    itemCount: number;
    vendorTotal: number;
    currency: string;
    status: OrderStatus | null;
    paymentStatus: PaymentStatus;
    paymentMethod: 'online' | 'cod';
  }[];
  topProducts: {
    productId: string;
    name: string;
    sku: string;
    image: string | null;
    unitsSold: number;
    revenue: number;
  }[];
  inventoryAlerts: {
    productId: string;
    productName: string;
    sku: string;
    colour: string;
    size: string;
    stock: number;
    status: string;
  }[];
  orderBreakdown: { status: OrderStatus; count: number }[];
}

export interface VendorOrderLine {
  name: string;
  sku: string;
  colour: string;
  size: string;
  image: string | null;
  quantity: number;
  lineTotal: number;
  price?: number;
  slug?: string;
}

export interface VendorOrderListItem {
  number: string;
  placedAt: string;
  customerName: string;
  customerPhone: string;
  city: string;
  state: string;
  status: OrderStatus | null;
  paymentStatus: PaymentStatus;
  paymentMethod: 'online' | 'cod';
  currency: string;
  vendorQuantity: number;
  vendorTotal: number;
  lines: VendorOrderLine[];
}

export interface VendorOrderListResponse {
  items: VendorOrderListItem[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

export interface VendorOrderDetail {
  number: string;
  placedAt: string;
  status: OrderStatus | null;
  paymentStatus: PaymentStatus;
  paymentMethod: 'online' | 'cod';
  currency: string;
  fulfilment: { type: string; name: string; time: string };
  tracking: string;
  address: { recipient: string; phone: string; address: string; city: string; state: string; pin: string };
  contact: { name: string; phone: string; email: string };
  vendorTotal: number;
  commissionBps: number;
  commissionAmount: number;
  netPayout: number;
  lines: VendorOrderLine[];
  history: { at: string; status: OrderStatus | null; payment: PaymentStatus }[];
  version: string;
  nextStatuses: OrderStatus[];
}

function parseDashboard(data: unknown): DashboardData {
  const r = new Reader(data);
  const k = r.object('kpis', (kr) => ({
    totalRevenue: kr.number('totalRevenue'),
    totalOrders: kr.number('totalOrders'),
    activeProducts: kr.number('activeProducts'),
    pendingOrders: kr.number('pendingOrders'),
    totalProducts: kr.number('totalProducts'),
    draftProducts: kr.number('draftProducts'),
    lowStockCount: kr.number('lowStockCount'),
    outOfStockCount: kr.number('outOfStockCount'),
  }));
  return {
    range: (r.string('range') as DateRange) || '30d',
    kpis: k,
    series: r.list('series', (item) => {
      const sr = new Reader(item);
      return { date: sr.string('date'), revenue: sr.number('revenue'), orders: sr.number('orders') };
    }),
    recentOrders: r.list('recentOrders', (item) => {
      const or = new Reader(item);
      return {
        number: or.string('number'),
        placedAt: or.string('placedAt'),
        customerName: or.string('customerName'),
        itemCount: or.number('itemCount'),
        vendorTotal: or.number('vendorTotal'),
        currency: or.string('currency'),
        status: or.nullable('status', asOrderStatus),
        paymentStatus: asPaymentStatus(or.string('paymentStatus')),
        paymentMethod: or.string('paymentMethod') === 'cod' ? 'cod' : 'online',
      };
    }),
    topProducts: r.list('topProducts', (item) => {
      const pr = new Reader(item);
      return {
        productId: pr.string('productId'),
        name: pr.string('name'),
        sku: pr.string('sku'),
        image: pr.nullable('image', asString),
        unitsSold: pr.number('unitsSold'),
        revenue: pr.number('revenue'),
      };
    }),
    inventoryAlerts: r.list('inventoryAlerts', (item) => {
      const ir = new Reader(item);
      return {
        productId: ir.string('productId'),
        productName: ir.string('productName'),
        sku: ir.string('sku'),
        colour: ir.string('colour'),
        size: ir.string('size'),
        stock: ir.number('stock'),
        status: ir.string('status'),
      };
    }),
    orderBreakdown: r.list('orderBreakdown', (item) => {
      const br = new Reader(item);
      return { status: asOrderStatus(br.string('status')), count: br.number('count') };
    }),
  };
}

function parseLine(item: unknown): VendorOrderLine {
  const r = new Reader(item);
  return {
    name: r.string('name'),
    sku: r.string('sku'),
    colour: r.string('colour'),
    size: r.string('size'),
    image: r.nullable('image', asString),
    quantity: r.number('quantity'),
    lineTotal: r.number('lineTotal'),
  };
}

function parseOrderList(data: unknown): VendorOrderListResponse {
  const r = new Reader(data);
  return {
    items: r.list('items', (item) => {
      const or = new Reader(item);
      return {
        number: or.string('number'),
        placedAt: or.string('placedAt'),
        customerName: or.string('customerName'),
        customerPhone: or.string('customerPhone'),
        city: or.string('city'),
        state: or.string('state'),
        status: or.nullable('status', asOrderStatus),
        paymentStatus: asPaymentStatus(or.string('paymentStatus')),
        paymentMethod: or.string('paymentMethod') === 'cod' ? 'cod' : 'online',
        currency: or.string('currency'),
        vendorQuantity: or.number('vendorQuantity'),
        vendorTotal: or.number('vendorTotal'),
        lines: or.list('lines', parseLine),
      };
    }),
    page: r.number('page'),
    pageSize: r.number('pageSize'),
    total: r.number('total'),
    pageCount: r.number('pageCount'),
  };
}

function parseOrderDetail(data: unknown): VendorOrderDetail {
  const r = new Reader(data);
  return {
    number: r.string('number'),
    placedAt: r.string('placedAt'),
    status: r.nullable('status', asOrderStatus),
    paymentStatus: asPaymentStatus(r.string('paymentStatus')),
    paymentMethod: r.string('paymentMethod') === 'cod' ? 'cod' : 'online',
    currency: r.string('currency'),
    fulfilment: r.object('fulfilment', (fr) => ({ type: fr.string('type'), name: fr.string('name'), time: fr.string('time') })),
    tracking: r.string('tracking'),
    address: r.object('address', (ar) => ({
      recipient: ar.string('recipient'),
      phone: ar.string('phone'),
      address: ar.string('address'),
      city: ar.string('city'),
      state: ar.string('state'),
      pin: ar.string('pin'),
    })),
    contact: r.object('contact', (cr) => ({
      name: cr.string('name'),
      phone: cr.string('phone'),
      email: cr.string('email'),
    })),
    vendorTotal: r.number('vendorTotal'),
    commissionBps: r.number('commissionBps'),
    commissionAmount: r.number('commissionAmount'),
    netPayout: r.number('netPayout'),
    lines: r.list('lines', (item) => {
      const lr = new Reader(item);
      return {
        ...parseLine(item),
        price: lr.number('price'),
        slug: lr.string('slug'),
      };
    }),
    history: r.list('history', (item) => {
      const hr = new Reader(item);
      return {
        at: hr.string('at'),
        status: hr.nullable('status', asOrderStatus),
        payment: asPaymentStatus(hr.string('payment')),
      };
    }),
    version: r.string('version'),
    nextStatuses: r.list('nextStatuses', asOrderStatus),
  };
}

export const fetchVendorDashboard = (range: DateRange = '30d', signal?: AbortSignal) =>
  apiRequest(`/vendor/dashboard?range=${encodeURIComponent(range)}`, parseDashboard, { signal });

export function fetchVendorOrders(
  params: { status?: string; paymentStatus?: string; search?: string; page?: number },
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
  if (params.search) qs.set('search', params.search);
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  const query = qs.toString();
  return apiRequest(`/vendor/orders${query ? `?${query}` : ''}`, parseOrderList, { signal });
}

export const fetchVendorOrder = (number: string, signal?: AbortSignal) =>
  apiRequest(`/vendor/orders/${encodeURIComponent(number)}`, parseOrderDetail, { signal });

export const updateVendorOrderStatus = (
  number: string,
  body: { status: OrderStatus; tracking?: string; version: string },
) => apiRequest(`/vendor/orders/${encodeURIComponent(number)}/status`, parseOrderDetail, { method: 'PUT', body });

export interface VendorWalletTransaction {
  number: string;
  placedAt: string;
  customerName: string;
  paymentMethod: 'online' | 'cod';
  paymentStatus: PaymentStatus;
  status: OrderStatus | null;
  grossAmount: number;
  commissionAmount: number;
  netPayout: number;
  settlementStatus: 'settled' | 'pending';
}

export interface VendorWallet {
  commissionBps: number;
  grossSales: number;
  totalCommission: number;
  netEarnings: number;
  availableBalance: number;
  pendingBalance: number;
  orderCount: number;
  transactions: VendorWalletTransaction[];
}

function parseWallet(data: unknown): VendorWallet {
  const r = new Reader(data);
  return {
    commissionBps: r.number('commissionBps'),
    grossSales: r.number('grossSales'),
    totalCommission: r.number('totalCommission'),
    netEarnings: r.number('netEarnings'),
    availableBalance: r.number('availableBalance'),
    pendingBalance: r.number('pendingBalance'),
    orderCount: r.number('orderCount'),
    transactions: r.list('transactions', (item) => {
      const tr = new Reader(item);
      return {
        number: tr.string('number'),
        placedAt: tr.string('placedAt'),
        customerName: tr.string('customerName'),
        paymentMethod: tr.string('paymentMethod') === 'cod' ? 'cod' : 'online',
        paymentStatus: asPaymentStatus(tr.string('paymentStatus')),
        status: tr.nullable('status', asOrderStatus),
        grossAmount: tr.number('grossAmount'),
        commissionAmount: tr.number('commissionAmount'),
        netPayout: tr.number('netPayout'),
        settlementStatus: tr.string('settlementStatus') === 'settled' ? 'settled' : 'pending',
      };
    }),
  };
}

export const fetchVendorWallet = (signal?: AbortSignal) => apiRequest('/vendor/wallet', parseWallet, { signal });
