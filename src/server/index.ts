import { exec } from 'node:child_process';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { buildServer } from './app.ts';
import { resolveDataDir } from './store/paths.ts';

const PORT = Number(process.env.PORT || 5178);
const HOST = '127.0.0.1';

async function main(): Promise<void> {
  const dataDir = resolveDataDir();
  const { app, store } = await buildServer({ dataDir, serveStatic: true, logger: false });

  await mkdir(store.paths.logs, { recursive: true });
  app.addHook('onError', async (req, _reply, err) => {
    const line = `${new Date().toISOString()} ${req.method} ${req.url} ${err.message}\n`;
    await appendFile(path.join(store.paths.logs, 'server.log'), line, 'utf8').catch(() => undefined);
  });

  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`\n  我的影像室已启动\n  http://${HOST}:${PORT}\n  数据目录：${dataDir}\n`);
    if (store.alerts.length > 0) {
      for (const alert of store.alerts) console.warn(`[${alert.level}] ${alert.message}`);
    }
  } catch (err) {
    console.error(`启动失败：${(err as Error).message}`);
    if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      console.error(`端口 ${PORT} 被占用。可设置环境变量 PORT 换一个端口后重试。`);
    }
    process.exit(1);
  }

  if (process.env.NO_OPEN !== '1') {
    exec(`start "" "http://${HOST}:${PORT}"`);
  }

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
