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
      className="inline-block h-5 w-32 animate-pulse rounded bg-line align-middle"
    />
  );
}

/** The store name as a stacked wordmark: first word bold, the rest tracked uppercase below. */
export function StoreWordmark() {
  const { data } = usePublicConfig();
  const name = data?.storeName ?? 'Khushi Collections';
  const [first, ...rest] = name.split(' ');
  const second = rest.join(' ');
  return (
    <span className="flex min-w-0 flex-col leading-none">
      <span className="font-heading text-base font-bold tracking-tight text-button uppercase wrap-anywhere sm:text-lg lg:text-2xl">
        {first}
      </span>
      {second && (
        <span className="mt-0.5 text-[0.58rem] font-semibold tracking-[0.28em] text-brown uppercase sm:text-[0.7rem]">
          {second}
        </span>
      )}
    </span>
  );
}
