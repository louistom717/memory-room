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

/** 把度分秒写成 GPS IFD 需要的三条 RATIONAL。 */
function toDms(value: number): number[] {
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const min = Math.floor((abs - deg) * 60);
  const sec = Math.round((abs - deg - min / 60) * 3600 * 10000);
  return [deg, 1, min, 1, sec, 10000];
}

/**
 * 构造带 GPS 的 EXIF APP1 段（IFD0 只放一个 GPSInfo 指针，GPS IFD 放经纬度）。
 * 用于验证导入流程能真的从文件里读出拍摄坐标。
 */
function gpsApp1(lat: number, lng: number): Buffer {
  const tiff = Buffer.alloc(128);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  // IFD0：一个条目指向 GPS IFD（偏移 26）
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8825, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);
  // GPS IFD：4 个条目，起点 26，长度 54，数据从 80 开始
  tiff.writeUInt16LE(4, 26);
  const entry = (index: number, tag: number, type: number, count: number, value: number | string) => {
    const base = 28 + index * 12;
    tiff.writeUInt16LE(tag, base);
    tiff.writeUInt16LE(type, base + 2);
    tiff.writeUInt32LE(count, base + 4);
    if (typeof value === 'string') {
      Buffer.from(value, 'ascii').copy(tiff, base + 8);
    } else {
      tiff.writeUInt32LE(value, base + 8);
    }
  };
  entry(0, 0x0001, 2, 2, lat < 0 ? 'S\u0000' : 'N\u0000');
  entry(1, 0x0002, 5, 3, 80);
  entry(2, 0x0003, 2, 2, lng < 0 ? 'W\u0000' : 'E\u0000');
  entry(3, 0x0004, 5, 3, 104);
  tiff.writeUInt32LE(0, 28 + 4 * 12);
  const writeRationals = (offset: number, values: number[]) => {
    for (let i = 0; i < 3; i += 1) {
      tiff.writeUInt32LE(values[i * 2], offset + i * 8);
      tiff.writeUInt32LE(values[i * 2 + 1], offset + i * 8 + 4);
    }
  };
  writeRationals(80, toDms(lat));
  writeRationals(104, toDms(lng));

  const app1 = Buffer.alloc(10 + tiff.length);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(2 + 6 + tiff.length, 2);
  app1.write('Exif\u0000\u0000', 4, 'binary');
  tiff.copy(app1, 10);
  return app1;
}

/** 生成一张带 GPS 的 JPEG：把 APP1 插在 SOI 之后。 */
export async function makeJpegWithGps(
  lat: number,
  lng: number,
  color = '#8a6f5a',
): Promise<Buffer> {
  const base = await makeJpeg(640, 480, color);
  return Buffer.concat([base.subarray(0, 2), gpsApp1(lat, lng), base.subarray(2)]);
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
