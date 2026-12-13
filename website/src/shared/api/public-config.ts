import { queryOptions, useQuery } from '@tanstack/react-query';
import { ApiError, apiRequest, isRecord } from './client';
import { Reader } from './parse';

export interface PublicConfig {
  storeName: string;
  currency: string;
  signIn: SignInConfig;
  canLocate: boolean;
}

export interface FirebaseKeys {
  projectId: string;
  apiKey: string;
  authDomain: string;
  appId: string;
}

export type SignInConfig = { provider: 'none' } | { provider: 'code' } | { provider: 'firebase'; firebase: FirebaseKeys };

function parseSignIn(data: unknown): SignInConfig {
  if (!isRecord(data)) return { provider: 'none' };
  if (data.provider === 'code') return { provider: 'code' };
  if (data.provider !== 'firebase') return { provider: 'none' };
  const keys = new Reader(data.firebase);
  const firebase = {
    projectId: keys.string('projectId'),
    apiKey: keys.string('apiKey'),
    authDomain: keys.string('authDomain'),
    appId: keys.string('appId'),
  };
  return { provider: 'firebase', firebase };
}

function parsePublicConfig(data: unknown): PublicConfig {
  if (isRecord(data) && typeof data.storeName === 'string' && typeof data.currency === 'string') {
    return { storeName: data.storeName, currency: data.currency, signIn: parseSignIn(data.signIn), canLocate: data.canLocate === true };
  }
  throw new ApiError(200, 'UNEXPECTED_RESPONSE', 'The server returned an unexpected response');
}

const publicConfigQuery = queryOptions({
  queryKey: ['public-config'],
  queryFn: ({ signal }) => apiRequest('/config/public', parsePublicConfig, { signal }),
  staleTime: Infinity,
});

export const usePublicConfig = () => useQuery(publicConfigQuery);
