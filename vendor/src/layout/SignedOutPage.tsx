import { ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';

const HIGHLIGHTS = [
  {
    icon: Store,
    title: 'Dedicated Brand Storefront',
    detail: 'Showcase your sarees, half-sarees, and ethnic wear to thousands of shoppers.',
  },
  {
    icon: TrendingUp,
    title: 'Live Orders & Analytics',
    detail: 'Track daily revenue, manage fulfilment steps, and view commission breakdowns.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified Seller Portal',
    detail: 'OTP-verified onboarding and secure catalogue management from any device.',
  },
];

/** The frame around the vendor sign-in and registration pages. */
export function SignedOutPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Khushi Collections Seller Central`;
  }, [title]);

  const logoSrc = `${import.meta.env.BASE_URL}images/brand-logo.webp`;

  return (
    <div className="min-h-dvh bg-[#FAF7F2] lg:grid lg:grid-cols-[minmax(360px,46%)_minmax(0,1fr)]">
      {/* Left Burgundy Brand Panel (Desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#58152F] via-[#471025] to-[#2C0816] p-10 text-[#FAF7F2] lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[#D6B44A]/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-[#D6B44A]/10 blur-3xl"
        />

        <div className="relative flex items-center gap-3.5">
          <img
            src={logoSrc}
            alt="Khushi Collections"
            className="size-12 shrink-0 rounded-full border-2 border-[#D6B44A]/70 bg-white object-cover shadow-md"
          />
          <div>
            <p className="font-heading text-lg font-bold tracking-tight text-white">Khushi Collections</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D6B44A]">Seller Central</p>
          </div>
        </div>

        <div className="relative my-10 space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center rounded-full border border-[#D6B44A]/40 bg-[#D6B44A]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F4D982]">
              Partner Merchant Portal
            </span>
            <h2 className="font-serif text-3xl font-bold leading-snug text-white">
              Manage your boutique, orders, and collections in one place.
            </h2>
            <p className="text-sm leading-relaxed text-[#FAF7F2]/75">
              Built for Indian handloom houses, bridal pattu emporiums, and ethnic wear boutiques.
            </p>
          </div>

          <ul className="space-y-4 pt-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#D6B44A]/30 bg-white/10 text-[#F4D982]">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="text-xs leading-relaxed text-[#FAF7F2]/70">{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative text-xs text-[#FAF7F2]/55">
          © {new Date().getFullYear()} Khushi Collections · Seller Central
        </p>
      </aside>

      {/* Right Auth Form Area */}
      <div className="flex min-h-dvh items-center justify-center p-4 sm:p-8">
        <main className="w-full max-w-lg rounded-3xl border border-[#E8DFD3] bg-white p-6 shadow-[0_14px_40px_rgba(88,21,47,0.08)] sm:p-8">
          <div className="flex items-center gap-3 border-b border-[#E8DFD3]/70 pb-4 lg:hidden">
            <img
              src={logoSrc}
              alt="Khushi Collections"
              className="size-11 shrink-0 rounded-full border border-[#D6B44A]/70 bg-white object-cover"
            />
            <div>
              <p className="font-heading text-base font-bold text-[#58152F]">Khushi Collections</p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9E7820]">Seller Central</p>
            </div>
          </div>

          <h1 className="mt-4 font-heading text-2xl font-bold text-[#181116] lg:mt-0">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-[#5C515B]">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </main>
      </div>
    </div>
  );
}
