import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** Links inside the site stay in the app; external http(s)/mailto/tel open in a new tab; unsafe schemes are blocked. */
export function SmartLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const safe = href.trim();
  if (safe.startsWith('/') && !safe.startsWith('//')) {
    return (
      <Link to={safe} className={className}>
        {children}
      </Link>
    );
  }
  if (/^(https?:|mailto:|tel:)/i.test(safe)) {
    return (
      <a href={safe} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return <span className={className}>{children}</span>;
}
