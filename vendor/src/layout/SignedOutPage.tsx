import { type ReactNode, useEffect } from 'react';

/** The frame around the vendor sign-in and registration pages. */
export function SignedOutPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Khushi Collections Seller Central`;
  }, [title]);

  const logoSrc = `${import.meta.env.BASE_URL}images/brand-logo.webp`;
  const heroSrc = `${import.meta.env.BASE_URL}images/vendor-auth-hero.gif`;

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

        <div className="relative my-4 flex items-center justify-center">
          <div className="mx-auto w-fit overflow-hidden rounded-2xl border border-[#D6B44A]/35 bg-[#3D0D20] shadow-xl">
            <img
              src={heroSrc}
              alt="Khushi Collections Seller Central — Become a Verified Seller"
              className="block max-h-[68vh] w-auto max-w-full object-contain"
            />
          </div>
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
