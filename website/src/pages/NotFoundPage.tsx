import { buttonClass } from '@shared/ui/Button';
import { Search } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { usePageTitle } from '../page-title';
import { categoryPath, paths } from '../route-map';
import { useStoreData } from '../store-data';

export function NotFoundPage() {
  usePageTitle('Page not found');
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const categories = useStoreData().categories.slice(0, 5);

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    void navigate(q ? `${paths.products}?search=${encodeURIComponent(q)}` : paths.products);
  };

  return (
    <div className="page-container py-14 text-center">
      <div className="mx-auto max-w-lg rounded-3xl border border-line bg-white/85 px-6 py-10 shadow-soft">
        <img
          src="/images/brand-logo.webp"
          alt=""
          className="mx-auto mb-4 size-16 rounded-full border border-gold/60 bg-cream object-cover shadow-xs"
        />
        <p className="eyebrow text-brown">Error 404</p>
        <h1 className="mt-2 text-3xl font-semibold text-button">Page not found</h1>
        <p className="mt-2 text-muted">
          The page you are looking for may have moved or is no longer available.
        </p>

        <form onSubmit={onSearch} className="mt-6 flex items-center gap-2">
          <div className="relative flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search sarees, dresses, fabrics…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 w-full rounded-full border border-brown bg-white pr-4 pl-10 text-sm text-dark placeholder:text-muted"
            />
          </div>
          <button type="submit" className={buttonClass()}>
            Search
          </button>
        </form>

        {categories.length > 0 && (
          <div className="mt-6">
            <p className="text-xs font-semibold tracking-wider text-muted uppercase">Popular Categories</p>
            <div className="mt-2.5 flex flex-wrap justify-center gap-2">
              {categories.map((cat) => (
                <Link
                  key={cat.slug}
                  to={categoryPath(cat.slug)}
                  className="rounded-full border border-gold/50 bg-cream px-3.5 py-1.5 text-xs font-medium text-dark hover:border-button"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to={paths.home} className={buttonClass()}>
            Back to home
          </Link>
          <Link to={paths.products} className={buttonClass('secondary')}>
            Browse all products
          </Link>
        </div>
      </div>
    </div>
  );
}
