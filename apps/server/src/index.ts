import { createGameServer } from './server.ts';
import { readServerEnvironment } from './config.ts';
import { existsSync } from 'node:fs';

const { port, host, nodeEnv, publicOrigin } = readServerEnvironment();
if (
  nodeEnv === 'production' &&
  !existsSync(new URL('../../../dist/client/index.html', import.meta.url))
)
  throw new Error('Built client is missing. Run npm run build before starting production.');
const { server, shutdown } = createGameServer({ publicOrigin });
await server.listen(port, host);
console.log(`Woodland Maul server listening on http://localhost:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    const deadline = setTimeout(() => {
      console.error('Shutdown exceeded ten seconds.');
      process.exit(1);
    }, 10_000);
    deadline.unref();
    void shutdown().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error('Shutdown failed:', error);
        process.exit(1);
      },
    );
  });
}
