import { Button } from '@shared/ui/Button';
import { Drawer } from '@shared/ui/Dialog';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { AccountLink } from '../account/AccountLink';
import { categoryPath, paths } from '../route-map';
import type { CategoryNode, StoreData } from '../store-data';

const row = 'flex min-h-11 flex-1 items-center py-2 wrap-anywhere';

interface Props {
  open: boolean;
  onClose: () => void;
  data: StoreData;
}

export function MobileMenu({ open, onClose, data }: Props) {
  return (
    <Drawer open={open} onClose={onClose} title="Menu">
      <nav aria-label="Mobile">
        <ul>
          <li>
            <Link to={paths.products} onClick={onClose} className={row}>
              All Products
            </Link>
          </li>
          {data.categoriesStatus === 'loading' && (
            <li role="status" className={`${row} text-muted`}>
              Loading categories…
            </li>
          )}
          {data.categoriesStatus === 'error' && (
            <li className="py-2">
              <p>Categories could not be loaded.</p>
              <Button variant="secondary" className="mt-2" onClick={data.retryCategories}>
                Try again
              </Button>
            </li>
          )}
          {data.categories.map((category) => (
            <Branch key={category.slug} node={category} onNavigate={onClose} />
          ))}
          <li>
            <Link to={paths.bestsellers} onClick={onClose} className={row}>
              Bestsellers
            </Link>
          </li>
          <li className="mt-4 border-t border-line pt-4">
            <AccountLink onLeave={onClose} className={row}>
              Account
            </AccountLink>
          </li>
          <li>
            <Link to={paths.trackOrder} onClick={onClose} className={row}>
              Track Order
            </Link>
          </li>
          <li>
            <a
              href={
                import.meta.env.DEV && typeof window !== 'undefined' && window.location.port === '5173'
                  ? `${window.location.protocol}//${window.location.hostname}:5176/vendor/register`
                  : '/vendor/register'
              }
              onClick={onClose}
              className={`${row} font-semibold text-button`}
            >
              Register Store
            </a>
          </li>
        </ul>
      </nav>
    </Drawer>
  );
}

function Branch({ node, onNavigate }: { node: CategoryNode; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { children } = node;
  return (
    <li>
      <div className="flex items-center">
        <Link to={categoryPath(node.slug)} onClick={onNavigate} className={row}>
          {node.name}
        </Link>
        {children.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            aria-label={`${node.name} subcategories`}
            onClick={() => setOpen(!open)}
            className="flex size-11 items-center justify-center rounded-full hover:bg-black/5"
          >
            <ChevronDown aria-hidden className={open ? 'rotate-180' : undefined} />
          </button>
        )}
      </div>
      {children.length > 0 && (
        <ul id={id} hidden={!open} className="border-l border-line pl-4">
          {children.map((child) => (
            <Branch key={child.slug} node={child} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </li>
  );
}
