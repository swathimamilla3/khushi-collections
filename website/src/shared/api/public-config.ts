import { queryOptions, useQuery } from '@tanstack/react-query';
import { ApiError, apiRequest, isRecord } from './client';

export interface PublicConfig {
  storeName: string;
  currency: string;
}

function parsePublicConfig(data: unknown): PublicConfig {
  if (isRecord(data) && typeof data.storeName === 'string' && typeof data.currency === 'string') {
    return { storeName: data.storeName, currency: data.currency };
  }
  throw new ApiError(200, 'UNEXPECTED_RESPONSE', 'The server returned an unexpected response');
}

const publicConfigQuery = queryOptions({
  queryKey: ['public-config'],
  queryFn: ({ signal }) => apiRequest('/config/public', parsePublicConfig, { signal }),
  staleTime: Infinity,
});

export const usePublicConfig = () => useQuery(publicConfigQuery);
