import { buildServer } from './app.js';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const { app } = await buildServer(config);

  await app.listen({ host: config.host, port: config.port });

  const address = app.server.address();
  if (typeof address === 'string' || address === null) {
    throw new Error('core service did not bind to a TCP port');
  }

  if (config.mediaPort === 0) {
    config.mediaPort = address.port;
  }

  process.stdout.write(`MMIX_CORE_READY ${JSON.stringify({ port: address.port })}\n`);

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'shutting down core service');
    await app.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
