/** Every customer route the layout links to. Pages are added by later sections. */
export const paths = {
  home: '/',
  products: '/products',
  bestsellers: '/products?flag=bestseller',
  cart: '/cart',
  checkout: '/checkout',
  wishlist: '/wishlist',
  account: '/account',
  addresses: '/account/addresses',
  orders: '/account/orders',
  trackOrder: '/track-order',
  about: '/about',
  contact: '/contact',
  blogs: '/blogs',
  faqs: '/faqs',
  shipping: '/shipping',
  returns: '/returns',
  fabricCare: '/fabric-care',
  privacy: '/privacy-policy',
  terms: '/terms-conditions',
} as const;

const withQuery = (key: string, value: string) =>
  `${paths.products}?${new URLSearchParams({ [key]: value }).toString()}`;

/** The order is named by its number; what it shows comes from the server. */
export const orderPath = (number: string) => `${paths.orders}/${number}`;
export const invoicePath = (number: string) => `${orderPath(number)}/invoice`;
const result = (page: string) => (number: string) => `${page}?${new URLSearchParams({ order: number }).toString()}`;
export const thankYouPath = result('/thank-you');
export const successPath = result('/payment/success');
export const failurePath = result('/payment/failure');

export const productPath = (slug: string) => `/product/${slug}`;
export const storePath = (slug: string) => `/store/${slug}`;
export const blogPath = (slug: string) => `/blog/${slug}`;
export const categoryPath = (slug: string) => withQuery('category', slug);
export const searchPath = (term: string) => withQuery('search', term);
