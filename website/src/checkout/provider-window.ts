import { isRecord } from '@shared/api/client';
import type { PaymentRequest } from '../api/orders';

/** What the window says. Only the server decides whether something was paid. */
export type WindowResult =
  | { kind: 'returned'; paymentId: string; signature: string }
  | { kind: 'closed'; reason?: string };

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

interface RazorpayInstance {
  open: () => void;
  on?: (event: string, listener: (payload: unknown) => void) => void;
}
type RazorpayConstructor = new (options: object) => RazorpayInstance;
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
    let settled = false;
    let failureReason: string | undefined;
    const finish = (result: WindowResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const instance = new Razorpay({
      key: payment.keyId,
      amount: payment.amount,
      currency: payment.currency,
      name: storeName,
      order_id: payment.orderId,
      prefill: payment.prefill,
      timeout: Math.max(60, payment.seconds),
      handler: (answer: unknown) => {
        const { razorpay_payment_id: paymentId, razorpay_signature: signature } = isRecord(answer) ? answer : {};
        if (typeof paymentId === 'string' && typeof signature === 'string') {
          finish({ kind: 'returned', paymentId, signature });
        } else {
          finish({ kind: 'closed', reason: failureReason });
        }
      },
      modal: { ondismiss: () => finish({ kind: 'closed', reason: failureReason }) },
    });
    instance.on?.('payment.failed', (payload: unknown) => {
      if (isRecord(payload) && isRecord(payload.error) && typeof payload.error.description === 'string') {
        failureReason = payload.error.description;
      } else {
        failureReason = 'Payment failed';
      }
    });
    instance.open();
  });
}

export async function openProviderWindow(payment: PaymentRequest, storeName: string): Promise<WindowResult> {
  if (payment.provider === 'razorpay') return openRazorpay(payment, storeName);
  if (import.meta.env.DEV && payment.provider === 'mock') return (await import('../fixtures/mock-payment')).openMock(payment);
  throw new Error('This payment provider is not supported');
}
