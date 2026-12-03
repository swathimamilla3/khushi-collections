import { StoreName } from '@shared/ui/StoreName';

export function HomePage() {
  return (
    <div className="page-container py-16 text-center md:py-24">
      <p className="eyebrow text-brown">Welcome to</p>
      <h1 className="mt-2 text-4xl font-semibold text-button md:text-5xl">
        <StoreName />
      </h1>
    </div>
  );
}
