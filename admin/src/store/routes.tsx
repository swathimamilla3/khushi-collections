import { lazy } from 'react';
import type { RouteObject } from 'react-router';

const CouponsPage = lazy(async () => ({ default: (await import('./CouponsPage')).CouponsPage }));
const AddOnFeesPage = lazy(async () => ({ default: (await import('./settings')).AddOnFeesPage }));
const GeneralSettingsPage = lazy(async () => ({ default: (await import('./settings')).GeneralSettingsPage }));
const PaymentsPage = lazy(async () => ({ default: (await import('./settings')).PaymentsPage }));
const ServiceCitiesPage = lazy(async () => ({ default: (await import('./settings')).ServiceCitiesPage }));
const TaxPage = lazy(async () => ({ default: (await import('./settings')).TaxPage }));
const ShippingPage = lazy(async () => ({ default: (await import('./ShippingPage')).ShippingPage }));

/** Keys keep two pages of the same kind from sharing what was typed. */
export const storeRoutes: RouteObject[] = [
  { path: 'coupons', element: <CouponsPage /> },
  { path: 'settings/general', element: <GeneralSettingsPage key="general" /> },
  { path: 'settings/fees', element: <AddOnFeesPage key="fees" /> },
  { path: 'settings/shipping', element: <ShippingPage /> },
  { path: 'settings/tax', element: <TaxPage key="tax" /> },
  { path: 'settings/cities', element: <ServiceCitiesPage key="cities" /> },
  { path: 'settings/payments', element: <PaymentsPage /> },
];
