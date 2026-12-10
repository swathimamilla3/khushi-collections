import { usePublicConfig } from '@shared/api/public-config';
import { StoreName } from '@shared/ui/StoreName';
import { type ReactNode, useEffect } from 'react';

/** The frame of the pages around sign-in. */
export function SignedOutPage({ title, children }: { title: string; children: ReactNode }) {
  const storeName = usePublicConfig().data?.storeName;
  useEffect(() => {
    document.title = storeName ? `${title} | ${storeName}` : title;
  }, [title, storeName]);

  const logoSrc = `${import.meta.env.BASE_URL}images/brand-logo.webp`;
  const heroSrc = `${import.meta.env.BASE_URL}images/admin-auth-hero.gif`;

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
            alt=""
            className="size-12 shrink-0 rounded-full border-2 border-[#D6B44A]/70 bg-white object-cover shadow-md"
          />
          <div>
            <p className="font-heading text-lg font-bold tracking-tight text-white">
              <StoreName />
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D6B44A]">Admin Portal</p>
          </div>
        </div>

        <div className="relative my-4 flex items-center justify-center">
          <div className="mx-auto w-fit overflow-hidden rounded-2xl border border-[#D6B44A]/35 bg-[#3D0D20] shadow-xl">
            <img
              src={heroSrc}
              alt="Admin Portal"
              className="block max-h-[68vh] w-auto max-w-full object-contain"
            />
          </div>
        </div>

        <p className="relative text-xs text-[#FAF7F2]/55">
          © {new Date().getFullYear()} <StoreName /> · Admin Portal
        </p>
      </aside>

      {/* Right Auth Form Area */}
      <div className="flex min-h-dvh items-center justify-center p-4 sm:p-8">
        <main className="w-full max-w-md rounded-3xl border border-gold/60 bg-white p-6 shadow-soft sm:p-8">
          <div className="flex items-center gap-3 lg:hidden">
            <img
              src={logoSrc}
              alt=""
              className="size-11 shrink-0 rounded-full border border-gold/60 object-cover shadow-xs"
            />
            <p className="font-heading text-lg font-semibold text-button wrap-anywhere">
              <StoreName /> <span className="font-normal text-muted">Admin</span>
            </p>
          </div>
          <h1 className="mt-4 mb-5 font-heading text-2xl font-semibold text-dark lg:mt-0">{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
