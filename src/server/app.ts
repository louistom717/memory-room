import { existsSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { Store, StoreError } from './store/store.ts';
import { createJobRegistry } from './jobs.ts';
import { registerRoutes } from './routes.ts';
import { cleanupOldBackups } from './backup.ts';

export interface BuildOptions {
  dataDir: string;
  serveStatic?: boolean;
  logger?: boolean;
}

export interface BuiltServer {
  app: FastifyInstance;
  store: Store;
}

export async function buildServer(options: BuildOptions): Promise<BuiltServer> {
  const store = await Store.open(options.dataDir);
  const jobs = createJobRegistry();
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 512 * 1024 * 1024 });

  await app.register(multipart, {
    limits: {
      fileSize: 200 * 1024 * 1024,
      files: 300,
      fieldSize: 2 * 1024 * 1024,
    },
  });

  await registerRoutes(app, { store, jobs });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof StoreError) {
      const extra = err as StoreError & { refs?: unknown };
      return reply.status(err.status).send({
        error: {
          code: err.code,
          message: err.message,
          ...(extra.refs ? { refs: extra.refs } : {}),
        },
      });
    }
    const anyErr = err as { code?: string; message?: string };
    if (anyErr.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.status(413).send({
        error: { code: 'FILE_TOO_LARGE', message: '文件超过 200 MB 上限' },
      });
    }
    req.log.error?.(err);
    console.error('[server error]', err);
    return reply.status(500).send({
      error: { code: 'INTERNAL', message: anyErr.message ?? '服务器内部错误' },
    });
  });

  if (options.serveStatic !== false) {
    const dist = path.resolve(process.cwd(), 'dist');
    if (existsSync(path.join(dist, 'index.html'))) {
      await app.register(fastifyStatic, {
        root: dist,
        prefix: '/',
        wildcard: false,
      });

      app.setNotFoundHandler((req, reply) => {
        if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/media/')) {
          return reply.sendFile('index.html');
        }
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: '资源不存在' } });
      });
    }
  }

  await cleanupOldBackups().catch(() => undefined);

  return { app, store };
}
