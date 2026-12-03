// One of several servers: runs the jobs as a server does and says which emails it sent.
import { loadConfig } from '../../src/config/config.js';
import { createDatabase } from '../../src/database/database.js';
import { describeTarget } from '../../src/database/hosts.js';
import { runJobs } from '../../src/modules/orders/jobs.js';
import { createMockGateway } from '../../src/modules/payments/mock.js';
import { logger } from '../helpers.js';

const uri = process.env.TEST_JOBS_URI ?? '';
if (!describeTarget(uri).local) throw new Error('Tests need a local database');
const database = createDatabase(uri, logger);
await database.connect();
const mailer = {
  available: true,
  send: async ({ subject }: { subject: string }) => {
    console.log(`SENT ${subject}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  },
};
process.stdin.once('data', () => {
  void (async () => {
    const context = { config: loadConfig({ NODE_ENV: 'test' }), gateway: createMockGateway(), mailer, logger };
    await runJobs(context);
    await runJobs(context);
    await database.close();
    process.exit(0);
  })();
});
console.log('READY');
