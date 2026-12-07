import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { SafeImage } from '@shared/ui/SafeImage';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { HomeData, HomeRow, Story } from '../api/home';
import { toCard } from '../catalogue/card';
import { filtersPath, NO_FILTERS } from '../catalogue/filters';
import { NewsletterForm } from '../layout/NewsletterForm';
import { useNewsletterShown } from '../layout/newsletter-place';
import { categoryPath, paths } from '../route-map';
import { SmartLink } from './SmartLink';

type Present<K extends keyof HomeData> = NonNullable<HomeData[K]>;

function Section({ title, link, children }: { title: string; link?: { label: string; href: string }; children: ReactNode }) {
  return (
    // What is not near the screen is laid out when it comes near.
    <section className="reveal page-container [contain-intrinsic-size:auto_40rem] py-8 [content-visibility:auto] md:py-12">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-2xl font-semibold wrap-anywhere md:text-3xl">{title}</h2>
        {link && (
          <Link to={link.href} className="inline-flex min-h-11 items-center font-semibold text-brown underline">
            View All<span className="sr-only"> {link.label}</span>
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function Failed({ what, retry, retrying }: { what: string; retry: () => void; retrying: boolean }) {
  return (
    <div>
      <p className="text-muted">{what} could not be loaded.</p>
      <Button variant="secondary" className="mt-3" loading={retrying} onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

interface Retry {
  retry: () => void;
  retrying: boolean;
}

const FOUR_TIER_LIMITS = [99_900, 299_900, 499_900, 500_000];

export function PriceStrip({ data }: { data: Present<'prices'> }) {
  const currency = usePublicConfig().data?.currency;
  const isFourTier =
    data.limits.length === FOUR_TIER_LIMITS.length &&
    data.limits.every((v, i) => v === FOUR_TIER_LIMITS[i]);

  const pills = isFourTier
    ? [
        { key: 'under-999', label: 'Under ₹999', to: filtersPath({ ...NO_FILTERS, maxPrice: '999' }) },
        { key: '999-2999', label: '₹999 - ₹2,999', to: filtersPath({ ...NO_FILTERS, minPrice: '999', maxPrice: '2999' }) },
        { key: '3000-4999', label: '₹3,000 - ₹4,999', to: filtersPath({ ...NO_FILTERS, minPrice: '3000', maxPrice: '4999' }) },
        { key: '5000-plus', label: '₹5,000+', to: filtersPath({ ...NO_FILTERS, minPrice: '5000' }) },
      ]
    : data.limits.map((limit) => ({
        key: String(limit),
        label: `Up to ${currency ? formatMoney(limit, currency) : limit / 100}`,
        to: filtersPath({ ...NO_FILTERS, maxPrice: String(limit / 100) }),
      }));

  return (
    <nav aria-label={data.title} className="border-b border-line bg-white">
      <div className="page-container flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <h2 className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">{data.title}</h2>
        <ul className="flex min-w-0 max-w-full gap-2 overflow-x-auto p-1 max-sm:no-scrollbar sm:flex-wrap">
          {pills.map((pill) => (
            <li key={pill.key} className="shrink-0">
              <Link
                to={pill.to}
                className="inline-flex min-h-10 items-center rounded-full border border-gold bg-white px-4 text-sm font-medium text-dark transition hover:bg-cream"
              >
                {pill.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

function extractPromoCode(promoText: string): string | null {
  const match = promoText.match(/code\s*[:-]\s*([A-Z0-9_-]{3,32})/i);
  return match?.[1]?.toUpperCase() ?? null;
}

export function Categories({ data, ...retry }: { data: Present<'categories'> } & Retry) {
  const [copied, setCopied] = useState(false);
  const promoCode = data.promoText ? extractPromoCode(data.promoText) : null;

  const copyPromo = async () => {
    const value = promoCode ?? data.promoText;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in non-HTTPS or test environments.
    }
  };

  return (
    <section className="reveal page-container py-8 md:py-12">
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-semibold wrap-anywhere md:text-3xl">{data.title}</h2>
            {data.promoText && (
              <div className="hidden items-center gap-2 rounded-full border border-gold bg-white/85 px-3.5 py-1 text-xs font-semibold tracking-wide text-dark shadow-xs lg:inline-flex">
                <span aria-hidden className="text-gold-deep">✦</span>
                <span>{data.promoText}</span>
                {promoCode && (
                  <button
                    type="button"
                    onClick={() => void copyPromo()}
                    className="ml-1 rounded-full bg-gold/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-button uppercase hover:bg-gold/35"
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-4">
            <Link to={paths.products} className="inline-flex min-h-11 items-center font-semibold text-brown underline">
              View All<span className="sr-only"> {data.title}</span>
            </Link>
            {data.offerLabel && (
              <SmartLink
                href={data.offerHref ?? paths.products}
                className="hidden min-h-11 items-center text-sm font-semibold text-button hover:text-brown sm:inline-flex"
              >
                {data.offerLabel} →
              </SmartLink>
            )}
          </div>
        </div>

        {data.promoText && (
          <div className="flex items-center justify-between gap-2 rounded-full border border-gold bg-white/90 px-3.5 py-2 text-xs font-semibold text-dark shadow-xs lg:hidden">
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="shrink-0 text-gold-deep">✦</span>
              <span className="truncate">{data.promoText}</span>
            </span>
            {promoCode && (
              <button
                type="button"
                onClick={() => void copyPromo()}
                className="shrink-0 rounded-full bg-gold/20 px-2.5 py-1 text-[10px] font-bold tracking-wider text-button uppercase hover:bg-gold/35"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
        )}
      </div>

      {data.failed ? (
        <Failed what="Categories" {...retry} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {data.items.map((category, idx) => {
            const imgAnim = [
              'transition-transform duration-500 ease-out group-hover:scale-110',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:-rotate-2',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:translate-x-1.5',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:rotate-2',
            ][idx % 4];
            const cardAnim = [
              'hover:-translate-y-1.5 hover:shadow-xl',
              'hover:-translate-y-1 hover:ring-2 hover:ring-gold/50',
              'hover:scale-[1.02] hover:shadow-xl',
              'hover:-translate-y-1.5 hover:ring-2 hover:ring-button/35',
            ][idx % 4];
            return (
              <li key={category.slug} className="reveal" style={{ animationDelay: `${idx * 80}ms` }}>
                <Link
                  to={categoryPath(category.slug)}
                  className={cx(
                    'group block h-full overflow-hidden rounded-3xl border border-line bg-white shadow-soft transition-all duration-300 hover:border-gold/70 md:rounded-card',
                    cardAnim,
                  )}
                >
                  <span className="relative block aspect-4/5 overflow-hidden bg-line sm:aspect-square">
                    <SafeImage
                      src={category.image}
                      alt=""
                      sizes="(min-width: 64rem) 25vw, 50vw"
                      className={cx('size-full object-cover object-top', imgAnim)}
                    />
                    {category.badge && (
                    <span className="absolute bottom-2.5 left-2.5 max-w-[calc(100%-1.25rem)] truncate rounded-full border border-white/70 bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-dark uppercase shadow-sm backdrop-blur-md sm:bottom-3 sm:left-3 sm:px-3 sm:py-1 sm:text-[11px]">
                      {category.badge}
                    </span>
                  )}
                </span>
                <span className="block px-3 py-3.5 text-center sm:p-4">
                  <span className="block font-heading text-sm font-semibold text-dark wrap-anywhere sm:text-base">
                    {category.name}
                  </span>
                  {category.offerText && (
                    <span className="mt-1 block text-[11px] leading-snug text-muted wrap-anywhere sm:text-xs">
                      {category.offerText}
                    </span>
                  )}
                </span>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function Row({ data, ...retry }: { data: HomeRow } & Retry) {
  const currency = usePublicConfig().data?.currency;
  return (
    <Section title={data.title} link={{ label: data.title, href: filtersPath({ ...NO_FILTERS, flags: [data.flag] }) }}>
      {data.failed ? (
        <Failed what="These products" {...retry} />
      ) : (
        <Carousel label={data.title}>
          {data.items.map((product) => (
            <ProductCard key={product.id} product={toCard(product, currency)} />
          ))}
        </Carousel>
      )}
    </Section>
  );
}

export function StorySection({ data }: { data: Story }) {
  return (
    <section className="bg-white">
      <div className="page-container py-12 md:py-16">
        <div className={cx('grid items-center gap-10', data.image !== null && 'md:grid-cols-2')}>
          {data.image && (
            <div className="aspect-4/3 overflow-hidden rounded-card bg-line">
              <SafeImage src={data.image.url} alt={data.image.alt} sizes="(min-width: 64rem) 50vw, 100vw" className="size-full object-cover" />
            </div>
          )}
          <div className="min-w-0 wrap-anywhere">
            {data.title && <h2 className="text-2xl font-semibold md:text-3xl">{data.title}</h2>}
            {data.text && <p className="mt-4 whitespace-pre-line">{data.text}</p>}
          </div>
        </div>
        {data.steps.length > 0 && (
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.steps.map((step, i) => (
              <li key={i} className="flex gap-4">
                <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-button font-heading font-semibold text-white">
                  {i + 1}
                </span>
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="font-semibold">{step.title}</h3>
                  {step.text && <p className="mt-1 text-muted">{step.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

/** Stored pictures and links only: nothing is loaded from a social network. */
export function SocialFeed({ data }: { data: Present<'social'> }) {
  return (
    <Section title={data.title}>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {data.entries.map((entry, i) => (
          <li key={i}>
            <SmartLink href={entry.href} className="block aspect-square overflow-hidden rounded-3xl bg-line">
              <SafeImage src={entry.image.url} alt={entry.image.alt} sizes="(min-width: 64rem) 25vw, 50vw" className="size-full object-cover" />
            </SmartLink>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Values({ data }: { data: Present<'values'> }) {
  return (
    <Section title={data.title}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.items.map((item, i) => (
          <li key={i} className="rounded-card border border-line bg-white p-6 wrap-anywhere">
            <h3 className="font-semibold">{item.title}</h3>
            {item.text && <p className="mt-2 text-muted">{item.text}</p>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Newsletter({ data, subscribe }: { data: Present<'newsletter'>; subscribe: (email: string) => Promise<string> }) {
  useNewsletterShown();
  return (
    <section className="on-dark bg-button text-white">
      <div className="page-container grid gap-6 py-12 md:grid-cols-2 md:items-center">
        <div className="min-w-0 wrap-anywhere">
          <h2 className="text-2xl font-semibold">{data.title}</h2>
          {data.text && <p className="mt-2">{data.text}</p>}
        </div>
        <NewsletterForm subscribe={subscribe} />
      </div>
    </section>
  );
}
