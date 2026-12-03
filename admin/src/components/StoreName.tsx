import { usePublicConfig } from '../api/public-config';

/** The configured store name, with its loading state. */
export function StoreName() {
  const { data, isPending } = usePublicConfig();
  if (data) return <span className="wrap-anywhere">{data.storeName}</span>;
  if (!isPending) return <span>Store</span>;
  return (
    <span
      role="status"
      aria-label="Loading store name"
      className="inline-block h-5 w-32 animate-pulse rounded bg-(--color-border) align-middle"
    />
  );
}
