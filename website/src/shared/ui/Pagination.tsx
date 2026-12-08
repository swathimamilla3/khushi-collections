import { Link } from 'react-router';
import { cx } from '../cx';
import { pageWindow } from './page-window';

interface Props {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
}

const item = 'inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border px-3';

interface SummaryProps {
  page: number;
  pageCount: number;
  /** How many rows are on this page. */
  shown: number;
  /** How many rows match in all. */
  total: number;
  /** Plural noun, e.g. "products". Omitted for a bare count. */
  unit?: string;
}

/** "Page X of Y · Showing N of M products", shown under a list even when there is only one page. */
export function PageSummary({ page, pageCount, shown, total, unit }: SummaryProps) {
  const suffix = unit ? ` ${unit}` : '';
  return (
    <p role="status" className="text-sm text-muted">
      Page {page} of {Math.max(1, pageCount)} · Showing {shown.toLocaleString('en-IN')} of {total.toLocaleString('en-IN')}
      {suffix}
    </p>
  );
}

export function Pagination({ page, pageCount, hrefFor }: Props) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination">
      <ul className="flex flex-wrap items-center justify-center gap-2">
        {page > 1 && (
          <li>
            <Link to={hrefFor(page - 1)} rel="prev" className={cx(item, 'border-brown')}>
              Previous
            </Link>
          </li>
        )}
        {pageWindow(page, pageCount).map((entry, index) =>
          entry === 'gap' ? (
            <li key={`gap-${index}`} aria-hidden>
              …
            </li>
          ) : (
            <li key={entry}>
              <Link
                to={hrefFor(entry)}
                aria-label={`Page ${entry}`}
                aria-current={entry === page ? 'page' : undefined}
                className={cx(item, entry === page ? 'border-button bg-button text-white' : 'border-brown')}
              >
                {entry}
              </Link>
            </li>
          ),
        )}
        {page < pageCount && (
          <li>
            <Link to={hrefFor(page + 1)} rel="next" className={cx(item, 'border-brown')}>
              Next
            </Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
