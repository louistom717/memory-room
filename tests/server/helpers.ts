import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { FastifyInstance } from 'fastify';
import { buildServer, type BuiltServer } from '../../src/server/app.ts';

export async function tempDir(prefix = 'memory-test-'): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function cleanupDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 }).catch(() => undefined);
}

export async function makeJpeg(width = 800, height = 600, color = '#8a6f5a'): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: color },
  })
    .jpeg({ quality: 82 })
    .toBuffer();
}

export interface TestServer {
  app: FastifyInstance;
  store: BuiltServer['store'];
  dataDir: string;
  close: () => Promise<void>;
}

export async function startServer(dataDir: string): Promise<TestServer> {
  const { app, store } = await buildServer({ dataDir, serveStatic: false });
  return {
    app,
    store,
    dataDir,
    close: async () => {
      await app.close();
    },
  };
}

export function multipartBody(
  files: { filename: string; contentType: string; data: Buffer }[],
  boundary = '----memorytestboundary',
): { payload: Buffer; headers: Record<string, string> } {
  const chunks: Buffer[] = [];
  for (const file of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      ),
    );
    chunks.push(file.data);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

export async function uploadPhotos(
  app: FastifyInstance,
  files: { filename: string; contentType: string; data: Buffer }[],
): Promise<{ jobId: string }> {
  const { payload, headers } = multipartBody(files);
  const res = await app.inject({
    method: 'POST',
    url: '/api/photos/import',
    payload,
    headers,
  });
  if (res.statusCode !== 202) {
    throw new Error(`导入请求失败：${res.statusCode} ${res.body}`);
  }
  return res.json();
}

export async function waitJob(app: FastifyInstance, jobId: string, timeoutMs = 20000): Promise<any> {
  const started = Date.now();
  for (;;) {
    const res = await app.inject({ method: 'GET', url: `/api/jobs/${jobId}` });
    if (res.statusCode !== 200) throw new Error(`任务查询失败：${res.body}`);
    const job = res.json();
    if (job.status !== 'running') return job;
    if (Date.now() - started > timeoutMs) throw new Error(`任务超时：${jobId}`);
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
}

export async function importOne(
  app: FastifyInstance,
  filename = 'photo.jpg',
  color = '#8a6f5a',
): Promise<any> {
  const data = await makeJpeg(800, 600, color);
  const { jobId } = await uploadPhotos(app, [
    { filename, contentType: 'image/jpeg', data },
  ]);
  const job = await waitJob(app, jobId);
  if (job.status !== 'done' || job.imported !== 1) {
    throw new Error(`导入失败：${JSON.stringify(job)}`);
  }
  const list = await app.inject({ method: 'GET', url: '/api/photos' });
  return list.json().items[0];
}
