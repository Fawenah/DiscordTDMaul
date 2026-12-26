import { createGameServer } from './server.ts';

const port = Number(process.env.PORT ?? 2567);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('PORT must be an integer from 1 to 65535.');
const { server } = createGameServer();
await server.listen(port, process.env.HOST ?? '0.0.0.0');
console.log(`Woodland Maul server listening on http://localhost:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void server.gracefullyShutdown(false).then(() => process.exit(0));
  });
}
