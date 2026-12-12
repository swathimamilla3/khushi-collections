import { apiRequest } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import { queryOptions } from '@tanstack/react-query';

/** Khushi Wallet view. Balance is in paise. */
export interface WalletView {
  balance: number;
  caughtToday: number;
  remainingToday: number;
  dailyLimit: number;
}

export interface CaughtGift extends WalletView {
  /** Paise added by this catch. */
  earned: number;
}

function parseWallet(data: unknown): WalletView {
  const r = new Reader(data);
  return {
    balance: r.number('balance'),
    caughtToday: r.number('caughtToday'),
    remainingToday: r.number('remainingToday'),
    dailyLimit: r.number('dailyLimit'),
  };
}

function parseCaught(data: unknown): CaughtGift {
  const r = new Reader(data);
  return {
    earned: r.number('earned'),
    balance: r.number('balance'),
    caughtToday: r.number('caughtToday'),
    remainingToday: r.number('remainingToday'),
    dailyLimit: r.number('dailyLimit'),
  };
}

export const WALLET_KEY = ['wallet'] as const;

export const walletQuery = queryOptions({
  queryKey: WALLET_KEY,
  queryFn: ({ signal }) => apiRequest('/wallet', parseWallet, { signal }),
  staleTime: 30_000,
});

export const catchGiftRequest = () => apiRequest('/wallet/catch', parseCaught, { method: 'POST' });
