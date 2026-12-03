import { usePublicConfig } from '@shared/api/public-config';
import { useEffect } from 'react';

/** "Page | Store name", or just the store name. */
export function usePageTitle(page?: string) {
  const storeName = usePublicConfig().data?.storeName;
  useEffect(() => {
    if (storeName) document.title = page ? `${page} | ${storeName}` : storeName;
  }, [page, storeName]);
}
