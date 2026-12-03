import type { RouteObject } from 'react-router';
import { DashboardPage } from './DashboardPage';
import { AuditLogPage, MissedBookingsPage, OrdersPage, TransactionsPage } from './lists';
import { InvoicePage, OrderPage } from './OrderPage';
import { AdministratorsPage, CustomersPage } from './people';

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
