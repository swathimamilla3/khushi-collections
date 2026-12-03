import type { RouteObject } from 'react-router';
import { CouponsPage } from './CouponsPage';
import { AddOnFeesPage, GeneralSettingsPage, PaymentsPage, ServiceCitiesPage, TaxPage } from './settings';
import { ShippingPage } from './ShippingPage';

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
