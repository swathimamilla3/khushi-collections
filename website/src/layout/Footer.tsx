import { StoreName } from '@shared/ui/StoreName';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { paths } from '../route-map';
import type { StoreData } from '../store-data';
import type { NavItem } from './PriorityNav';
import { NewsletterForm } from './NewsletterForm';
import { useNewsletterShownElsewhere } from './newsletter-place';
import { SocialLinks } from './social';

const navigation: readonly NavItem[] = [
  { label: 'All Products', href: paths.products },
  { label: 'About Us', href: paths.about },
  { label: 'Blogs', href: paths.blogs },
  { label: 'Fabric Care', href: paths.fabricCare },
];

const service: readonly NavItem[] = [
  { label: 'Contact Us', href: paths.contact },
  { label: 'Track Order', href: paths.trackOrder },
  { label: 'FAQs', href: paths.faqs },
  { label: 'Shipping', href: paths.shipping },
  { label: 'Returns', href: paths.returns },
  { label: 'Privacy Policy', href: paths.privacy },
  { label: 'Terms and Conditions', href: paths.terms },
];

export function Footer({ data }: { data: StoreData }) {
  // One signup per page: the home page's own section, when it is shown, is that one.
  const elsewhere = useNewsletterShownElsewhere();
  return (
    <footer className="print:hidden on-dark bg-footer text-line">
      <div className="page-container grid grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-10 py-12">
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
          {data.description && <p className="mt-4">{data.description}</p>}
          <div className="mt-4 flex gap-3 empty:hidden">
            <SocialLinks social={data.social} />
          </div>
        </div>
        <LinkColumn title="Explore" links={navigation} />
        <LinkColumn title="Customer Service" links={service} />
        {data.subscribe && !elsewhere && (
          <Column title="Newsletter">
            <NewsletterForm subscribe={data.subscribe} />
          </Column>
        )}
      </div>
      <div className="border-t border-white/15">
        <p className="page-container py-5 text-sm">
          © {new Date().getFullYear()} <StoreName />. All rights reserved.
        </p>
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
