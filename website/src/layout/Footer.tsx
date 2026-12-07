import { StoreName } from '@shared/ui/StoreName';
import { CreditCard, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { paths } from '../route-map';
import type { StoreData } from '../store-data';
import type { NavItem } from './PriorityNav';
import { NewsletterForm } from './NewsletterForm';
import { SocialLinks } from './social';

const navigation: readonly NavItem[] = [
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

const PAYMENT_METHODS = ['UPI', 'Visa', 'Mastercard', 'RuPay', 'NetBanking'] as const;

export function Footer({ data }: { data: StoreData }) {
  return (
    <footer className="print:hidden on-dark bg-footer text-line">
      <div className="page-container grid grid-cols-1 gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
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
          {data.description && <p className="mt-4 text-sm text-line/90">{data.description}</p>}
          <ul className="mt-4 space-y-1.5 text-sm text-line/90">
            <li className="flex items-center gap-2">
              <Phone aria-hidden className="size-3.5 shrink-0 text-gold" />
              <a href="tel:+914023456789" className="hover:text-gold hover:underline">
                +91 40 2345 6789
              </a>
            </li>
            <li className="flex items-center gap-2">
              <Mail aria-hidden className="size-3.5 shrink-0 text-gold" />
              <a href="mailto:support@kushicollections.com" className="hover:text-gold hover:underline">
                support@kushicollections.com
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
        <LinkColumn title="Explore" links={navigation} />
        <LinkColumn title="Customer Service" links={service} />
        {data.subscribe && (
          <Column title="Newsletter">
            <NewsletterForm subscribe={data.subscribe} />
          </Column>
        )}
      </div>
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

function LinkColumn({ title, links }: { title: string; links: readonly NavItem[] }) {
  return (
    <Column title={title}>
      <ul>
        {links.map((link) => (
          <li key={link.href}>
            <Link to={link.href} className="inline-block py-1.5 hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </Column>
  );
}
