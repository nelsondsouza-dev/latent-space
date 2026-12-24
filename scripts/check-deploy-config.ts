// Cost guard: a deploy config may only describe an assets-only Worker.
// Usage: bun scripts/check-deploy-config.ts <cloudflare.config.ts>...
// Allowed: a default export { worker: { name, compatibilityDate, domains?, workersDev?, assets? } } and nothing else.
// assets may only ask for the site's own 404 page. Its other settings can send requests through Worker code.
// Keys such as entrypoint, env (bindings), triggers (cron, queues), exports, or containers add billed compute or
// behaviour that is not part of the free static-assets path. Key names: https://developers.cloudflare.com/cf/projects/cloudflare-config/
import { resolve } from 'node:path';

const WORKER_KEYS = new Set(['name', 'compatibilityDate', 'domains', 'workersDev', 'assets']);
const REQUIRED = ['name', 'compatibilityDate'];
let bad = 0;
const complain = (file: string, msg: string) => {
  console.log(`${file}: ${msg}`);
  bad = 1;
};

for (const file of process.argv.slice(2)) {
  let config: unknown;
  try {
    config = (await import(resolve(file))).default;
  } catch (e) {
    complain(file, `cannot be loaded as plain data (${(e as Error).message})`);
    continue;
  }
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    complain(file, 'default export is not an object');
    continue;
  }
  for (const key of Object.keys(config)) if (key !== 'worker') complain(file, `top-level key "${key}" is not allowed (only "worker")`);
  const worker = (config as { worker?: unknown }).worker;
  if (typeof worker !== 'object' || worker === null || Array.isArray(worker)) {
    complain(file, 'missing "worker" object');
    continue;
  }
  for (const key of Object.keys(worker)) if (!WORKER_KEYS.has(key)) complain(file, `worker key "${key}" is not allowed (assets-only: ${[...WORKER_KEYS].join(', ')})`);
  if ('assets' in worker && JSON.stringify(worker.assets) !== '{"notFoundHandling":"404-page"}') complain(file, 'worker assets may only be { notFoundHandling: "404-page" }');
  for (const key of REQUIRED) if (!(key in worker)) complain(file, `worker key "${key}" is required`);
}
process.exit(bad);
