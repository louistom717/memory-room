import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { listenWithFallback } from '../../src/server/ports.ts';

const startupSource = readFileSync(new URL('../../src/server/index.ts', import.meta.url), 'utf8');

function occupyPort(): Promise<{ port: number; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo;
      resolve({
        port: address.port,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

describe('服务端口自动顺延', () => {
  it('起始端口被占用时改用后面的可用端口，并真实监听成功', async () => {
    const blocker = await occupyPort();
    const app = Fastify({ logger: false });
    try {
      const port = await listenWithFallback(
        (candidate) => app.listen({ port: candidate, host: '127.0.0.1' }),
        blocker.port,
        { attempts: 5 },
      );
      expect(port).toBeGreaterThan(blocker.port);
      const response = await app.inject({ method: 'GET', url: '/' });
      expect(response.statusCode).toBe(404);
    } finally {
      await app.close();
      await blocker.close();
    }
  });

  it('非端口占用错误直接抛出，不会无意义地扫端口', async () => {
    const denied = Object.assign(new Error('没有权限'), { code: 'EACCES' });
    const tried: number[] = [];
    await expect(
      listenWithFallback(
        async (port) => {
          tried.push(port);
          throw denied;
        },
        5178,
        { attempts: 5 },
      ),
    ).rejects.toThrow('没有权限');
    expect(tried).toEqual([5178]);
  });

  it('连续被占用时提示清晰的端口范围', async () => {
    const tried: number[] = [];
    const busy = () => Object.assign(new Error('端口占用'), { code: 'EADDRINUSE' });
    await expect(
      listenWithFallback(
        async (port) => {
          tried.push(port);
          throw busy();
        },
        6200,
        { attempts: 3 },
      ),
    ).rejects.toThrow('6200～6202 均被占用');
    expect(tried).toEqual([6200, 6201, 6202]);
  });

  it('启动入口用顺延后的真实端口打印地址并打开浏览器', () => {
    expect(startupSource).toContain('listenWithFallback');
    expect(startupSource).toContain('监听地址：http://${HOST}:${actualPort}');
    expect(startupSource).toContain('openBrowser(`http://${HOST}:${actualPort}`)');
    expect(startupSource).toContain("from './openBrowser.ts'");
    expect(startupSource).not.toContain('端口 ${PORT} 被占用');
  });
});
