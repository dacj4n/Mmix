import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { createServerEvent, toApiError, type HealthResponse } from '@mmix/core';
import { checkDatabase, openDatabase, runMigrations, type DatabaseHandle } from '@mmix/database';
import { NeteaseProvider } from '@mmix/provider-netease';
import { createLocalTokenGuard } from './auth.js';
import type { CoreConfig } from './config.js';
import { SecretBox } from './crypto/secret-box.js';
import { authRoutes } from './routes/auth.js';
import { deviceRoutes, xiaomiRoutes } from './routes/device.js';
import { libraryRoutes } from './routes/library.js';
import { localRoutes } from './routes/local.js';
import { mediaRoutes } from './routes/media.js';
import { playerRoutes } from './routes/player.js';
import { testToneRoutes } from './routes/test-media.js';
import { AuthService } from './services/auth-service.js';
import { DeviceService } from './services/device-service.js';
import { LibraryService } from './services/library-service.js';
import { LocalLibraryService } from '@mmix/local-library';
import { MediaGateway } from './services/media-gateway.js';
import { PlaybackService } from './services/playback-service.js';
import { XiaomiAuthService } from './services/xiaomi-auth-service.js';

export type CoreServer = {
  app: FastifyInstance;
  database: DatabaseHandle;
};

export async function buildServer(config: CoreConfig): Promise<CoreServer> {
  const database = openDatabase(config.dbPath);
  runMigrations(database);

  const secretBox = new SecretBox(config.masterKey);
  const provider = new NeteaseProvider();
  const auth = new AuthService(database, provider, secretBox);
  const library = new LibraryService(database, provider, auth);
  const localLibrary = new LocalLibraryService(database, config.musicDir, config.dataDir);
  localLibrary.bootstrap();
  const media = new MediaGateway(database, secretBox, config.mediaSecret, localLibrary);
  const xiaomi = new XiaomiAuthService(database, secretBox);
  const devices = new DeviceService(database, xiaomi, config);
  const playback = new PlaybackService(
    database,
    provider,
    auth,
    library,
    media,
    devices,
    localLibrary,
  );
  const guard = createLocalTokenGuard(config.token);

  const app = Fastify({
    routerOptions: { maxParamLength: 2048 },
    logger: {
      level: process.env.MMIX_LOG_LEVEL ?? 'info',
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.token',
        '*.cookie',
        '*.serviceToken',
        '*.ssecurity',
        '*.passToken',
      ],
    },
  });

  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text === '') {
      done(null, {});
      return;
    }

    try {
      done(null, JSON.parse(text));
    } catch (error) {
      done(error as Error, undefined);
    }
  });

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || config.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
  });

  await app.register(websocket);

  await app.register(mediaRoutes(media));
  await app.register(testToneRoutes(config.mediaSecret));

  await app.register(
    async (api) => {
      api.addHook('preHandler', guard);
      await api.register(authRoutes(auth));
      await api.register(xiaomiRoutes(xiaomi));
      await api.register(deviceRoutes(devices));
      await api.register(libraryRoutes(library));
      await api.register(localRoutes(localLibrary));
      await api.register(playerRoutes(playback, library));
    },
    { prefix: '/api/v1' },
  );

  app.setErrorHandler((error, request, reply) => {
    const mapped = toApiError(error);
    request.log.error({ err: error }, 'request failed');
    void reply.code(mapped.statusCode).send(mapped.body);
  });

  app.get('/api/v1/health', async (): Promise<HealthResponse> => {
    checkDatabase(database);
    return {
      status: 'ok',
      service: 'mmix-core',
      version: config.version,
      uptimeSeconds: Math.round(process.uptime()),
      database: 'ok',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/api/v1/ws', { websocket: true }, (socket, request) => {
    const protocols = String(request.headers['sec-websocket-protocol'] ?? '')
      .split(',')
      .map((item) => item.trim());
    const token = protocols[1];

    if (token !== config.token) {
      socket.close(1008, 'unauthorized');
      return;
    }

    socket.send(JSON.stringify(createServerEvent('hello', { service: 'mmix-core' })));

    socket.on('message', (raw) => {
      if (raw.toString() === 'ping') {
        socket.send(JSON.stringify(createServerEvent('hello', { pong: true })));
      }
    });
  });

  app.addHook('onClose', async () => {
    database.close();
  });

  return { app, database };
}
