import { Search } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { searchPath } from '../route-map';

const ROTATE_MS = 3_000;

interface Props {
  hints: readonly string[];
  onSearched?: () => void;
}

export function SearchForm({ hints, onSearched }: Props) {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (hints.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % hints.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [hints]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = term.trim();
    if (!value) return;
    void navigate(searchPath(value));
    onSearched?.();
  };

  const hint = hints[index];
  return (
    <form role="search" onSubmit={submit} className="relative w-full">
      <input
        type="search"
        aria-label="Search products"
        value={term}
        maxLength={100}
        onChange={(event) => setTerm(event.target.value)}
        placeholder={hint ? `Search for ${hint}` : 'Search products'}
        className="min-h-11 w-full rounded-full border border-brown bg-white py-2 pr-12 pl-5 text-dark placeholder:text-muted"
      />
      <button type="submit" aria-label="Search" className="absolute inset-y-0 right-1 my-auto flex size-9 items-center justify-center rounded-full bg-button text-white">
        <Search aria-hidden className="size-4" />
      </button>
    </form>
  );
}
