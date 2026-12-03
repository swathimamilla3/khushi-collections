// DEVELOPMENT FIXTURE: stands in for the payment provider's window, removed from production builds.
import { apiRequest } from '@shared/api/client';
import { Reader } from '@shared/api/parse';
import type { PaymentRequest } from '../api/orders';
import type { WindowResult } from '../checkout/provider-window';

const parse = (data: unknown) => {
  const r = new Reader(data);
  return { paymentId: r.string('paymentId'), signature: r.string('signature') };
};

export function openMock({ orderId, amount }: PaymentRequest): Promise<WindowResult> {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Mock payment');
    dialog.className = 'm-auto rounded-3xl bg-white p-6';
    const text = document.createElement('p');
    text.textContent = `DEV_FIXTURE: mock payment of ${amount} paise. No money moves.`;
    dialog.append(text);
    const done = (result: WindowResult) => {
      dialog.remove();
      resolve(result);
    };
    const pay = (outcome: string) => apiRequest(`/mock-payments/${orderId}`, parse, { method: 'POST', body: { outcome } });
    const add = (label: string, work: () => Promise<WindowResult>) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.className = 'mt-3 block min-h-11 w-full rounded-full border border-brown px-5';
      button.onclick = () => void work().then(done, () => done({ kind: 'closed' }));
      dialog.append(button);
    };
    add('Pay', async () => ({ kind: 'returned', ...(await pay('captured')) }));
    add('Pay, collected later', async () => ({ kind: 'returned', ...(await pay('authorized')) }));
    add('Pay, but never return', async () => {
      await pay('captured');
      return { kind: 'closed' };
    });
    add('Fail', async () => {
      await pay('failed');
      return { kind: 'closed' };
    });
    add('Close', () => Promise.resolve({ kind: 'closed' }));
    dialog.oncancel = () => done({ kind: 'closed' });
    document.body.append(dialog);
    dialog.showModal();
  });
}
