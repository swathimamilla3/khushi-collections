import type { Config } from '../../config/config.js';
import { noGateway, type PaymentGateway } from './gateway.js';
import { createMockGateway } from './mock.js';
import { createRazorpay } from './razorpay.js';

export function createGateway({ payment }: Config): PaymentGateway {
  switch (payment.provider) {
    case 'razorpay':
      return createRazorpay(payment.razorpay);
    case 'mock':
      return createMockGateway();
    case 'none':
      return noGateway;
  }
}
