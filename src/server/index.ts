import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { buildServer } from './app.ts';
import { listenWithFallback } from './ports.ts';
import { resolveDataDir } from './store/paths.ts';
import { openBrowser } from './openBrowser.ts';
import { DEFAULT_APP_NAME } from '../shared/appDefaults.ts';

const START_PORT = Number(process.env.PORT || 5178);
const HOST = '127.0.0.1';

async function main(): Promise<void> {
  const dataDir = resolveDataDir();
  const { app, store } = await buildServer({ dataDir, serveStatic: true, logger: false });

  await mkdir(store.paths.logs, { recursive: true });
  app.addHook('onError', async (req, _reply, err) => {
    const line = `${new Date().toISOString()} ${req.method} ${req.url} ${err.message}\n`;
    await appendFile(path.join(store.paths.logs, 'server.log'), line, 'utf8').catch(() => undefined);
  });

  let actualPort: number;
  try {
    // 5178 被占用时自动尝试 5179、5180……，浏览器始终打开真实端口
    actualPort = await listenWithFallback((port) => app.listen({ port, host: HOST }), START_PORT);
    if (actualPort !== START_PORT) {
      console.log(`端口 ${START_PORT} 被占用，已改用 ${actualPort}`);
    }
    console.log(`\n  ${DEFAULT_APP_NAME}已启动\n  监听地址：http://${HOST}:${actualPort}\n  数据目录：${dataDir}\n`);
    if (store.alerts.length > 0) {
      for (const alert of store.alerts) console.warn(`[${alert.level}] ${alert.message}`);
    }
  } catch (err) {
    console.error(`启动失败：${(err as Error).message}`);
    process.exit(1);
  }

  if (process.env.NO_OPEN !== '1') {
    // Windows 用 cmd start、macOS 用 open，Linux 用 xdg-open；失败不影响服务本身。
    openBrowser(`http://${HOST}:${actualPort}`);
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
