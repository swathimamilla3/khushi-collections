// Runs a command from its source where the development tools are installed, and from the build elsewhere.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [name = '', ...args] = process.argv.slice(2);
const at = (path) => fileURLToPath(new URL(path, import.meta.url));
process.argv = [process.argv[0], name, ...args];
const source = at(`../src/commands/${name}.ts`);
let tools;
if (existsSync(source)) tools = await import('tsx/esm/api').catch(() => null);
if (tools) {
  tools.register();
  await import(`../src/commands/${name}.ts`);
} else {
  if (!existsSync(at(`../dist/commands/${name}.js`))) throw new Error('Run "npm run build" first');
  await import(`../dist/commands/${name}.js`);
}
