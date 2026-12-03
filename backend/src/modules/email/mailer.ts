import { createTransport } from 'nodemailer';
import type { Config } from '../../config/config.js';
import type { Logger } from '../../logger.js';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  available: boolean;
  send: (email: Email) => Promise<void>;
}

export function createMailer(config: Config, logger: Logger): Mailer {
  const { provider, smtpUrl, from } = config.email;
  switch (provider) {
    case 'mock':
      return {
        available: true,
        send: (email) => {
          logger.warn({ email }, 'MOCK email (local only)');
          return Promise.resolve();
        },
      };
    case 'smtp': {
      const transport = createTransport(smtpUrl);
      return {
        available: true,
        send: async (email) => {
          await transport.sendMail({ from, ...email });
        },
      };
    }
    case 'none':
      return { available: false, send: () => Promise.reject(new Error('Email is not configured')) };
  }
}
