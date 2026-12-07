import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { Carousel } from '@shared/ui/Carousel';
import { ProductCard } from '@shared/ui/ProductCard';
import { SafeImage } from '@shared/ui/SafeImage';
import { ArrowLeft, ArrowRight, Bookmark, Heart, MessageCircle, MoreHorizontal, Send, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { HomeData, HomeRow, Story } from '../api/home';
import { toCard } from '../catalogue/card';
import { filtersPath, NO_FILTERS } from '../catalogue/filters';
import { NewsletterForm } from '../layout/NewsletterForm';
import { useNewsletterShown } from '../layout/newsletter-place';
import { categoryPath, paths } from '../route-map';
import { useStoreData } from '../store-data';
import { SmartLink } from './SmartLink';

type Present<K extends keyof HomeData> = NonNullable<HomeData[K]>;

/** Fallback Instagram link if the store settings do not provide one. */
const INSTAGRAM_URL = 'https://www.instagram.com/khushi_collections';

function Section({ title, link, children }: { title: string; link?: { label: string; href: string }; children: ReactNode }) {
  return (
    // What is not near the screen is laid out when it comes near.
    <section className="reveal page-container [contain-intrinsic-size:auto_40rem] py-8 [content-visibility:auto] md:py-12">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-button wrap-anywhere md:text-3xl">{title}</h2>
          <span aria-hidden className="mt-2 block h-0.5 w-14 rounded-full bg-gradient-to-r from-gold to-gold/0" />
        </div>
        {link && (
          <Link
            to={link.href}
            className="group inline-flex min-h-11 items-center gap-1.5 rounded-full border border-button/30 px-4 py-2 text-sm font-semibold text-button transition hover:border-button hover:bg-button hover:text-white"
          >
            View All<span className="sr-only"> {link.label}</span>
            <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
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
    <nav aria-label={data.title} className="border-b border-line bg-[#fbf4ea]">
      <div className="page-container py-3.5 sm:py-5">
        <div className="mb-3 flex items-center justify-center gap-2.5 sm:gap-3">
          <span aria-hidden className="h-px w-8 bg-gradient-to-r from-transparent to-button/50 sm:w-12" />
          <ArrowRight aria-hidden className="size-4 text-button/60" />
          <h2 className="font-heading text-xl font-bold tracking-tight text-button sm:text-2xl">{data.title}</h2>
          <ArrowLeft aria-hidden className="size-4 text-button/60" />
          <span aria-hidden className="h-px w-8 bg-gradient-to-l from-transparent to-button/50 sm:w-12" />
        </div>
        <ul className="flex gap-3 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap sm:justify-center">
          {pills.map((pill, i) => (
            <li key={pill.key} className="shrink-0">
              <Link
                to={pill.to}
                className={cx(
                  'inline-flex min-h-11 items-center gap-2 rounded-full border bg-white px-5 text-sm font-semibold whitespace-nowrap transition',
                  i === 0 ? 'border-button text-button shadow-sm' : 'border-line text-dark hover:border-gold hover:text-button',
                )}
              >
                <Tag aria-hidden className="size-4 text-gold" />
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
    <section className="reveal page-container py-5 md:py-10">
      <div className="mb-4 space-y-2 text-center md:mb-6 md:space-y-3">
        <div className="flex items-center justify-center gap-2.5">
          <span aria-hidden className="text-sm text-gold-deep sm:text-lg">✦✦</span>
          <h2 className="font-heading text-xl font-bold tracking-wide text-button uppercase wrap-anywhere md:text-3xl">
            {data.title}
          </h2>
          <span aria-hidden className="text-sm text-gold-deep sm:text-lg">✦✦</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {data.promoText && (
            <div className="inline-flex items-center gap-2 rounded-full border border-gold bg-white/90 px-3.5 py-1 text-xs font-semibold tracking-wide text-dark shadow-xs">
              <span aria-hidden className="text-gold-deep">✦</span>
              <span>{data.promoText}</span>
              {promoCode && (
                <button
                  type="button"
                  onClick={() => void copyPromo()}
                  className="ml-1 rounded-full bg-gold/25 px-2 py-0.5 text-[10px] font-bold tracking-wider text-button uppercase hover:bg-gold/40"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          )}
          <Link to={paths.products} className="inline-flex min-h-10 items-center text-sm font-semibold text-brown underline">
            View All<span className="sr-only"> {data.title}</span>
          </Link>
          {data.offerLabel && (
            <SmartLink
              href={data.offerHref ?? paths.products}
              className="inline-flex min-h-10 items-center text-sm font-semibold text-button hover:text-brown"
            >
              {data.offerLabel} →
            </SmartLink>
          )}
        </div>
      </div>

      {data.failed ? (
        <Failed what="Categories" {...retry} />
      ) : (
        <ul className="flex flex-wrap justify-center gap-4">
          {data.items.map((category, idx) => {
            const imgAnim = [
              'transition-transform duration-500 ease-out group-hover:scale-110',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:-rotate-2',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:translate-x-1.5',
              'transition-transform duration-500 ease-out group-hover:scale-110 group-hover:rotate-2',
            ][idx % 4];
            const cardAnim = [
              'hover:-translate-y-1.5 hover:shadow-xl',
              'hover:-translate-y-1 hover:shadow-xl',
              'hover:scale-[1.02] hover:shadow-xl',
              'hover:-translate-y-1.5 hover:shadow-xl',
            ][idx % 4];
            return (
              <li
                key={category.slug}
                className="reveal w-[calc(50%-0.5rem)] pb-3 sm:w-[calc(33.333%-0.7rem)] lg:w-[calc(25%-0.75rem)] xl:w-[calc(20%-0.8rem)]"
                style={{ animationDelay: `${idx * 80}ms` }}
              >
                <Link
                  to={categoryPath(category.slug)}
                  className={cx(
                    'group relative block h-full rounded-[1.4rem] bg-gradient-to-br from-[#f4dc8e] via-[#c7952c] to-[#f4dc8e] p-[2.5px] shadow-soft transition-all duration-300',
                    cardAnim,
                  )}
                >
                  <span className="relative block aspect-4/5 overflow-hidden rounded-[calc(1.4rem-2.5px)] bg-[#140a10]">
                    <SafeImage
                      src={category.image}
                      alt=""
                      sizes="(min-width: 80rem) 20vw, (min-width: 64rem) 25vw, 50vw"
                      className={cx('size-full object-cover object-top', imgAnim)}
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/90 via-black/50 to-transparent"
                    />
                    <span className="absolute inset-x-2 bottom-6 flex flex-col items-center text-center sm:bottom-7">
                      <span className="font-heading text-sm font-bold tracking-wide text-white drop-shadow-sm wrap-anywhere sm:text-base">
                        {category.name}
                      </span>
                      {category.offerText && (
                        <span className="mt-0.5 text-[11px] font-medium text-white/85 wrap-anywhere">
                          {category.offerText}
                        </span>
                      )}
                    </span>
                  </span>
                  {category.badge && (
                    <span className="absolute -bottom-3 left-1/2 z-1 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-gold bg-[#140a10] px-3.5 py-1 text-[11px] font-bold tracking-wider text-white uppercase shadow-md sm:px-4 sm:text-xs">
                      {category.badge}
                    </span>
                  )}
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
    <section className="reveal border-y border-line/70 bg-gradient-to-b from-cream via-white to-cream">
      <div className="page-container py-12 md:py-16">
        <div className={cx('grid items-center gap-8 lg:gap-12', data.image !== null && 'md:grid-cols-2')}>
          {data.image && (
            <div className="group rounded-[2rem] border border-gold/55 bg-white p-2 shadow-soft">
              <div className="aspect-4/3 overflow-hidden rounded-[1.5rem] bg-line">
                <SafeImage
                  src={data.image.url}
                  alt={data.image.alt}
                  sizes="(min-width: 64rem) 50vw, 100vw"
                  className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
              </div>
            </div>
          )}
          <div className="min-w-0 wrap-anywhere">
            <p className="eyebrow inline-flex items-center gap-1.5 rounded-full border border-gold/55 bg-cream px-3 py-1 text-button">
              <span aria-hidden className="text-gold-deep">✦</span>
              <span>Artisan Heritage</span>
            </p>
            {data.title && (
              <h2 className="mt-3 font-heading text-2xl font-semibold tracking-tight text-button md:text-3xl lg:text-4xl">
                {data.title}
              </h2>
            )}
            <div aria-hidden className="mt-3 h-0.5 w-16 rounded-full bg-gradient-to-r from-gold to-transparent" />
            {data.text && <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted">{data.text}</p>}
          </div>
        </div>
        {data.steps.length > 0 && (
          <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.steps.map((step, i) => (
              <li
                key={i}
                className="flex gap-4 rounded-2xl border border-gold/35 bg-cream/75 p-5 shadow-xs transition hover:-translate-y-1 hover:border-gold"
              >
                <span
                  aria-hidden
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-button font-heading text-sm font-semibold text-white shadow-xs"
                >
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="font-heading font-semibold text-dark">{step.title}</h3>
                  {step.text && <p className="mt-1 text-sm leading-relaxed text-muted">{step.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

/**
 * Founder introduction. Image + copy are placeholders until the real founder
 * photo and bio are supplied; swap FOUNDER.image for an uploaded photo URL.
 */
const FOUNDER = {
  eyebrow: 'Meet the Founder',
  heading: 'The Heart Behind Khushi Collections',
  image: '' as string,
  paragraphs: [
    'Khushi Collections grew from a lifelong love for the handwoven sarees of South India — the quiet rhythm of the pit-loom, the shimmer of real zari, and the stories each drape carries from one generation to the next.',
    'What began as a personal pursuit of the perfect saree is now a promise: to bring you authentic weaves, fair prices and festive-ready style, while supporting the artisan families who make every piece possible.',
  ],
  quote: '“Every saree we curate is one I would proudly wear myself.”',
  name: 'Khushi',
  role: 'Founder, Khushi Collections',
};

export function FounderSection() {
  return (
    <section className="reveal border-y border-line/70 bg-gradient-to-b from-cream via-white to-cream">
      <div className="page-container grid gap-8 py-12 md:grid-cols-2 md:items-center md:py-16">
        <div className="relative overflow-hidden rounded-card border border-line bg-[#F5EFE4] shadow-soft">
          <SafeImage
            src={FOUNDER.image || undefined}
            alt={FOUNDER.image ? FOUNDER.name : ''}
            className="aspect-4/5 w-full object-cover"
          />
        </div>
        <div>
          <p className="eyebrow inline-flex items-center rounded-full border border-gold/50 bg-gold/10 px-3 py-1 text-brown">
            {FOUNDER.eyebrow}
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-button md:text-4xl">{FOUNDER.heading}</h2>
          <span aria-hidden className="mt-3 block h-0.5 w-16 rounded-full bg-gradient-to-r from-gold to-gold/0" />
          {FOUNDER.paragraphs.map((text, i) => (
            <p key={i} className="mt-4 leading-relaxed text-muted">
              {text}
            </p>
          ))}
          <blockquote className="mt-5 border-l-2 border-gold pl-4 font-heading text-lg text-dark italic">
            {FOUNDER.quote}
          </blockquote>
          <p className="mt-4 font-semibold text-button">{FOUNDER.name}</p>
          <p className="text-sm text-muted">{FOUNDER.role}</p>
        </div>
      </div>
    </section>
  );
}

/** Stored pictures and links only: nothing is loaded from a social network. */
const INSTAGRAM_ICON = 'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm5 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm5-1.5v.01';

function InstagramGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={INSTAGRAM_ICON} />
    </svg>
  );
}

export function SocialFeed({ data }: { data: Present<'social'> }) {
  const store = useStoreData();
  const instagram = store.social.instagram || INSTAGRAM_URL;
  const base = instagram.split(/[?#]/)[0] ?? instagram;
  const segment = (base.replace(/\/+$/, '').split('/').pop() || '').toLowerCase();
  const handle = segment && segment !== 'instagram' && !segment.includes('.') ? segment : 'khushi_collections';
  return (
    <Section title={data.title}>
      <a
        href={instagram}
        target="_blank"
        rel="noopener noreferrer"
        className="mb-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#8a3ab9] via-[#cd486b] to-[#fbad50] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105"
      >
        <InstagramGlyph className="size-4" />@{handle}
        <span className="opacity-90">· Follow on Instagram</span>
      </a>
      {/* Each tile is framed like an Instagram post: profile header, image, action bar. */}
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {data.entries.map((entry, i) => (
          <li key={i}>
            <article className="group overflow-hidden rounded-2xl border border-line bg-white shadow-sm transition hover:shadow-md">
              <header className="flex items-center gap-2.5 px-3 py-2.5">
                <a
                  href={instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${handle} on Instagram`}
                  className="flex min-w-0 items-center gap-2.5"
                >
                  <span className="block shrink-0 rounded-full bg-gradient-to-tr from-[#fbad50] via-[#cd486b] to-[#8a3ab9] p-[2px]">
                    <img
                      src={store.logo}
                      alt=""
                      width={32}
                      height={32}
                      className="size-8 rounded-full border-2 border-white bg-white object-cover"
                    />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <p className="truncate text-sm font-semibold text-dark">{handle}</p>
                    <p className="truncate text-[11px] text-muted">Hyderabad, India</p>
                  </div>
                </a>
                <MoreHorizontal aria-hidden className="ml-auto size-5 shrink-0 text-muted" />
              </header>
              <a
                href={instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`View ${handle} on Instagram`}
                className="block aspect-square overflow-hidden bg-line"
              >
                <SafeImage
                  src={entry.image.url}
                  alt={entry.image.alt}
                  sizes="(min-width: 64rem) 30vw, (min-width: 40rem) 45vw, 100vw"
                  className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </a>
              <div className="px-3 pt-3 pb-3.5">
                <div className="flex items-center gap-4 text-dark">
                  <Heart aria-hidden className="size-6 transition hover:text-button" />
                  <MessageCircle aria-hidden className="size-6" />
                  <Send aria-hidden className="size-6" />
                  <Bookmark aria-hidden className="ml-auto size-6" />
                </div>
                <p className="mt-2.5 line-clamp-2 text-sm text-muted">
                  <span className="font-semibold text-dark">{handle}</span>{' '}
                  {entry.image.alt || 'Handwoven elegance, made for every celebration ✨'}
                </p>
              </div>
            </article>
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
