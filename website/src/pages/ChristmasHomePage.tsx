import { cx } from '@shared/cx';
import { ArrowRight, Gift, Heart, Snowflake, Sparkles, Star, Tag, Truck } from 'lucide-react';
import { Link } from 'react-router';

/**
 * A standalone, premium festive landing page — UI only, self-contained.
 * Built around the real festive creatives in /images/hero. It does not touch
 * or depend on the live HomePage. Routed at /homepage-christmas.
 */
export function ChristmasHomePage() {
  return (
    <div className="overflow-hidden bg-cream">
      <PromoBar />
      <Hero />
      <TrustRow />
      <FestiveEdit />
      <OfferBanner />
      <ShopByPrice />
      <GiftingStrip />
      <Countdown />
      <Newsletter />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function PromoBar() {
  return (
    <div className="bg-button text-cream">
      <div className="page-container flex items-center justify-center gap-2.5 py-2 text-center text-xs font-semibold tracking-wide sm:text-sm">
        <Snowflake aria-hidden className="size-4 shrink-0 text-gold twinkle" />
        <span>
          Christmas Grand Sale — up to <span className="text-gold">90% OFF</span> · Code{' '}
          <span className="rounded bg-gold/20 px-1.5 py-0.5 font-bold text-gold">XMAS90</span> · Free shipping over ₹999
        </span>
        <Snowflake aria-hidden className="size-4 shrink-0 text-gold twinkle" />
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative isolate bg-gradient-to-br from-[#4a0f28] via-button to-[#260814] text-cream">
      <Snow />
      <span aria-hidden className="absolute -top-24 right-0 size-80 rounded-full bg-gold/15 blur-[90px] glow-pulse" />
      <span aria-hidden className="absolute -bottom-28 -left-16 size-80 rounded-full bg-brown/40 blur-[90px] glow-pulse" />

      <div className="page-container relative grid items-center gap-12 py-16 md:py-24 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Copy */}
        <div className="text-center lg:text-left">
          <span className="eyebrow inline-flex items-center gap-2 rounded-full border border-gold/40 bg-white/5 px-4 py-1.5 text-gold">
            <Sparkles aria-hidden className="size-3.5" /> The Christmas Edit · 2025
          </span>
          <h1 className="mt-6 font-heading text-[2.6rem] leading-[1.05] font-bold sm:text-6xl md:text-7xl">
            Merry
            <span className="mt-1 block bg-gradient-to-r from-[#f6e3a1] via-gold to-[#f6e3a1] bg-clip-text text-transparent">
              Christmas
            </span>
            <span className="mt-2 block font-body text-lg font-normal text-cream/80 sm:text-2xl">
              dressed in gold &amp; grace
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-md text-sm text-cream/80 lg:mx-0 md:text-base">
            Handwoven silks, half sarees and festive dresses — wrapped and ready to gift. Unwrap up to{' '}
            <span className="font-semibold text-gold">90% off</span> this season of joy.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link
              to="/products?flag=festive"
              className="group inline-flex items-center gap-2 rounded-full bg-gold px-8 py-3.5 text-sm font-bold text-button shadow-soft transition hover:brightness-105"
            >
              Shop the Sale
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/products"
              className="inline-flex items-center gap-2 rounded-full border border-gold/50 px-8 py-3.5 text-sm font-semibold text-cream transition hover:bg-white/10"
            >
              Explore Collection
            </Link>
          </div>
          <dl className="mx-auto mt-11 grid max-w-md grid-cols-3 divide-x divide-gold/20 lg:mx-0">
            {[
              ['90%', 'Max Off'],
              ['500+', 'Festive Styles'],
              ['24×7', 'Support'],
            ].map(([n, l]) => (
              <div key={l} className="px-2 text-center lg:first:pl-0 lg:text-left">
                <dt className="font-heading text-2xl font-bold text-gold md:text-3xl">{n}</dt>
                <dd className="mt-0.5 text-[11px] tracking-wide text-cream/65 uppercase">{l}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Featured creative */}
        <div className="relative mx-auto w-full max-w-sm lg:max-w-md">
          <span aria-hidden className="absolute -top-5 -left-5 hidden size-24 rounded-full border border-gold/30 lg:block" />
          <span aria-hidden className="ornament-sway absolute -top-4 right-6 z-10 text-3xl">🎄</span>
          <Link
            to="/products?flag=festive"
            aria-label="Shop Half Sarees and Festive Dresses — up to 75% off"
            className="group relative block overflow-hidden rounded-card border-2 border-gold/40 shadow-soft"
          >
            <img
              src="/images/hero/half-sarees-banner.png"
              alt="Winter celebration — Half Sarees and Festive Dresses up to 75% off"
              width={1199}
              height={1312}
              fetchPriority="high"
              className="block w-full transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Snow() {
  const flakes = [
    { l: '6%', d: '0s', s: 'size-3' },
    { l: '19%', d: '1.1s', s: 'size-2' },
    { l: '34%', d: '0.5s', s: 'size-4' },
    { l: '52%', d: '1.6s', s: 'size-2.5' },
    { l: '68%', d: '0.3s', s: 'size-3' },
    { l: '83%', d: '2s', s: 'size-2' },
    { l: '94%', d: '0.9s', s: 'size-3' },
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {flakes.map((f) => (
        <Snowflake key={f.l} className={cx('absolute top-5 text-gold/40 twinkle', f.s)} style={{ left: f.l, animationDelay: f.d }} />
      ))}
    </div>
  );
}

function TrustRow() {
  const items = [
    { icon: Truck, title: 'Free Christmas Delivery', note: 'On orders above ₹999' },
    { icon: Gift, title: 'Complimentary Gift Wrap', note: 'Festive packaging, free' },
    { icon: Heart, title: 'Easy 7-Day Returns', note: 'Shop with confidence' },
  ];
  return (
    <div className="border-b border-line bg-[#f8ebe5]">
      <ul className="page-container flex flex-col gap-4 py-5 sm:flex-row sm:items-stretch sm:gap-0">
        {items.map(({ icon: Icon, title, note }, i) => (
          <li key={title} className={cx('flex flex-1 items-center justify-center gap-3', i > 0 && 'sm:border-l sm:border-gold/30')}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-button/10 text-button ring-1 ring-gold/30">
              <Icon aria-hidden className="size-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-dark">{title}</span>
              <span className="block text-xs text-muted">{note}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const EDIT = [
  { src: 'banarasi-clearance', alt: 'Fancy, Banaras & Tissue Sarees — up to 90% off', to: '/products?flag=festive' },
  { src: 'kidswear-sale', alt: 'Kids Wear, Frocks & Daily Wear — up to 70% off', to: '/products?flag=weekend-sale' },
  { src: 'saree-sale', alt: 'Half Sarees & Festive Dresses — up to 75% off', to: '/products?flag=bestseller' },
];

function FestiveEdit() {
  return (
    <section className="page-container py-14 md:py-20">
      <div className="mb-9 text-center">
        <span className="eyebrow inline-flex items-center gap-2 text-brown">
          <Sparkles aria-hidden className="size-3.5 text-gold" /> Handpicked for the Season
        </span>
        <h2 className="mt-2 font-heading text-3xl font-bold text-button md:text-4xl">Shop the Festive Edit</h2>
        <span aria-hidden className="mx-auto mt-3 block h-0.5 w-16 rounded-full bg-gradient-to-r from-gold/0 via-gold to-gold/0" />
        <p className="mt-3 text-sm text-muted">Curated collections, all at their lowest of the year.</p>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {EDIT.map((e) => (
          <Link
            key={e.src}
            to={e.to}
            aria-label={e.alt}
            className="group relative overflow-hidden rounded-card border border-gold/25 shadow-soft transition duration-300 hover:-translate-y-1.5 hover:border-gold/60 hover:shadow-[0_22px_48px_rgb(90_24_52/0.22)]"
          >
            <img
              src={`/images/hero/${e.src}.png`}
              alt={e.alt}
              width={1199}
              height={1312}
              loading="lazy"
              className="block w-full transition-transform duration-500 group-hover:scale-[1.04]"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-button/90 to-transparent py-4 text-sm font-semibold text-cream opacity-0 transition group-hover:opacity-100"
            >
              Shop Now <ArrowRight className="size-4" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function OfferBanner() {
  return (
    <section className="page-container py-6">
      <Link to="/products?flag=festive" className="block overflow-hidden rounded-card shadow-soft" aria-label="Christmas Grand Sale — up to 90% off">
        <img
          src="/images/christmas-banner.jpg"
          alt="Christmas Grand Sale — up to 90% off. Use code XMAS90."
          width={2172}
          height={724}
          loading="lazy"
          className="block aspect-[1200/320] w-full object-cover object-top"
        />
      </Link>
    </section>
  );
}

const PRICES = [
  { cap: '₹499', note: 'Daily wear & frocks' },
  { cap: '₹999', note: 'Cotton & party dresses', hot: true },
  { cap: '₹1,499', note: 'Half saree sets' },
  { cap: '₹1,999', note: 'Silk & Banarasi' },
];

function ShopByPrice() {
  return (
    <section className="bg-gradient-to-b from-[#fbf1ec] to-[#f6e6df] py-14 md:py-20">
      <div className="page-container">
        <div className="mb-9 text-center">
          <span className="eyebrow inline-flex items-center gap-2 text-brown">
            <Tag aria-hidden className="size-3.5 text-gold" /> Gifts for Every Budget
          </span>
          <h2 className="mt-2 font-heading text-3xl font-bold text-button md:text-4xl">Shop by Price</h2>
          <span aria-hidden className="mx-auto mt-3 block h-0.5 w-16 rounded-full bg-gradient-to-r from-gold/0 via-gold to-gold/0" />
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {PRICES.map((p) => (
            <Link
              key={p.cap}
              to="/products"
              className="group relative flex flex-col items-center justify-center gap-1 overflow-hidden rounded-card border border-gold/30 bg-white py-10 text-center shadow-soft transition hover:-translate-y-1 hover:border-gold"
            >
              <span aria-hidden className="absolute -top-10 -right-10 size-28 rounded-full bg-gold/10 transition group-hover:bg-gold/20" />
              {p.hot && (
                <span className="absolute top-3 right-3 rounded-full bg-button px-2 py-0.5 text-[10px] font-bold text-gold">Popular</span>
              )}
              <span className="relative text-xs font-semibold tracking-wide text-brown uppercase">Under</span>
              <span className="relative font-heading text-3xl font-bold text-button md:text-4xl">{p.cap}</span>
              <span className="relative mt-1 text-[11px] text-muted">{p.note}</span>
              <span className="relative mt-2 inline-flex items-center gap-1 text-xs font-semibold text-gold-deep">
                Shop now <ArrowRight aria-hidden className="size-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function GiftingStrip() {
  const perks = [
    { emoji: '🎁', title: 'Gift-Ready Packaging', note: 'Every order wrapped in festive gold, free of charge.' },
    { emoji: '💌', title: 'Add a Personal Note', note: 'Send a handwritten-style message with your gift.' },
    { emoji: '⚡', title: 'Express Christmas Delivery', note: 'Order by Dec 22 to unwrap it on time.' },
  ];
  return (
    <section className="page-container py-14 md:py-20">
      <div className="grid gap-5 md:grid-cols-3">
        {perks.map((p) => (
          <div
            key={p.title}
            className="rounded-card border border-line bg-white p-7 text-center shadow-soft transition hover:-translate-y-1"
          >
            <span className="ornament-sway inline-block text-4xl">{p.emoji}</span>
            <h3 className="mt-4 font-heading text-lg font-bold text-button">{p.title}</h3>
            <p className="mt-2 text-sm text-muted">{p.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Countdown() {
  const units = [
    ['03', 'Days'],
    ['12', 'Hours'],
    ['45', 'Mins'],
    ['20', 'Secs'],
  ];
  return (
    <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#260814] via-button to-[#4a0f28] text-cream">
      <span aria-hidden className="absolute -top-16 left-1/3 size-72 rounded-full bg-gold/15 blur-[90px] glow-pulse" />
      <Snow />
      <div className="page-container relative py-16 text-center md:py-20">
        <span className="ornament-sway inline-block text-4xl">🔔</span>
        <h2 className="mt-4 font-heading text-3xl font-bold md:text-4xl">The Sale Ends Soon</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-cream/75">
          Unwrap up to 90% off before the clock runs out. Code <span className="font-semibold text-gold">XMAS90</span> at checkout.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3 sm:gap-5">
          {units.map(([n, l]) => (
            <div key={l} className="min-w-16 rounded-2xl border border-gold/30 bg-white/5 px-3 py-4 backdrop-blur-sm sm:min-w-20">
              <div className="font-heading text-3xl font-bold text-gold sm:text-4xl">{n}</div>
              <div className="mt-1 text-[11px] tracking-widest text-cream/70 uppercase">{l}</div>
            </div>
          ))}
        </div>
        <Link
          to="/products?flag=festive"
          className="group mt-9 inline-flex items-center gap-2 rounded-full bg-gold px-9 py-3.5 text-sm font-bold text-button shadow-soft transition hover:brightness-105"
        >
          Grab the Deals <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </section>
  );
}

function Newsletter() {
  return (
    <section className="page-container py-16 md:py-24">
      <div className="relative overflow-hidden rounded-card border border-gold/30 bg-white px-6 py-12 text-center shadow-soft md:px-12">
        <span aria-hidden className="absolute -top-12 -left-12 size-44 rounded-full bg-gold/10" />
        <span aria-hidden className="absolute -right-8 -bottom-14 size-52 rounded-full bg-brown/10" />
        <span aria-hidden className="absolute top-6 right-8 text-2xl twinkle">❄️</span>
        <div className="relative mx-auto max-w-lg">
          <span className="ornament-sway inline-block text-3xl">✨</span>
          <h2 className="mt-3 font-heading text-2xl font-bold text-button md:text-3xl">Join the Festive List</h2>
          <p className="mt-2 text-sm text-muted">
            Early access to Christmas drops, secret codes and gifting guides — straight to your inbox.
          </p>
          <form className="mt-6 flex flex-col gap-3 sm:flex-row" onSubmit={(e) => e.preventDefault()}>
            <input
              type="email"
              placeholder="you@email.com"
              aria-label="Email address"
              className="min-h-12 flex-1 rounded-full border border-line bg-cream px-5 text-sm outline-none focus:border-gold"
            />
            <button
              type="submit"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-button px-7 text-sm font-semibold text-white transition hover:bg-brown"
            >
              Subscribe <Star aria-hidden className="size-4 text-gold" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
