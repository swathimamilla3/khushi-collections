import { isRecord } from '@shared/api/client';
import type { PaymentRequest } from '../api/orders';

/** What the window says. Only the server decides whether something was paid. */
export type WindowResult = { kind: 'returned'; paymentId: string; signature: string } | { kind: 'closed' };

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

type RazorpayConstructor = new (options: object) => { open: () => void };
const loaded = () => (window as { Razorpay?: RazorpayConstructor }).Razorpay;

async function loadRazorpay(): Promise<RazorpayConstructor> {
  if (!loaded()) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error('The payment window could not be loaded'));
      };
      document.head.append(script);
    });
  }
  const Razorpay = loaded();
  if (!Razorpay) throw new Error('The payment window could not be loaded');
  return Razorpay;
}

/** Options and answer: razorpay.com/docs, Standard Checkout. */
async function openRazorpay(payment: PaymentRequest, storeName: string): Promise<WindowResult> {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    new Razorpay({
      key: payment.keyId,
      amount: payment.amount,
      currency: payment.currency,
      name: storeName,
      order_id: payment.orderId,
      prefill: payment.prefill,
      timeout: Math.max(60, payment.seconds),
      handler: (answer: unknown) => {
        const { razorpay_payment_id: paymentId, razorpay_signature: signature } = isRecord(answer) ? answer : {};
        if (typeof paymentId === 'string' && typeof signature === 'string') resolve({ kind: 'returned', paymentId, signature });
        else resolve({ kind: 'closed' });
      },
      modal: { ondismiss: () => resolve({ kind: 'closed' }) },
    }).open();
  });
}

export async function openProviderWindow(payment: PaymentRequest, storeName: string): Promise<WindowResult> {
  if (payment.provider === 'razorpay') return openRazorpay(payment, storeName);
  if (import.meta.env.DEV && payment.provider === 'mock') return (await import('../fixtures/mock-payment')).openMock(payment);
  throw new Error('This payment provider is not supported');
}
