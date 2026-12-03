import { usePublicConfig } from '@shared/api/public-config';
import { cx } from '@shared/cx';
import { formatMoney } from '@shared/money';
import { SafeImage } from '@shared/ui/SafeImage';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { suggestionsQuery } from '../api/products';
import { productPath, searchPath } from '../route-map';

const ROTATE_MS = 3_000;
const DEBOUNCE_MS = 250;
const MIN_LENGTH = 2;

interface Props {
  hints: readonly string[];
  onSearched?: () => void;
}

function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

export function SearchForm({ hints, onSearched }: Props) {
  const navigate = useNavigate();
  const id = useId();
  const [term, setTerm] = useState('');
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const currency = usePublicConfig().data?.currency;

  const typed = term.trim();
  const settled = useDebounced(typed);
  const enabled = open && settled.length >= MIN_LENGTH && settled === typed;
  const { data, isError } = useQuery({ ...suggestionsQuery(settled), enabled });
  const showList = open && typed.length >= MIN_LENGTH;
  const items = enabled && data ? data.items : [];
  // After the products comes one more option: all results.
  const optionCount = items.length > 0 ? items.length + 1 : 0;

  useEffect(() => {
    if (hints.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % hints.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [hints]);

  const leave = (path: string) => {
    setOpen(false);
    setActive(-1);
    void navigate(path);
    onSearched?.();
  };
  const choose = (option: number) => {
    const item = items[option];
    leave(item ? productPath(item.slug) : searchPath(typed));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (active >= 0 && active < optionCount) choose(active);
    else if (typed) leave(searchPath(typed));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && showList) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && optionCount > 0) {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // -1 is the text box itself, so the arrows pass through it.
      setActive((a) => ((a + 1 + step + optionCount + 1) % (optionCount + 1)) - 1);
    }
  };

  const hint = hints[index % Math.max(1, hints.length)];
  const listId = `${id}-list`;
  const optionClass = (i: number) =>
    cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2', i === active && 'bg-line');

  return (
    <form
      role="search"
      onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      className="relative w-full"
    >
      <input
        type="search"
        role="combobox"
        aria-label="Search products"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 && active < optionCount ? `${id}-${active}` : undefined}
        autoComplete="off"
        value={term}
        maxLength={100}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={hint ? `Search for ${hint}` : 'Search products'}
        className="min-h-11 w-full rounded-full border border-brown bg-white py-2 pr-12 pl-5 text-dark placeholder:text-muted"
      />
      <button type="submit" aria-label="Search" className="absolute inset-y-0 right-1 my-auto flex size-9 items-center justify-center rounded-full bg-button text-white">
        <Search aria-hidden className="size-4" />
      </button>
      <div className={cx('absolute inset-x-0 top-full z-30 mt-2 max-h-[60dvh] overflow-y-auto rounded-2xl border border-line bg-white p-2 shadow-soft', !showList && 'hidden')}>
        <p role="status" className={cx('px-3 py-2 text-muted', items.length > 0 && 'sr-only')}>
          {showList &&
            (isError
              ? 'Suggestions are not available. Press Enter to search.'
              : !enabled || !data
                ? 'Searching…'
                : items.length === 0
                  ? 'No matching products'
                  : `${items.length} suggestions`)}
        </p>
        {/* Keyboard use is handled by the text box, as the combobox pattern requires. */}
        <ul id={listId} role="listbox" aria-label="Suggestions">
          {items.map((item, i) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={item.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(i)}
              className={optionClass(i)}
            >
              <SafeImage src={item.image?.url} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0 flex-1 wrap-anywhere">{item.name}</span>
              <span className="text-sm font-semibold">{formatMoney(item.price, currency)}</span>
            </li>
          ))}
          {items.length > 0 && (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              id={`${id}-${items.length}`}
              role="option"
              aria-selected={active === items.length}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(items.length)}
              className={cx(optionClass(items.length), 'font-semibold underline')}
            >
              See all results for “{typed}”
            </li>
          )}
        </ul>
      </div>
    </form>
  );
}
