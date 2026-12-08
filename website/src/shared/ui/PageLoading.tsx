/** Keeps the footer below the screen while the code of a page arrives. */
export function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-[70dvh] flex-col items-center justify-center gap-3 p-8">
      <img src={`${import.meta.env.BASE_URL}images/loading.gif`} alt="" width={132} height={132} className="size-28 object-contain sm:size-32" />
      <p className="font-heading text-sm font-medium tracking-wide text-muted">Loading…</p>
    </div>
  );
}
