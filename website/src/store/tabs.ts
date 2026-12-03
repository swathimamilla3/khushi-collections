import { SESSION_KEY } from '@shared/api/query-client';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

type Topic = 'session' | 'cart' | 'wishlist';

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('store');

/** Tells the other tabs that something changed on the server. Says only what kind of thing. */
export function notifyTabs(topic: Topic): void {
  channel?.postMessage(topic);
}

export function useTabSync(): void {
  const client = useQueryClient();
  useEffect(() => {
    if (!channel) return;
    const onMessage = ({ data }: MessageEvent<unknown>) => {
      if (data === 'session') void client.invalidateQueries({ queryKey: SESSION_KEY });
      else void client.invalidateQueries({ queryKey: ['account'] });
    };
    channel.addEventListener('message', onMessage);
    return () => channel.removeEventListener('message', onMessage);
  }, [client]);
}
