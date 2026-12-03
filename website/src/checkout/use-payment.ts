import { apiRequest } from '@shared/api/client';
import { usePublicConfig } from '@shared/api/public-config';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { parseOrder, type Started } from '../api/orders';
import { failurePath, successPath } from '../route-map';
import { notifyTabs } from '../store/tabs';
import { openProviderWindow } from './provider-window';

/** Pays a started order and goes where the result is shown. Throws only before the window opened. */
export function usePayment() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const storeName = usePublicConfig().data?.storeName ?? '';

  return async ({ number, payment }: Started): Promise<void> => {
    if (payment) {
      const result = await openProviderWindow(payment, storeName);
      if (result.kind === 'closed') {
        await navigate(failurePath(number));
        return;
      }
      const { paymentId, signature } = result;
      try {
        await apiRequest(`/orders/${number}/confirm`, parseOrder, { method: 'POST', body: { paymentId, signature } });
      } catch {
        // The answer is lost, not the payment: the next page asks the server.
      }
    }
    void client.invalidateQueries({ queryKey: ['account'] });
    notifyTabs('cart');
    await navigate(successPath(number));
  };
}
