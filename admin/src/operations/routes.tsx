import { orReload } from '@shared/or-reload';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';

const DashboardPage = lazy(orReload(async () => ({ default: (await import('./DashboardPage')).DashboardPage })));
const AuditLogPage = lazy(orReload(async () => ({ default: (await import('./lists')).AuditLogPage })));
const MissedBookingsPage = lazy(orReload(async () => ({ default: (await import('./lists')).MissedBookingsPage })));
const OrdersPage = lazy(orReload(async () => ({ default: (await import('./lists')).OrdersPage })));
const TransactionsPage = lazy(orReload(async () => ({ default: (await import('./lists')).TransactionsPage })));
const InvoicePage = lazy(orReload(async () => ({ default: (await import('./OrderPage')).InvoicePage })));
const OrderPage = lazy(orReload(async () => ({ default: (await import('./OrderPage')).OrderPage })));
const AdministratorsPage = lazy(orReload(async () => ({ default: (await import('./people')).AdministratorsPage })));
const CustomersPage = lazy(orReload(async () => ({ default: (await import('./people')).CustomersPage })));

/** Keys keep two pages of the same kind from sharing what was typed. */
export const operationsRoutes: RouteObject[] = [
  { index: true, element: <DashboardPage /> },
  { path: 'orders', element: <OrdersPage key="orders" /> },
  { path: 'orders/:number', element: <OrderPage /> },
  { path: 'orders/:number/invoice', element: <InvoicePage /> },
  { path: 'rapido-orders', element: <OrdersPage key="rapido" rapido /> },
  { path: 'missed-bookings', element: <MissedBookingsPage /> },
  { path: 'transactions', element: <TransactionsPage /> },
  { path: 'customers', element: <CustomersPage /> },
  { path: 'customers/administrators', element: <AdministratorsPage /> },
  { path: 'audit-log', element: <AuditLogPage /> },
];
