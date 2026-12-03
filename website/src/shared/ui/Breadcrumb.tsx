import { Link } from 'react-router';

export interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumb({ items }: { items: readonly Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap gap-x-2 text-sm text-muted">
        {items.map((item, index) => (
          <li key={item.label} className="flex min-w-0 gap-2 wrap-anywhere">
            {index > 0 && <span aria-hidden className="py-1">/</span>}
            {item.href ? (
              <Link to={item.href} className="inline-block py-1 underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="py-1">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
