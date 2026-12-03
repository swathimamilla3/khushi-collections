import { Drawer } from '@shared/ui/Dialog';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { categoryPath, paths } from '../route-map';
import type { CategoryNode } from '../store-data';

const row = 'flex min-h-11 flex-1 items-center py-2 wrap-anywhere';

interface Props {
  open: boolean;
  onClose: () => void;
  categories: readonly CategoryNode[];
}

export function MobileMenu({ open, onClose, categories }: Props) {
  return (
    <Drawer open={open} onClose={onClose} title="Menu">
      <nav aria-label="Mobile">
        <ul>
          <li>
            <Link to={paths.products} onClick={onClose} className={row}>
              All Products
            </Link>
          </li>
          {categories.map((category) => (
            <Branch key={category.slug} node={category} onNavigate={onClose} />
          ))}
          <li>
            <Link to={paths.bestsellers} onClick={onClose} className={row}>
              Bestsellers
            </Link>
          </li>
          <li className="mt-4 border-t border-line pt-4">
            <Link to={paths.account} onClick={onClose} className={row}>
              Account
            </Link>
          </li>
          <li>
            <Link to={paths.trackOrder} onClick={onClose} className={row}>
              Track Order
            </Link>
          </li>
        </ul>
      </nav>
    </Drawer>
  );
}

function Branch({ node, onNavigate }: { node: CategoryNode; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const children = node.children ?? [];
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
