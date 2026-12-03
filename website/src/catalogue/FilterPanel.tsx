import { formatMoney } from '@shared/money';
import { Button } from '@shared/ui/Button';
import { Checkbox, Radio } from '@shared/ui/Field';
import { type ReactNode, useId } from 'react';
import type { CategoryNode, StoreData } from '../store-data';
import { type Filters, FLAGS, hasFilters } from './filters';
import { PRICE_BANDS } from './price-bands';

interface Props {
  filters: Filters;
  onChange: (change: Partial<Filters>) => void;
  onReset: () => void;
  store: StoreData;
  currency?: string;
}

export function FilterPanel({ filters, onChange, onReset, store, currency }: Props) {
  const id = useId();
  const category = (slug: string, label: string) => (
    <Radio
      name={`${id}-category`}
      label={label}
      checked={filters.category === slug}
      onChange={() => onChange({ category: slug })}
    />
  );
  const branch = (nodes: readonly CategoryNode[]): ReactNode => (
    <ul className="space-y-1">
      {nodes.map((node) => (
        <li key={node.slug}>
          {category(node.slug, node.name)}
          {node.children.length > 0 && <div className="ml-5">{branch(node.children)}</div>}
        </li>
      ))}
    </ul>
  );

  const customPrice =
    filters.minPrice !== '' ||
    (filters.maxPrice !== '' && !PRICE_BANDS.some((band) => String(band) === filters.maxPrice));

  return (
    <div className="space-y-8">
      <Group title="Category">
        {category('', 'All categories')}
        {store.categoriesStatus === 'loading' && (
          <p role="status" className="text-muted">
            Loading categories…
          </p>
        )}
        {store.categoriesStatus === 'error' && (
          <div>
            <p>Categories could not be loaded.</p>
            <Button variant="secondary" className="mt-2" onClick={store.retryCategories}>
              Try again
            </Button>
          </div>
        )}
        {branch(store.categories)}
      </Group>
      <Group title="Price">
        <Radio
          name={`${id}-price`}
          label="Any price"
          checked={!filters.minPrice && !filters.maxPrice}
          onChange={() => onChange({ minPrice: '', maxPrice: '' })}
        />
        {customPrice && (
          <Radio name={`${id}-price`} label="Price range from the link" checked readOnly />
        )}
        {PRICE_BANDS.map((band) => (
          <Radio
            key={band}
            name={`${id}-price`}
            label={`Up to ${formatMoney(band * 100, currency)}`}
            checked={!filters.minPrice && filters.maxPrice === String(band)}
            onChange={() => onChange({ minPrice: '', maxPrice: String(band) })}
          />
        ))}
      </Group>
      <Group title="Collections">
        {FLAGS.map((flag) => (
          <Checkbox
            key={flag.value}
            label={flag.label}
            checked={filters.flags.includes(flag.value)}
            onChange={(event) =>
              onChange({
                flags: event.target.checked
                  ? FLAGS.map((f) => f.value).filter((v) => v === flag.value || filters.flags.includes(v))
                  : filters.flags.filter((v) => v !== flag.value),
              })
            }
          />
        ))}
      </Group>
      <Button variant="secondary" disabled={!hasFilters(filters)} onClick={onReset}>
        Reset filters
      </Button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 font-heading font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}
