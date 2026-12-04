import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { SafeImage } from '@shared/ui/SafeImage';
import type { ReactNode } from 'react';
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
    <section className="page-container [contain-intrinsic-size:auto_40rem] py-8 [content-visibility:auto] md:py-12">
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

export function PriceStrip({ data }: { data: Present<'prices'> }) {
  const currency = usePublicConfig().data?.currency;
  return (
    <nav aria-label={data.title} className="border-b border-line bg-white">
      <div className="page-container flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <h2 className="text-base font-semibold">{data.title}</h2>
        <ul className="flex min-w-0 max-w-full gap-2 overflow-x-auto p-1 max-sm:no-scrollbar sm:flex-wrap">
          {data.limits.map((limit) => (
            <li key={limit} className="shrink-0">
              <Link
                to={filtersPath({ ...NO_FILTERS, maxPrice: String(limit / 100) })}
                className="inline-flex min-h-11 items-center rounded-full border border-brown px-4 text-sm font-semibold hover:bg-cream"
              >
                Up to {currency ? formatMoney(limit, currency) : limit / 100}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

export function Categories({ data, ...retry }: { data: Present<'categories'> } & Retry) {
  return (
    <Section title={data.title} link={{ label: data.title, href: paths.products }}>
      {data.failed ? (
        <Failed what="Categories" {...retry} />
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {data.items.map((category) => (
            <li key={category.slug}>
              <Link to={categoryPath(category.slug)} className="group block h-full overflow-hidden rounded-card border border-line bg-white shadow-soft">
                <span className="block aspect-square overflow-hidden bg-line">
                  <SafeImage src={category.image} alt="" sizes="(min-width: 64rem) 25vw, 50vw" className="size-full object-cover transition-transform group-hover:scale-105" />
                </span>
                <span className="block p-4 text-center font-heading font-medium wrap-anywhere">{category.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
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
