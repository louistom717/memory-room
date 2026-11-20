import { stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  alphaCoverage,
  MATTING_INPUT_SIZE,
  normalizeSaliency,
  toModelInput,
} from '../../src/server/media/matting.ts';
import { cleanupDir, multipartBody, startServer, tempDir, type TestServer } from './helpers.ts';

const MODEL_FILE = path.resolve(process.cwd(), 'public', 'models', 'u2netp.onnx');

/** 白底红圆：圆心落在画面中央，正好用来验证「主体被抠出、背景被去掉」。 */
function circleSvg(width = 480, height = 360): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
       <rect width="${width}" height="${height}" fill="#ffffff"/>
       <circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) * 0.3}" fill="#d93b3b"/>
     </svg>`,
  );
}

async function postCutout(app: TestServer['app'], data: Buffer, filename = 'subject.png', type = 'image/png') {
  const { payload, headers } = multipartBody([{ filename, contentType: type, data }]);
  return app.inject({ method: 'POST', url: '/api/stickers/cutout', payload, headers });
}

describe('抠图预处理与判定（纯函数）', () => {
  it('显著图归一化到 0–1，平坦输入返回全 0', () => {
    const normalized = normalizeSaliency(new Float32Array([-2, 0, 2]));
    expect(Array.from(normalized)).toEqual([0, 0.5, 1]);
    expect(Array.from(normalizeSaliency(new Float32Array([0.3, 0.3, 0.3])))).toEqual([0, 0, 0]);
  });

  it('输入张量是 NCHW、按 ImageNet 均值方差归一化', () => {
    const rgb = Buffer.alloc(MATTING_INPUT_SIZE * MATTING_INPUT_SIZE * 3, 255);
    const tensor = toModelInput(rgb);
    expect(tensor.length).toBe(3 * MATTING_INPUT_SIZE * MATTING_INPUT_SIZE);
    expect(tensor[0]).toBeCloseTo((1 - 0.485) / 0.229, 4);
    expect(tensor[MATTING_INPUT_SIZE * MATTING_INPUT_SIZE]).toBeCloseTo((1 - 0.456) / 0.224, 4);
  });

  it('前景占比按 alpha ≥ 128 统计', () => {
    expect(alphaCoverage(Buffer.from([255, 0, 0, 255]))).toBe(0.5);
    expect(alphaCoverage(Buffer.from([]))).toBe(0);
  });
});

describe('本地抠图接口', () => {
  let server: TestServer;
  let dir: string;

  beforeAll(async () => {
    dir = await tempDir('memory-matting-');
    server = await startServer(dir);
  });

  afterAll(async () => {
    await server.close();
    await cleanupDir(dir);
  });

  it('模型权重随项目本地存放，接口能报告就绪状态', async () => {
    const info = await stat(MODEL_FILE).catch(() => null);
    expect(info?.size ?? 0).toBeGreaterThan(4 * 1024 * 1024);

    const res = await server.app.inject({ method: 'GET', url: '/api/stickers/matting' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ model: 'u2netp', inputSize: 320, available: true });
    expect(body.weightsBytes).toBe(info?.size);
  });

  it('白底红圆能把主体抠出来：四角透明、中心不透明', async () => {
    const res = await postCutout(server.app, await sharp(circleSvg()).png().toBuffer());
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.reason).toBeNull();
    expect(body.width).toBe(480);
    expect(body.height).toBe(360);
    // 圆面积占比约 22%，抠图结果应该落在这个量级
    expect(body.coverage).toBeGreaterThan(0.1);
    expect(body.coverage).toBeLessThan(0.4);
    expect(body.durationMs).toBeGreaterThan(0);
    expect(body.inferenceMs).toBeGreaterThan(0);
    expect(body.png.startsWith('data:image/png;base64,')).toBe(true);

    const png = Buffer.from(body.png.split(',')[1], 'base64');
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alphaAt = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(alphaAt(4, 4)).toBeLessThan(40);
    expect(alphaAt(info.width - 5, info.height - 5)).toBeLessThan(40);
    expect(alphaAt(Math.floor(info.width / 2), Math.floor(info.height / 2))).toBeGreaterThan(200);
  });

  it('没有主体的纯色图会标记为抠图失败，方便前端回退原图', async () => {
    const flat = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#f4f1ea' },
    })
      .png()
      .toBuffer();
    const res = await postCutout(server.app, flat);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(false);
    expect(body.reason).toContain('主体');
    expect(body.coverage).toBeLessThan(0.004);
  });

  it('超过长边上限的图会等比缩小，长边不超过 1600', async () => {
    const big = await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: '#ffffff' },
    })
      .composite([{ input: circleSvg(1200, 1200), left: 600, top: 0 }])
      .png()
      .toBuffer();
    const res = await postCutout(server.app, big);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Math.max(body.width, body.height)).toBe(1600);
    expect(body.width).toBe(1600);
    expect(body.height).toBe(800);
  });

  it('非图片文件直接拒绝', async () => {
    const res = await postCutout(server.app, Buffer.from('not an image'), 'note.txt', 'text/plain');
    expect(res.statusCode).toBe(400);
  });
});
