import { StoreName } from '@shared/ui/StoreName';
import { CreditCard, Mail, MapPin, Phone, ShieldCheck, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { categoryPath, paths, searchPath } from '../route-map';
import { STORE_EMAIL, STORE_PHONES } from '../store-contact';
import type { StoreData } from '../store-data';
import type { NavItem } from './PriorityNav';
import { NewsletterForm } from './NewsletterForm';
import { SocialLinks } from './social';

const explore: readonly NavItem[] = [
  { label: 'All Products', href: paths.products },
  { label: 'New Arrivals', href: `${paths.products}?flag=new-arrival` },
  { label: 'Festive Deals', href: `${paths.products}?flag=festive` },
  { label: 'About Us', href: paths.about },
  { label: 'Blogs', href: paths.blogs },
  { label: 'Fabric Care', href: paths.fabricCare },
];

const service: readonly NavItem[] = [
  { label: 'Contact Us', href: paths.contact },
  { label: 'Track Order', href: paths.trackOrder },
  { label: 'FAQs', href: paths.faqs },
  { label: 'Shipping Policy', href: paths.shipping },
  { label: 'Returns Policy', href: paths.returns },
  { label: 'Privacy & Terms', href: paths.privacy },
];

/** Best-offer shortcuts, AJIO-style. */
const offers: readonly NavItem[] = [
  { label: 'Up to 90% Off', href: `${paths.products}?flag=festive` },
  { label: 'Under ₹999', href: `${paths.products}?maxPrice=999` },
  { label: 'Weekend Sale', href: `${paths.products}?flag=weekend-sale` },
  { label: 'Bestsellers', href: paths.bestsellers },
  { label: 'Trending Now', href: `${paths.products}?flag=trending` },
];

const DEFAULT_SEARCHES = [
  'Kanjivaram Sarees',
  'Pattu Sarees',
  'Banarasi Silk',
  'Half Sarees',
  'Georgette Sarees',
  'Cotton Dresses',
  'Kids Wear',
  'Co-ord Sets',
  'Bridal Sarees',
  'Party Wear',
] as const;

const PAYMENT_METHODS = ['UPI', 'Visa', 'Mastercard', 'RuPay', 'NetBanking'] as const;

/** Keyword terms become internal search links; good for discovery and SEO. */
const term = (label: string): NavItem => ({ label, href: searchPath(label) });

/** AJIO-style SEO link sections — a short description plus many crawlable internal links. */
const SEO_SECTIONS: readonly { title: string; blurb: string; links: readonly NavItem[] }[] = [
  {
    title: 'Sarees by Fabric',
    blurb:
      'From handwoven Kanjivaram and Banarasi silks to breezy georgette, pure cotton and sheer organza, Khushi Collections brings every saree fabric under one roof. Each weave is chosen for its drape, finish and festive sheen, so you find the perfect texture for every occasion.',
    links: [
      'Kanjivaram Silk Sarees',
      'Banarasi Silk Sarees',
      'Georgette Sarees',
      'Pure Cotton Sarees',
      'Soft Silk Sarees',
      'Organza Sarees',
      'Tissue Sarees',
      'Dola Silk Sarees',
    ].map(term),
  },
  {
    title: 'Sarees by Occasion',
    blurb:
      'Whether it is a grand wedding, an intimate reception or an everyday errand, there is a saree for the moment. Shop bridal and party-wear drapes rich in zari work, alongside lightweight daily and office-wear sarees made for all-day comfort.',
    links: [
      'Bridal Sarees',
      'Wedding Sarees',
      'Party Wear Sarees',
      'Festive Sarees',
      'Reception Sarees',
      'Daily Wear Sarees',
      'Office Wear Sarees',
    ].map(term),
  },
  {
    title: 'Sarees by Colour',
    blurb:
      'Pick your palette, from timeless reds and regal maroons to serene greens, royal blues and soft pastels. Our colour edit makes it easy to match a saree to your jewellery, your mood or the celebration you are dressing for.',
    links: [
      'Red Sarees',
      'Maroon Sarees',
      'Green Sarees',
      'Royal Blue Sarees',
      'Pink Sarees',
      'Mustard Sarees',
      'Black Sarees',
      'Gold Sarees',
    ].map(term),
  },
  {
    title: 'Shop Ethnic Wear',
    blurb:
      'Beyond sarees, explore a full ethnic wardrobe: pattu half sarees, flowing lehengas, co-ord sets, cotton dresses and party gowns. Mix traditional craftsmanship with contemporary silhouettes for weddings, festivals and everyday style.',
    links: [
      'Half Sarees',
      'Pattu Sarees',
      'Lehengas',
      'Co-ord Sets',
      'Cotton Dresses',
      'Party Gowns',
      'Frocks',
    ].map(term),
  },
  {
    title: 'Kids Wear',
    blurb:
      'Dress the little ones in festive finery, with kids pattu and half sarees, twirl-worthy frocks, lehengas and comfy co-ord sets. Soft fabrics and playful designs keep children comfortable through every celebration and family function.',
    links: [
      'Kids Pattu Sarees',
      'Kids Half Sarees',
      'Kids Frocks',
      'Kids Lehenga',
      'Kids Co-ord Sets',
      'Festive Kids Wear',
    ].map(term),
  },
  {
    title: 'Silk Weaves',
    blurb:
      "Discover India's legendary silk traditions, from Kanchipuram, Dharmavaram and Gadwal to Pochampally, Uppada and Mysore silks. Each region's signature weave and motif is handpicked for authentic craftsmanship and heirloom-quality finish.",
    links: [
      'Kanchipuram Sarees',
      'Dharmavaram Sarees',
      'Gadwal Sarees',
      'Pochampally Sarees',
      'Mysore Silk Sarees',
      'Uppada Sarees',
      'Mangalagiri Sarees',
    ].map(term),
  },
  {
    title: 'Shop by Price',
    blurb:
      'Great style at every budget. Browse wallet-friendly sarees under ₹999, versatile mid-range drapes, and premium pure-silk weaves above ₹5,000. Transparent pricing and festive discounts help you shop smart without compromise.',
    links: [
      { label: 'Sarees Under ₹999', href: `${paths.products}?maxPrice=999` },
      { label: '₹1,000 – ₹2,999', href: `${paths.products}?minPrice=1000&maxPrice=2999` },
      { label: '₹3,000 – ₹4,999', href: `${paths.products}?minPrice=3000&maxPrice=4999` },
      { label: '₹5,000 & Above', href: `${paths.products}?minPrice=5000` },
      { label: 'Budget Sarees', href: `${paths.products}?maxPrice=1999` },
      { label: 'Premium Silks', href: `${paths.products}?minPrice=5000` },
    ],
  },
  {
    title: 'Trending Collections',
    blurb:
      "Stay ahead with what is moving right now: fresh new arrivals, customer-loved bestsellers and limited festive and weekend-sale edits. The collection is updated every week, so you never miss the season's most-wanted looks.",
    links: [
      { label: 'New Arrivals', href: `${paths.products}?flag=new-arrival` },
      { label: 'Bestsellers', href: paths.bestsellers },
      { label: 'Festive Collection', href: `${paths.products}?flag=festive` },
      { label: 'Weekend Sale', href: `${paths.products}?flag=weekend-sale` },
      { label: 'Trending Now', href: `${paths.products}?flag=trending` },
      { label: 'Christmas Sale', href: `${paths.products}?flag=festive` },
    ],
  },
];

export function Footer({ data }: { data: StoreData }) {
  const categories = data.categories.slice(0, 8);
  const searches = data.searchHints.length > 0 ? data.searchHints.slice(0, 12) : DEFAULT_SEARCHES;
  return (
    <footer className="print:hidden on-dark bg-footer text-line">
      {/* Popular searches — the wrapped keyword cloud AJIO shows at the top of its footer. */}
      <div className="border-b border-white/15">
        <div className="page-container py-6">
          <h2 className="eyebrow mb-3 flex items-center gap-1.5 text-gold">
            <TrendingUp aria-hidden className="size-3.5" />
            Popular Searches
          </h2>
          <div className="flex flex-wrap gap-2">
            {searches.map((term) => (
              <Link
                key={term}
                to={searchPath(term)}
                className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs text-line/90 transition hover:border-gold hover:text-gold"
              >
                {term}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* SEO link sections — many crawlable internal links as rounded chips, AJIO-style. */}
      <div className="border-b border-white/15">
        <div className="page-container space-y-6 py-10">
          {SEO_SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="eyebrow mb-2 text-gold/90">{section.title}</h3>
              <p className="mb-3 hidden max-w-4xl text-xs leading-relaxed text-line/70 sm:block">{section.blurb}</p>
              <div className="flex flex-wrap gap-2">
                {section.links.map((link) => (
                  <Link
                    key={link.label}
                    to={link.href}
                    className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs text-line/90 transition hover:border-gold hover:text-gold"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      <div className="page-container grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-3 lg:grid-cols-6">
        {/* Brand + contact spans two columns on wide screens. */}
        <div className="col-span-2 md:col-span-3 lg:col-span-2">
          <div className="flex items-center gap-3">
            <img
              src={data.footerLogo}
              alt=""
              width={160}
              height={160}
              className="h-11 w-11 shrink-0 rounded-full border border-gold/60 object-cover shadow-md"
            />
            <p className="font-heading text-2xl font-semibold text-gold">
              <StoreName />
            </p>
          </div>
          {data.tagline && <p className="eyebrow mt-2">{data.tagline}</p>}
          {data.description && <p className="mt-4 max-w-sm text-sm text-line/90">{data.description}</p>}
          <ul className="mt-4 space-y-1.5 text-sm text-line/90">
            {STORE_PHONES.map((p) => (
              <li key={p.tel} className="flex items-center gap-2">
                <Phone aria-hidden className="size-3.5 shrink-0 text-gold" />
                <a href={`tel:${p.tel}`} className="hover:text-gold hover:underline">
                  {p.display}
                </a>
              </li>
            ))}
            <li className="flex items-center gap-2">
              <Mail aria-hidden className="size-3.5 shrink-0 text-gold" />
              <a href={`mailto:${STORE_EMAIL}`} className="hover:text-gold hover:underline">
                {STORE_EMAIL}
              </a>
            </li>
            <li className="flex items-center gap-2">
              <MapPin aria-hidden className="size-3.5 shrink-0 text-gold" />
              <span>Hyderabad, Telangana, India</span>
            </li>
          </ul>
          <div className="mt-4 flex gap-3 empty:hidden">
            <SocialLinks social={data.social} />
          </div>
        </div>

        {categories.length > 0 && (
          <Column title="Shop Categories">
            <LinkList
              links={categories.map((category) => ({ label: category.name, href: categoryPath(category.slug) }))}
            />
          </Column>
        )}
        <Column title="Explore">
          <LinkList links={explore} />
        </Column>
        <Column title="Customer Service">
          <LinkList links={service} />
        </Column>
        <Column title="Best Offers">
          <LinkList links={offers} />
        </Column>
      </div>

      {/* Newsletter band. */}
      {data.subscribe && (
        <div className="border-t border-white/15">
          <div className="page-container flex flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-heading text-lg font-semibold text-gold">Stay in Touch</h2>
              <p className="mt-1 text-sm text-line/90">Festive drops, new arrivals and members-only offers.</p>
            </div>
            <div className="w-full sm:max-w-sm">
              <NewsletterForm subscribe={data.subscribe} />
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-white/15">
        <div className="page-container flex flex-col items-start justify-between gap-4 py-5 text-sm sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} <StoreName />. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs text-gold">
              <ShieldCheck aria-hidden className="size-3.5" />
              Secure Payments:
            </span>
            {PAYMENT_METHODS.map((method) => (
              <span
                key={method}
                className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white"
              >
                <CreditCard aria-hidden className="size-3 text-gold" />
                {method}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="eyebrow mb-3 text-gold">{title}</h2>
      {children}
    </section>
  );
}

function LinkList({ links }: { links: readonly NavItem[] }) {
  return (
    <ul>
      {links.map((link) => (
        <li key={link.href}>
          <Link to={link.href} className="inline-block py-1.5 text-sm text-line/90 hover:text-gold hover:underline">
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
