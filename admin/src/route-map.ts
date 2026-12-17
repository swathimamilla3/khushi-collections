export interface AdminNavItem {
  label: string;
  href: string;
}

export interface AdminNavGroup {
  label: string;
  items: readonly AdminNavItem[];
}

export const adminHome: AdminNavItem = { label: 'Dashboard', href: '/' };

/** Every admin route the sidebar links to. Pages are added by later sections. */
export const adminNav: readonly AdminNavGroup[] = [
  {
    label: 'Operations',
    items: [
      { label: 'Orders', href: '/orders' },
      { label: 'Rapido Orders', href: '/rapido-orders' },
      { label: 'Missed Bookings', href: '/missed-bookings' },
      { label: 'Transactions', href: '/transactions' },
      { label: 'Customers', href: '/customers' },
      { label: 'Audit Log', href: '/audit-log' },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      { label: 'Products', href: '/products' },
      { label: 'Main Categories', href: '/categories/main' },
      { label: 'Sub Categories', href: '/categories/sub' },
      { label: 'Child Categories', href: '/categories/child' },
      { label: 'Attributes', href: '/attributes' },
    ],
  },
  {
    label: 'Marketplace',
    items: [{ label: 'Vendor Stores', href: '/stores' }],
  },
  {
    label: 'Marketing',
    items: [
      { label: 'Coupons', href: '/coupons' },
      { label: 'Newsletter', href: '/newsletter' },
      { label: 'Recovery Links', href: '/tracking' },
    ],
  },
  {
    label: 'Content',
    items: [
      { label: 'Home Page', href: '/content/home' },
      { label: 'About Us', href: '/content/about' },
      { label: 'Blogs', href: '/content/blogs' },
      { label: 'FAQs', href: '/content/faqs' },
      { label: 'Pages', href: '/content/pages' },
      { label: 'Reviews', href: '/reviews' },
      { label: 'Support Tickets', href: '/support' },
    ],
  },
  {
    label: 'Settings',
    items: [
      { label: 'General', href: '/settings/general' },
      { label: 'Add-on Fees', href: '/settings/fees' },
      { label: 'Shipping', href: '/settings/shipping' },
      { label: 'Tax', href: '/settings/tax' },
      { label: 'Service Cities', href: '/settings/cities' },
      { label: 'Payments', href: '/settings/payments' },
    ],
  },
];
